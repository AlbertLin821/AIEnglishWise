import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { JwtAuthGuard, RolesGuard } from '../auth/guards';
import { TeachersController } from './teachers.controller';
import { TeachersService } from './teachers.service';

describe('TeachersController routes', () => {
  let app: INestApplication;
  const findById = jest.fn();
  const grantCredits = jest.fn();

  beforeAll(async () => {
    findById.mockResolvedValue({ id: 7 });
    grantCredits.mockResolvedValue({ ok: true });
    const moduleRef = await Test.createTestingModule({
      controllers: [TeachersController],
      providers: [{ provide: TeachersService, useValue: { findById, grantCredits } }],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (context: any) => {
          context.switchToHttp().getRequest().user = { id: 7, role: 'admin' };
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

  it('keeps the profile and AI credit routes', async () => {
    await request(app.getHttpServer()).get('/api/teachers/me').expect(200).expect({ id: 7 });
    await request(app.getHttpServer()).post('/api/teachers/9/credits').send({ requestId: '6f1c2a52-1b7e-4f3e-9d55-3c1f1c0f8a11', amount: 5 }).expect(201);
    expect(grantCredits).toHaveBeenCalledWith(7, 9, 5, '6f1c2a52-1b7e-4f3e-9d55-3c1f1c0f8a11');
  });

  it('no longer creates, imports, invites, re-roles, resets or deletes staff (account center owns them)', async () => {
    const server = app.getHttpServer();
    await request(server).post('/api/teachers').send({ email: 'x@example.com', password: 'password1', name: 'X' }).expect(404);
    await request(server).post('/api/teachers/import').send({ teachers: [] }).expect(404);
    await request(server).post('/api/teachers/invite').send({ email: 'x@example.com' }).expect(404);
    await request(server).patch('/api/teachers/me/password').send({ currentPassword: 'a', newPassword: 'password1' }).expect(404);
    await request(server).patch('/api/teachers/9/password').send({ password: 'password1' }).expect(404);
    await request(server).patch('/api/teachers/9/role').send({ role: 'admin' }).expect(404);
    await request(server).delete('/api/teachers/9').expect(404);
  });
});
