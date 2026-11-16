import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { JwtAuthGuard, RolesGuard } from '../auth/guards';
import { TeachersController } from './teachers.controller';
import { TeachersService } from './teachers.service';

describe('TeachersController routes', () => {
  let app: INestApplication;
  const updateOwnPassword = jest.fn();

  beforeAll(async () => {
    updateOwnPassword.mockResolvedValue({ ok: true });
    const moduleRef = await Test.createTestingModule({
      controllers: [TeachersController],
      providers: [
        {
          provide: TeachersService,
          useValue: { updateOwnPassword },
        },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (context: any) => {
          context.switchToHttp().getRequest().user = { id: 7, role: 'teacher' };
          return true;
        },
      })
      .overrideGuard(RolesGuard)
      .useValue({ canActivate: () => true })
      .compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ transform: true }));
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('routes /me/password to the self-service handler before /:id/password', async () => {
    await request(app.getHttpServer())
      .patch('/api/teachers/me/password')
      .send({ currentPassword: 'old-password', newPassword: 'new-password' })
      .expect(200)
      .expect({ ok: true });

    expect(updateOwnPassword).toHaveBeenCalledWith(7, 'old-password', 'new-password');
  });
});
