import { Injectable, type CallHandler, type ExecutionContext, type NestInterceptor } from '@nestjs/common';

export const IMAGE_COOKIE = 'outwise_writing_image';
export const IMAGE_COOKIE_PATH = '/api/uploads/questions';
@Injectable()
export class ImageCredentialsInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler) {
    if (context.getType() !== 'http') return next.handle();
    const http = context.switchToHttp(), request = http.getRequest(), response = http.getResponse();
    const token = /^Bearer ([A-Za-z0-9_.-]+)$/.exec(String(request.headers.authorization ?? ''))?.[1];
    if (request.user && token && !response.headersSent && !String(request.originalUrl).startsWith('/api/auth/logout')) response.cookie(IMAGE_COOKIE, token, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: IMAGE_COOKIE_PATH, maxAge: 8 * 60 * 60 * 1000 });
    return next.handle();
  }
}
