/**
 * 需可連線資料庫（Prisma）且 JWT 與後端一致。
 * 執行：cd server && npm run test:e2e
 */
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import request from 'supertest';
import { sign } from 'jsonwebtoken';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Teacher API JWT / 角色 (e2e)', () => {
  let app: INestApplication;
  let jwtSecret: string;
  let prisma: PrismaService;
  let teacherId: number;
  let studentId: number;

  beforeAll(async () => {
    const database = process.env.AUTH_TEST_DATABASE_URL;
    if (!database) throw new Error('AUTH_TEST_DATABASE_URL is required');
    const url = new URL(database);
    if (!['localhost', '127.0.0.1'].includes(url.hostname) || !url.pathname.includes('auth_test')) throw new Error('Use an isolated local database');
    process.env.DB_URL = process.env.DATABASE_URL = process.env.DIRECT_URL = database;
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
    jwtSecret =
      app.get(ConfigService).get<string>('JWT_SECRET') || 'fallback-secret';
    prisma = app.get(PrismaService);
    teacherId = (await prisma.teacher.create({ data: { email: `jwt-qa-${Date.now()}@example.com`, name: 'JWT test', role: 'teacher', passwordHash: 'unused-in-token-tests' } })).id;
    studentId = (await prisma.student.create({ data: { studentId: `jwt-qa-${Date.now()}`, name: 'JWT test' } })).id;
  });

  afterAll(async () => {
    if (studentId) await prisma.student.delete({ where: { id: studentId } });
    if (teacherId) await prisma.teacher.delete({ where: { id: teacherId } });
    await app.close();
  });

  it('無 token 存取 GET /api/exams 為 401', () => {
    return request(app.getHttpServer()).get('/api/exams').expect(401);
  });

  it('student 角色 JWT 存取 GET /api/exams 為 403', () => {
    const token = sign(
      { sub: studentId, role: 'student', authVersion: 0 },
      jwtSecret,
      { expiresIn: '1h' },
    );
    return request(app.getHttpServer())
      .get('/api/exams')
      .set('Authorization', `Bearer ${token}`)
      .expect(403);
  });

  it('過期 teacher JWT 存取 GET /api/exams 為 401', () => {
    const token = sign(
      { sub: teacherId, role: 'teacher', authVersion: 0 },
      jwtSecret,
      { expiresIn: '-10s' },
    );
    return request(app.getHttpServer())
      .get('/api/exams')
      .set('Authorization', `Bearer ${token}`)
      .expect(401);
  });

  it('有效 teacher JWT 存取 GET /api/exams 為 200', () => {
    const token = sign(
      { sub: teacherId, role: 'teacher', authVersion: 0 },
      jwtSecret,
      { expiresIn: '1h' },
    );
    return request(app.getHttpServer())
      .get('/api/exams')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
  });
});
