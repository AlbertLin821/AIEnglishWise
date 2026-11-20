import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { IMAGE_COOKIE, IMAGE_COOKIE_PATH } from '../questions/image-credentials.interceptor';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(configService: ConfigService, private readonly prisma: PrismaService) {
    const rawSecret = configService.get<string>('JWT_SECRET');
    const secret = rawSecret?.trim() || 'fallback-secret';
    if ((configService.get<string>('NODE_ENV') || '').trim() === 'production' && secret === 'fallback-secret') {
      throw new Error('JWT_SECRET 未設定或為空白；正式環境拒絕啟動');
    }
    super({
      jwtFromRequest: ExtractJwt.fromExtractors([ExtractJwt.fromAuthHeaderAsBearerToken(), request => {
        if (!String(request.originalUrl ?? request.url).startsWith(IMAGE_COOKIE_PATH + '/')) return null;
        return String(request.headers.cookie ?? '').split(';').map(value => value.trim()).find(value => value.startsWith(IMAGE_COOKIE + '='))?.slice(IMAGE_COOKIE.length + 1) ?? null;
      }]),
      ignoreExpiration: false,
      secretOrKey: secret,
    });
  }

  async validate(payload: any) {
    if (!Number.isSafeInteger(payload.sub) || payload.sub < 1 || !Number.isInteger(payload.authVersion) || !['admin', 'teacher', 'student'].includes(payload.role)) throw new UnauthorizedException('登入憑證格式錯誤');
    const student = payload.role === 'student';
    const account: { id: number; authVersion: number; role?: string } | null = student
      ? await this.prisma.student.findUnique({ where: { id: payload.sub, deletedAt: null }, select: { id: true, authVersion: true } })
      : await this.prisma.teacher.findUnique({ where: { id: payload.sub }, select: { id: true, authVersion: true, role: true } });
    if (!account || payload.authVersion !== account.authVersion) {
      throw new UnauthorizedException('登入已失效，請重新登入');
    }
    const role = student ? 'student' : account.role;
    if (!role) throw new UnauthorizedException('帳號角色尚未啟用');
    if (!['admin', 'teacher', 'student'].includes(role)) throw new UnauthorizedException('帳號角色尚未啟用');
    return { id: account.id, email: payload.email, role, type: payload.type };
  }
}
