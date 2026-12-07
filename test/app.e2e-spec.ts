import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import request = require('supertest');
import { LocalBackendFixture } from './support/local-backend-fixture';

jest.setTimeout(120000);
describe('built AppModule HTTP contract with isolated DB/Redis', () => {
  const revision = 'a'.repeat(40);
  const fixture = new LocalBackendFixture(undefined, {
    APP_REVISION: revision,
  });
  let token: string;
  let ownerId: number;
  let otherSession: number;
  beforeAll(async () => {
    await fixture.start();
    const owners = await Promise.all(
      [1, 2].map((index) =>
        fixture.prisma.user.create({
          data: {
            email: `e2e-${index}@example.test`,
            fullname: 'E2E owner',
            password: 'unused',
            yob: new Date('2009-01-01'),
          },
        }),
      ),
    );
    ownerId = owners[0].id;
    token = new JwtService({ secret: fixture.secret }).sign({
      userId: ownerId,
    });
    const attempt = await fixture.prisma.attempt.create({
      data: { userId: owners[1].id, totalQuestions: 1 },
    });
    otherSession = (
      await fixture.prisma.chatSession.create({
        data: {
          userId: owners[1].id,
          attemptId: attempt.id,
          socketId: 'fixture',
        },
      })
    ).id;
  });
  afterAll(async () => fixture.stop());
  it('serves public liveness and readiness through the real prefix/envelope', async () => {
    const live = await request(fixture.origin)
      .get('/api/v1/health')
      .timeout(5000)
      .expect(200);
    expect(live.body.data.status).toBe('ok');
    expect(live.headers['x-request-id']).toBeTruthy();
    expect(live.headers['x-content-type-options']).toBe('nosniff');
    expect(live.headers['x-frame-options']).toBe('DENY');
    const ready = await request(fixture.origin)
      .get('/api/v1/health/ready')
      .timeout(5000)
      .expect(200);
    expect(ready.headers['cache-control']).toBe('no-store');
    expect(ready.headers['x-aihn-revision']).toBe(revision);
    expect(ready.body.data).toEqual({
      status: 'ready',
      checks: { database: true, redis: true },
    });
  });
  it('rejects unauthenticated private requests', async () => {
    await request(fixture.origin)
      .get('/api/v1/users/me')
      .timeout(5000)
      .expect(401);
  });
  it('reports a missing OTP migration as not ready even when PostgreSQL is reachable', async () => {
    await fixture.prisma.$executeRawUnsafe(
      'ALTER TABLE "Otp" RENAME COLUMN "failedAttempts" TO "fixture_missing_attempts"',
    );
    try {
      const response = await request(fixture.origin)
        .get('/api/v1/health/ready')
        .timeout(5000)
        .expect(503);
      expect(response.body.code).toBe('NOT_READY');
      expect(response.body.checks).toEqual({ database: false, redis: true });
      expect(await fixture.prisma.$queryRaw`SELECT 1 AS reachable`).toEqual([
        { reachable: 1 },
      ]);
    } finally {
      await fixture.prisma.$executeRawUnsafe(
        'ALTER TABLE "Otp" RENAME COLUMN "fixture_missing_attempts" TO "failedAttempts"',
      );
    }
    await request(fixture.origin)
      .get('/api/v1/health/ready')
      .timeout(5000)
      .expect(200);
  });
  it('rejects malformed input before persistence', async () => {
    const response = await request(fixture.origin)
      .post('/api/v1/answer/submit-v2')
      .auth(token, { type: 'bearer' })
      .send({ attemptId: 1, answers: [{ questionId: 1, check: 'false' }] })
      .timeout(5000)
      .expect(400);
    expect(response.body.message).toBe('Validation failed');
    expect(await fixture.prisma.answer.count()).toBe(0);
  });
  it('denies another owner session without exposing messages', async () => {
    const response = await request(fixture.origin)
      .get(`/api/v1/chat/sessions/${otherSession}/messages`)
      .auth(token, { type: 'bearer' })
      .timeout(5000)
      .expect(403);
    expect(response.body).not.toHaveProperty('data');
  });
  it('paginates owned sessions and messages through ties at the same timestamp', async () => {
    const createdAt = new Date('2026-11-30T10:00:00Z');
    const attempt = await fixture.prisma.attempt.create({
      data: { userId: ownerId, totalQuestions: 108 },
    });
    await fixture.prisma.chatSession.createMany({
      data: Array.from({ length: 51 }, () => ({
        userId: ownerId,
        attemptId: attempt.id,
        socketId: 'fixture',
        createdAt,
      })),
    });
    const api = request(fixture.origin);
    const first = await api
      .get('/api/v1/chat/sessions')
      .auth(token, { type: 'bearer' })
      .expect(200);
    const second = await api
      .get('/api/v1/chat/sessions')
      .auth(token, { type: 'bearer' })
      .query({ cursor: first.headers['x-next-cursor'] })
      .expect(200);
    expect(first.body.data).toHaveLength(50);
    expect(second.body.data).toHaveLength(1);
    expect(second.body.data[0].id).toBeLessThan(first.body.data[49].id);
    expect(second.headers['x-next-cursor']).toBeUndefined();

    const sessionId = first.body.data[0].id;
    await fixture.prisma.chatMessage.createMany({
      data: Array.from({ length: 51 }, () => ({
        sessionId,
        content: 'fixture',
        role: 'user',
        createdAt,
      })),
    });
    const path = `/api/v1/chat/sessions/${sessionId}/messages`;
    const messages = await api
      .get(path)
      .auth(token, { type: 'bearer' })
      .expect(200);
    const remaining = await api
      .get(path)
      .auth(token, { type: 'bearer' })
      .query({ cursor: messages.headers['x-next-cursor'] })
      .expect(200);
    expect(messages.body.data).toHaveLength(50);
    expect(remaining.body.data).toHaveLength(1);
    expect(remaining.body.data[0].id).toBeGreaterThan(
      messages.body.data[49].id,
    );
    expect(remaining.headers['x-next-cursor']).toBeUndefined();
    await api
      .get(path)
      .auth(token, { type: 'bearer' })
      .query({ cursor: 'invalid' })
      .expect(400);

    await api
      .delete(`/api/v1/chat/sessions/${otherSession}`)
      .auth(token, { type: 'bearer' })
      .expect(403);
    await api
      .delete(`/api/v1/chat/sessions/${sessionId}`)
      .auth(token, { type: 'bearer' })
      .expect(200);
    expect(
      await fixture.prisma.chatSession.findUnique({ where: { id: sessionId } }),
    ).toBeNull();
  });

  it('deletes current user account and personal data after password confirmation', async () => {
    const disposable = await fixture.prisma.user.create({
      data: {
        email: 'delete-me@example.test',
        fullname: 'Delete Me',
        password: await bcrypt.hash('DeletePass123!', 4),
        yob: new Date('2009-01-01'),
      },
    });
    const disposableToken = new JwtService({ secret: fixture.secret }).sign({
      userId: disposable.id,
    });
    const attempt = await fixture.prisma.attempt.create({
      data: { userId: disposable.id, totalQuestions: 108 },
    });
    await fixture.prisma.chatSession.create({
      data: {
        userId: disposable.id,
        attemptId: attempt.id,
        socketId: 'disposable',
      },
    });
    const api = request(fixture.origin);
    await api
      .delete('/api/v1/users/me')
      .auth(disposableToken, { type: 'bearer' })
      .send({ password: 'WrongPassword1!' })
      .expect(401);
    await api
      .delete('/api/v1/users/me')
      .auth(disposableToken, { type: 'bearer' })
      .send({ password: 'DeletePass123!' })
      .expect(200);
    expect(
      await fixture.prisma.user.findUnique({ where: { id: disposable.id } }),
    ).toBeNull();
    expect(
      await fixture.prisma.attempt.findMany({
        where: { userId: disposable.id },
      }),
    ).toHaveLength(0);
    expect(
      await fixture.prisma.chatSession.findMany({
        where: { userId: disposable.id },
      }),
    ).toHaveLength(0);
  });
});
