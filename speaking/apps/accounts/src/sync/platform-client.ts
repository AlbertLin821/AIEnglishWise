import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type { Platform } from '../access/rules.js';

export interface IdentityPush {
  role: 'ADMIN' | 'TEACHER' | 'STUDENT';
  account: string;
  name: string;
  authVersion: number;
  enabled: boolean;
  readOnly: boolean;
  disabled: boolean;
}

export interface ClassPush {
  name: string;
  schoolName: string;
  enabled: boolean;
  teachers: { identityId: string; lead: boolean }[];
  studentIds: string[];
  preserveSchoolFor?: string[];
}

export interface PlatformClient {
  putIdentity(platform: Platform, identityId: string, body: IdentityPush): Promise<{ localId: string }>;
  /** localId null: a closed class the platform never had, nothing was created there. */
  putClass(platform: Platform, classId: string, body: ClassPush): Promise<{ localId: string | null }>;
}

export const PLATFORM_CLIENT = Symbol('PLATFORM_CLIENT');

const TIMEOUT_MS = 10_000;

/** Calls the platforms' internal roster endpoints with the shared internal key. */
@Injectable()
export class HttpPlatformClient implements PlatformClient {
  constructor(private readonly config: ConfigService) {}

  async putIdentity(platform: Platform, identityId: string, body: IdentityPush): Promise<{ localId: string }> {
    const path = `/internal/roster/identities/${identityId}`;
    const { localId } = await this.put(platform, path, body);
    if (localId === null) throw new Error(`${platform} returned no localId for PUT ${path}`);
    return { localId };
  }

  putClass(platform: Platform, classId: string, body: ClassPush) {
    return this.put(platform, `/internal/roster/classes/${classId}`, body);
  }

  private baseUrl(platform: Platform): string {
    const key = platform === 'speaking' ? 'SPEAKING_INTERNAL_URL' : 'WRITING_INTERNAL_URL';
    return (this.config.getOrThrow<string>(key)).replace(/\/+$/, '');
  }

  private async put(platform: Platform, path: string, body: unknown): Promise<{ localId: string | null }> {
    const response = await fetch(`${this.baseUrl(platform)}${path}`, {
      method: 'PUT',
      headers: {
        'content-type': 'application/json',
        'x-accounts-internal-key': this.config.getOrThrow<string>('ACCOUNTS_INTERNAL_KEY'),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`${platform} responded ${response.status} for PUT ${path}`);
    const data = (await response.json()) as { localId?: unknown };
    if (data.localId === null) return { localId: null };
    if (typeof data.localId !== 'string' || !data.localId) throw new Error(`${platform} returned no localId for PUT ${path}`);
    return { localId: data.localId };
  }
}
