import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(configService: ConfigService) {
    const rawSecret = configService.get<string>('JWT_SECRET');
    const secret = rawSecret?.trim() || 'fallback-secret';
    if ((configService.get<string>('NODE_ENV') || '').trim() === 'production' && secret === 'fallback-secret') {
      throw new Error('JWT_SECRET 未設定或為空白；正式環境拒絕啟動');
    }
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: secret,
    });
  }

  async validate(payload: any) {
    return { id: payload.sub, email: payload.email, role: payload.role, type: payload.type };
  }
}
