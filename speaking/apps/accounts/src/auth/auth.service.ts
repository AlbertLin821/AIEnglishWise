import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Inject,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import bcrypt from 'bcryptjs';

import type { Platform, Role } from '../access/rules.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { enqueueIdentity, identityView } from '../sync/outbox.js';
import { signAccessToken } from './tokens.js';

export const MAIL_SENDER = 'ACCOUNTS_MAIL_SENDER';
export const AUTH_CONFIG = 'ACCOUNTS_AUTH_CONFIG';

export interface MailSender {
  sendResetCode(email: string, code: string): Promise<void>;
}

export interface AuthConfig {
  privateKey: string;
  publicKey: string;
  /** Keys the HMAC that protects stored reset codes. */
  codeSecret: string;
}

export interface SessionIdentity {
  id: string;
  role: Role;
  name: string;
  account: string;
  platforms: Platform[];
  /** Read-only platforms (past work only). Not in the token claims. */
  historyPlatforms: Platform[];
}

export interface IssuedSession {
  accessToken: string;
  /** Raw refresh token; the controller puts it in the httpOnly cookie. */
  refreshToken: string;
  identity: SessionIdentity;
}

export const REFRESH_TTL_MS = 30 * 24 * 60 * 60_000;
const LOGIN_WINDOW_MS = 15 * 60_000;
const LOGIN_MAX_FAILURES = 10;
const CODE_TTL_MS = 10 * 60_000;
const CODE_COOLDOWN_MS = 60_000;
const CODE_MAX_ATTEMPTS = 5;
const BCRYPT_COST = 12;
const INVALID_CODE = 'Invalid or expired verification code';
// Compared against when the account does not exist, so timing does not reveal it.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', BCRYPT_COST);

const hashToken = (raw: string) => createHash('sha256').update(raw).digest('hex');

/** Staff 8+ characters, students 6+; bcrypt only reads the first 72 bytes. */
export function checkNewPassword(role: Role, password: string): void {
  const min = role === 'STUDENT' ? 6 : 8;
  if (typeof password !== 'string' || password.length < min || Buffer.byteLength(password, 'utf8') > 72) {
    throw new BadRequestException(`Password must contain at least ${min} characters and at most 72 UTF-8 bytes`);
  }
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly loginFailures = new Map<string, { count: number; startedAt: number; version: number }>();

  constructor(
    private readonly db: PrismaService,
    @Inject(MAIL_SENDER) private readonly mailer: MailSender,
    @Inject(AUTH_CONFIG) private readonly cfg: AuthConfig,
  ) {}

  private async findByAccount(account: string) {
    const found = await this.db.identity.findFirst({ where: { account: { equals: account, mode: 'insensitive' } } });
    if (found) return found;
    const alias = await this.db.accountAlias.findFirst({
      where: { account: { equals: account, mode: 'insensitive' } },
      include: { identity: true },
    });
    return alias?.identity ?? null;
  }

  async login(account: string, password: string): Promise<IssuedSession> {
    const key = account.trim().toLowerCase();
    const identity = await this.findByAccount(key);
    const now = Date.now();
    const version = identity?.authVersion ?? 0;
    const previous = this.loginFailures.get(key);
    const failure = previous && previous.version === version && now - previous.startedAt < LOGIN_WINDOW_MS ? previous : undefined;
    if (failure && failure.count >= LOGIN_MAX_FAILURES) throw new HttpException('Too many sign-in attempts. Try again later', 429);

    const passwordOk = await bcrypt.compare(password, identity?.passwordHash ?? DUMMY_HASH);
    // Same message for unknown account, wrong password and disabled account.
    if (!identity || identity.disabledAt || !passwordOk) {
      if (this.loginFailures.size > 10_000) this.loginFailures.clear();
      this.loginFailures.set(key, { count: (failure?.count ?? 0) + 1, startedAt: failure?.startedAt ?? now, version });
      throw new UnauthorizedException('Invalid credentials');
    }
    this.loginFailures.delete(key);
    return this.issueSession(identity);
  }

  async refresh(rawToken: string | undefined): Promise<IssuedSession> {
    if (!rawToken || typeof rawToken !== 'string') throw new UnauthorizedException('Invalid refresh token');
    const stored = await this.db.refreshToken.findUnique({
      where: { tokenHash: hashToken(rawToken) },
      include: { identity: true },
    });
    if (!stored || stored.revokedAt || stored.expiresAt.getTime() <= Date.now() || stored.identity.disabledAt) {
      throw new UnauthorizedException('Invalid refresh token');
    }
    // Rotation: whoever claims the row first wins, a replay of the old token loses.
    const claimed = await this.db.refreshToken.updateMany({ where: { id: stored.id, revokedAt: null }, data: { revokedAt: new Date() } });
    if (!claimed.count) throw new UnauthorizedException('Invalid refresh token');
    return this.issueSession(stored.identity);
  }

  async logout(rawToken: string | undefined): Promise<void> {
    if (!rawToken || typeof rawToken !== 'string') return;
    await this.db.refreshToken.updateMany({ where: { tokenHash: hashToken(rawToken), revokedAt: null }, data: { revokedAt: new Date() } });
  }

  async me(identityId: string) {
    const view = await identityView(this.db, identityId);
    if (!view || view.identity.disabledAt) throw new UnauthorizedException();
    const { identity } = view;
    const schools =
      identity.role === 'ADMIN'
        ? await this.db.school.findMany({ select: { id: true, name: true }, orderBy: { name: 'asc' } })
        : identity.role === 'TEACHER'
          ? (
              await this.db.schoolTeacher.findMany({ where: { teacherId: identity.id }, include: { school: true } })
            )
              .map((row) => ({ id: row.school.id, name: row.school.name }))
              .sort((a, b) => a.name.localeCompare(b.name))
          : identity.schoolId
            ? await this.db.school.findMany({ where: { id: identity.schoolId }, select: { id: true, name: true } })
            : [];
    return {
      id: identity.id,
      role: identity.role,
      name: identity.name,
      account: identity.account,
      platforms: view.enabled,
      historyPlatforms: view.readOnly,
      schools,
    };
  }

  async changePassword(identityId: string, current: string, next: string): Promise<{ updated: true }> {
    const identity = await this.db.identity.findUnique({ where: { id: identityId } });
    if (!identity || identity.disabledAt || !(await bcrypt.compare(current, identity.passwordHash))) {
      throw new ForbiddenException('Current password is incorrect');
    }
    checkNewPassword(identity.role, next);
    const passwordHash = await bcrypt.hash(next, BCRYPT_COST);
    await this.db.$transaction(async (tx) => {
      const changed = await tx.identity.updateMany({
        where: { id: identityId, authVersion: identity.authVersion },
        data: { passwordHash, authVersion: { increment: 1 } },
      });
      if (!changed.count) throw new ConflictException('Password changed. Sign in again');
      await tx.refreshToken.updateMany({ where: { identityId, revokedAt: null }, data: { revokedAt: new Date() } });
      await enqueueIdentity(tx, identityId);
    });
    return { updated: true };
  }

  private digest(identityId: string, code: string): string {
    return createHmac('sha256', this.cfg.codeSecret).update(`${identityId}:${code}`).digest('hex');
  }

  /** Always accepted: the response never reveals whether the email belongs to staff. */
  async forgot(email: string): Promise<{ accepted: true }> {
    const response = { accepted: true } as const;
    const address = typeof email === 'string' ? email.trim().toLowerCase() : '';
    if (!address) return response;
    const staff = await this.db.identity.findFirst({
      where: { account: { equals: address, mode: 'insensitive' }, role: { in: ['ADMIN', 'TEACHER'] }, disabledAt: null },
    });
    if (!staff) return response;

    const recent = await this.db.passwordResetCode.findFirst({
      where: { identityId: staff.id, createdAt: { gt: new Date(Date.now() - CODE_COOLDOWN_MS) } },
    });
    if (recent) return response;

    const code = randomInt(0, 1_000_000).toString().padStart(6, '0');
    const row = await this.db.$transaction(async (tx) => {
      await tx.passwordResetCode.updateMany({ where: { identityId: staff.id, usedAt: null }, data: { usedAt: new Date() } });
      return tx.passwordResetCode.create({
        data: { identityId: staff.id, codeHash: this.digest(staff.id, code), expiresAt: new Date(Date.now() + CODE_TTL_MS) },
      });
    });
    try {
      await this.mailer.sendResetCode(staff.account, code);
    } catch (error) {
      await this.db.passwordResetCode.deleteMany({ where: { id: row.id } });
      this.logger.warn(`Reset code mail not sent: ${error instanceof Error ? error.message : String(error)}`);
    }
    return response;
  }

  async reset(email: string, code: string, password: string): Promise<{ updated: true }> {
    checkNewPassword('TEACHER', password);
    const address = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const staff = address
      ? await this.db.identity.findFirst({
          where: { account: { equals: address, mode: 'insensitive' }, role: { in: ['ADMIN', 'TEACHER'] }, disabledAt: null },
        })
      : null;
    const row = staff
      ? await this.db.passwordResetCode.findFirst({
          where: { identityId: staff.id, usedAt: null, expiresAt: { gt: new Date() } },
          orderBy: { createdAt: 'desc' },
        })
      : null;
    if (!staff || !row) throw new BadRequestException(INVALID_CODE);

    const given = Buffer.from(this.digest(staff.id, String(code)));
    const stored = Buffer.from(row.codeHash);
    const match = given.length === stored.length && timingSafeEqual(given, stored);
    if (!match || row.attempts >= CODE_MAX_ATTEMPTS) {
      await this.db.passwordResetCode.updateMany({ where: { id: row.id, attempts: { lt: CODE_MAX_ATTEMPTS } }, data: { attempts: { increment: 1 } } });
      throw new BadRequestException(INVALID_CODE);
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_COST);
    await this.db.$transaction(async (tx) => {
      const consumed = await tx.passwordResetCode.updateMany({
        where: { id: row.id, usedAt: null, expiresAt: { gt: new Date() }, attempts: { lt: CODE_MAX_ATTEMPTS } },
        data: { usedAt: new Date() },
      });
      if (!consumed.count) throw new BadRequestException(INVALID_CODE);
      await tx.identity.update({ where: { id: staff.id }, data: { passwordHash, authVersion: { increment: 1 } } });
      await tx.refreshToken.updateMany({ where: { identityId: staff.id, revokedAt: null }, data: { revokedAt: new Date() } });
      await enqueueIdentity(tx, staff.id);
    });
    return { updated: true };
  }

  private async issueSession(identity: { id: string; role: Role; name: string; account: string; authVersion: number }): Promise<IssuedSession> {
    const view = await identityView(this.db, identity.id);
    const platforms = view?.enabled ?? [];
    const accessToken = await signAccessToken(identity, platforms, { privateKey: this.cfg.privateKey });
    const refreshToken = randomBytes(32).toString('hex');
    await this.db.refreshToken.create({
      data: { identityId: identity.id, tokenHash: hashToken(refreshToken), expiresAt: new Date(Date.now() + REFRESH_TTL_MS) },
    });
    return {
      accessToken,
      refreshToken,
      identity: {
        id: identity.id,
        role: identity.role,
        name: identity.name,
        account: identity.account,
        platforms,
        historyPlatforms: view?.readOnly ?? [],
      },
    };
  }
}
