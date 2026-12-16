import { createHash, createHmac } from 'node:crypto';
import { chmod, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { JwtService } from '@nestjs/jwt';
import request = require('supertest');
import WebSocket = require('ws');
import { io, Socket } from 'socket.io-client';
import { LocalBackendFixture } from './support/local-backend-fixture';
import { importCareerData } from '../scripts/import-career-data';
import { codes } from '../src/modules/career/domain/scoring';

jest.setTimeout(180000);
describe('career journey against migrated PostgreSQL, Redis, Bull and local AI protocol', () => {
  let fixture: LocalBackendFixture, ai: WebSocket.Server, socket: Socket;
  let access: string,
    adminToken: string,
    otherAccess: string,
    owner: number,
    attemptId: number,
    runId: string;
  const contexts: any[] = [];
  beforeAll(async () => {
    ai = new WebSocket.Server({ host: '127.0.0.1', port: 0 });
    await new Promise<void>((resolve) => ai.once('listening', resolve));
    ai.on('connection', (connection) =>
      connection.once('message', (raw) => {
        contexts.push(JSON.parse(raw.toString()));
        connection.send(JSON.stringify({ type: 'start' }));
        connection.send(
          JSON.stringify({
            type: 'token',
            content: 'Local protocol fixture answer',
          }),
        );
        connection.send(JSON.stringify({ type: 'end' }));
      }),
    );
    fixture = new LocalBackendFixture(undefined, {
      AI_WS_URL: `ws://127.0.0.1:${(ai.address() as { port: number }).port}`,
    });
    await fixture.start();
    await importCareerData(fixture.prisma);
    await fixture.prisma.priority.createMany({
      data: codes.map((type, i) => ({ type, priority: i + 1 })),
    });
    await fixture.prisma.question.createMany({
      data: codes.flatMap((type) =>
        Array.from({ length: 6 }, (_, i) => ({
          content: `Fixture ${type} ${i}`,
          type,
          dimension: 'INTEREST' as const,
        })),
      ),
    });
    for (const code of codes)
      await fixture.prisma.topCode.create({
        data: {
          code,
          title: `Fixture ${code}`,
          personality: [],
          strengths: [],
          weaknesses: [],
          careers: [],
        },
      });
    const other = await fixture.prisma.user.create({
      data: {
        email: 'other@example.test',
        fullname: 'Other fixture',
        password: 'unused',
        yob: new Date('2009-01-01'),
      },
    });
    otherAccess = new JwtService({ secret: fixture.secret }).sign({
      userId: other.id,
    });
  });
  afterAll(async () => {
    socket?.disconnect();
    if (ai) {
      for (const c of ai.clients) c.terminate();
      await new Promise<void>((resolve) => ai.close(() => resolve()));
    }
    await fixture?.stop();
  });
  it('returns Vietnamese skill names for the CEO career and skill picker', async () => {
    const detail = await request(fixture.origin)
      .get('/api/v1/careers/11-1011.00')
      .expect(200);
    expect(detail.body.data.skills.map(({ skill }) => skill.name)).toEqual(
      expect.arrayContaining([
        'Giao tiếp bằng lời',
        'Tư duy phản biện',
        'Phối hợp',
        'Giải quyết vấn đề phức tạp',
        'Đánh giá và ra quyết định',
        'Đánh giá hệ thống',
      ]),
    );
    const skills = await request(fixture.origin)
      .get('/api/v1/careers/skills')
      .expect(200);
    expect(skills.body.data).toHaveLength(35);
    expect(skills.body.data).toContainEqual({
      id: '2.B.3.e',
      name: 'Lập trình',
    });
    expect(
      await fixture.prisma.skill.findUnique({ where: { id: '2.B.3.e' } }),
    ).toMatchObject({ name: 'Programming' });
  });
  it('registers with hashed one-use OTP and logs in through the public auth contract', async () => {
    const email = 'journey@example.test',
      code = '234567';
    await fixture.prisma.otp.create({
      data: {
        email,
        code: createHmac('sha256', fixture.secret)
          .update(JSON.stringify([email, 'REGISTER', code]))
          .digest('hex'),
        type: 'REGISTER',
        expiresAt: new Date(Date.now() + 600000),
      },
    });
    const input = {
      email,
      password: 'Fixture-password-123',
      fullname: 'Journey fixture',
      phone: '0901234567',
      yob: '2009-11-30',
      otpCode: code,
    };
    await request(fixture.origin)
      .post('/api/v1/auth/register')
      .send({ ...input, otpCode: '000000' })
      .expect(401);
    const registered = await request(fixture.origin)
      .post('/api/v1/auth/register')
      .send(input)
      .expect(201);
    owner = registered.body.data.user.id;
    const login = await request(fixture.origin)
      .post('/api/v1/auth/login')
      .send({ email, password: input.password })
      .expect(201);
    const refresh = login.body.data.refreshToken;
    expect(
      await fixture.prisma.refreshToken.findFirstOrThrow({
        where: { userId: owner },
      }),
    ).toMatchObject({
      token: createHash('sha256').update(refresh).digest('hex'),
    });
    const rotated = await request(fixture.origin)
      .post('/api/v1/auth/refresh')
      .auth(refresh, { type: 'bearer' })
      .expect(200);
    access = rotated.body.data.accessToken;
    await request(fixture.origin)
      .post('/api/v1/auth/refresh')
      .auth(refresh, { type: 'bearer' })
      .expect(401);
    expect(
      (await fixture.prisma.otp.findFirstOrThrow({ where: { email } })).used,
    ).toBe(true);
    expect(JSON.stringify(registered.body)).not.toContain(input.password);
  });
  it('completes all 36 boolean fixture questions and reads owned result/history', async () => {
    const attempt = await request(fixture.origin)
      .post('/api/v1/test-session')
      .auth(access, { type: 'bearer' })
      .send({})
      .expect(201);
    attemptId = attempt.body.data.id;
    expect(attempt.body.data.totalQuestions).toBe(36);
    const questions = await fixture.prisma.question.findMany({
      orderBy: { id: 'asc' },
    });
    const body = {
      attemptId,
      answers: questions.map((q, i) => ({
        questionId: q.id,
        value: q.type === 'I' ? 4 : i % 5 === 0 ? 3 : 1,
      })),
    };
    await request(fixture.origin)
      .post('/api/v1/answer/submit')
      .auth(otherAccess, { type: 'bearer' })
      .send(body)
      .expect(403);
    await request(fixture.origin)
      .post('/api/v1/answer/submit')
      .auth(access, { type: 'bearer' })
      .send(body)
      .expect(201);
    await request(fixture.origin)
      .get(`/api/v1/result/${attemptId}`)
      .auth(access, { type: 'bearer' })
      .expect(200);
    await request(fixture.origin)
      .get(`/api/v1/result/${attemptId}suffix`)
      .auth(access, { type: 'bearer' })
      .expect(400);
    await request(fixture.origin)
      .get(`/api/v1/result/${attemptId}`)
      .auth(otherAccess, { type: 'bearer' })
      .expect(404);
    const history = await request(fixture.origin)
      .get('/api/v1/test-session/history-by-user')
      .auth(access, { type: 'bearer' })
      .expect(200);
    expect(history.body.data.formattedHistory[0].attemptId).toBe(attemptId);
    const storedAttempt = await fixture.prisma.attempt.findUniqueOrThrow({
      where: { id: attemptId },
    });
    expect(history.body.data.formattedHistory[0].finishAt).toBe(
      storedAttempt.finishAt.toISOString(),
    );
    const analysis = await request(fixture.origin)
      .get(`/api/v1/result/analyze-result/${attemptId}`)
      .auth(access, { type: 'bearer' })
      .expect(200);
    expect(analysis.body.data.finishAt).toBe(
      storedAttempt.finishAt.toISOString(),
    );
  });
  it('persists profile with concurrency control and immutable explained recommendations', async () => {
    const payload = {
      revision: 0,
      skills: [{ skillId: '2.B.3.e', level: 0 }],
      interests: { R: 0, I: 5, A: 2, S: 1, E: 1, C: 3 },
      targetCareerId: '15-1252.00',
    };
    await request(fixture.origin)
      .put('/api/v1/career/profile')
      .auth(access, { type: 'bearer' })
      .send(payload)
      .expect(200);
    await request(fixture.origin)
      .put('/api/v1/career/profile')
      .auth(access, { type: 'bearer' })
      .send(payload)
      .expect(409);
    const response = await request(fixture.origin)
      .post('/api/v1/career/recommendations')
      .auth(access, { type: 'bearer' })
      .send({ attemptId })
      .expect(201);
    runId = response.body.data.id;
    expect(response.body.data.algorithmVersion).toBe('aihn-riasec-2.0.0');
    expect(response.body.data.items).toHaveLength(10);
    for (const row of response.body.data.items) {
      expect(row.score).toBeCloseTo(
        row.contributions.reduce(
          (sum: number, c: any) => sum + c.contribution,
          0,
        ),
      );
      expect(row.sourceVersion).toBe('O*NET 31.0');
    }
    await request(fixture.origin)
      .get(`/api/v1/career/recommendations/${runId}`)
      .auth(otherAccess, { type: 'bearer' })
      .expect(404);
    await request(fixture.origin)
      .post('/api/v1/career/recommendations')
      .auth(otherAccess, { type: 'bearer' })
      .send({ attemptId })
      .expect(404);
  });
  it('derives gaps, creates an owned phased roadmap and preserves evidence on regeneration', async () => {
    const gap = await request(fixture.origin)
      .get('/api/v1/career/gaps/15-1252.00')
      .auth(access, { type: 'bearer' })
      .expect(200);
    expect(
      gap.body.data.gaps.some((g: any) => g.current === null && g.gap === null),
    ).toBe(true);
    const response = await request(fixture.origin)
      .post('/api/v1/career/goals')
      .auth(access, { type: 'bearer' })
      .send({ careerId: '15-1252.00' })
      .expect(201);
    let goal = response.body.data;
    await request(fixture.origin)
      .post('/api/v1/career/goals')
      .auth(access, { type: 'bearer' })
      .send({ careerId: '15-1252.00' })
      .expect(409);
    const later = goal.tasks.find((t: any) => t.phase === 3);
    await request(fixture.origin)
      .patch(`/api/v1/career/goals/${goal.id}/tasks/${later.id}`)
      .auth(access, { type: 'bearer' })
      .send({ revision: goal.revision, done: true, evidence: 'premature' })
      .expect(409);
    const first = goal.tasks[0];
    await request(fixture.origin)
      .patch(`/api/v1/career/goals/${goal.id}/tasks/${first.id}`)
      .auth(otherAccess, { type: 'bearer' })
      .send({ revision: goal.revision, done: true, evidence: 'wrong owner' })
      .expect(404);
    const updated = await request(fixture.origin)
      .patch(`/api/v1/career/goals/${goal.id}/tasks/${first.id}`)
      .auth(access, { type: 'bearer' })
      .send({
        revision: goal.revision,
        done: true,
        evidence: 'Read work activities and recorded reflections',
      })
      .expect(200);
    await request(fixture.origin)
      .patch(`/api/v1/career/goals/${goal.id}/tasks/${first.id}`)
      .auth(access, { type: 'bearer' })
      .send({ revision: goal.revision, done: false, evidence: '' })
      .expect(409);
    goal = updated.body.data;
    const regenerated = await request(fixture.origin)
      .post(`/api/v1/career/goals/${goal.id}/regenerate`)
      .auth(access, { type: 'bearer' })
      .send({ revision: goal.revision })
      .expect(201);
    expect(
      regenerated.body.data.tasks.find((t: any) => t.id === first.id),
    ).toMatchObject({
      done: true,
      evidence: 'Read work activities and recorded reflections',
    });
    const other = await request(fixture.origin)
      .get('/api/v1/career/goals')
      .auth(otherAccess, { type: 'bearer' })
      .expect(200);
    expect(other.body.data).toEqual([]);
  });
  it('reports real analytics and enforces DB-authoritative admin publishing with audit', async () => {
    const analytics = await request(fixture.origin)
      .get('/api/v1/career/analytics')
      .auth(access, { type: 'bearer' })
      .expect(200);
    expect(analytics.body.data.counts.assessments).toBe(1);
    expect(analytics.body.data.delta).toBeNull();
    expect(analytics.body.data.goals[0].completed).toBe(1);
    await request(fixture.origin)
      .get('/api/v1/admin/career-analytics')
      .auth(access, { type: 'bearer' })
      .expect(403);
    const admin = await fixture.prisma.user.create({
      data: {
        email: 'admin-career@example.test',
        fullname: 'Admin fixture',
        role: 'ADMIN',
        password: 'unused',
        yob: new Date('2000-01-01'),
      },
    });
    adminToken = new JwtService({ secret: fixture.secret }).sign({
      userId: admin.id,
    });
    const detail = await request(fixture.origin)
      .get('/api/v1/careers/15-1252.00')
      .expect(200);
    const revision = detail.body.data.revision;
    await importCareerData(fixture.prisma);
    expect(
      (
        await fixture.prisma.career.findUniqueOrThrow({
          where: { id: '15-1252.00' },
        })
      ).revision,
    ).toBe(revision);
    await request(fixture.origin)
      .patch('/api/v1/admin/career-data/15-1252.00')
      .auth(adminToken, { type: 'bearer' })
      .send({ revision, active: false })
      .expect(200);
    await request(fixture.origin).get('/api/v1/careers/15-1252.00').expect(404);
    const saved = await request(fixture.origin)
      .get(`/api/v1/career/recommendations/${runId}`)
      .auth(access, { type: 'bearer' })
      .expect(200);
    expect(saved.body.data.items.length).toBe(10);
    expect(
      await fixture.prisma.adminAuditLog.count({
        where: { actorId: admin.id, entity: 'Career' },
      }),
    ).toBe(1);
    await request(fixture.origin)
      .patch('/api/v1/admin/career-data/15-1252.00')
      .auth(adminToken, { type: 'bearer' })
      .send({ revision: revision + 1, active: true })
      .expect(200);
    const stats = await request(fixture.origin)
      .get('/api/v1/admin/career-analytics')
      .auth(adminToken, { type: 'bearer' })
      .expect(200);
    expect(stats.body.data.careers).toBe(923);
  });
  it('preserves conversation memory through two Socket.IO/Bull/AI turns and saved history', async () => {
    socket = io(fixture.origin, {
      auth: { token: access },
      transports: ['websocket'],
      reconnection: false,
      autoConnect: false,
    });
    const session: any = await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('connect timeout')), 10000);
      socket.once('connected', (value) => {
        clearTimeout(t);
        resolve(value);
      });
      socket.connect();
    });
    expect(session.userID).toBe(owner);
    for (const content of [
      'First fixture question',
      'Second fixture question',
    ]) {
      const terminal: any = await new Promise((resolve, reject) => {
        const t = setTimeout(() => reject(new Error('turn timeout')), 15000);
        socket.once('answer_end', (value) => {
          clearTimeout(t);
          resolve(value);
        });
        socket.emit('ask', { sessionId: session.sessionId, content });
      });
      expect(terminal.status).toBe('completed');
    }
    expect(
      contexts[1].history.some(
        (m: any) =>
          m.role === 'assistant' &&
          m.content === 'Local protocol fixture answer',
      ),
    ).toBe(true);
    expect(JSON.stringify(contexts)).not.toMatch(
      /Fixture-password|accessToken|refreshToken|journey@example/,
    );
    expect(contexts[1].profile_json.career_context.target.id).toBe(
      '15-1252.00',
    );
    expect(contexts[1].profile_json.career_context.recommendation.id).toBe(
      runId,
    );
    expect(contexts[1].profile_json.career_context.roadmaps[0].completed).toBe(
      1,
    );
    const history = await request(fixture.origin)
      .get(`/api/v1/chat/sessions/${session.sessionId}/messages`)
      .auth(access, { type: 'bearer' })
      .expect(200);
    expect(history.body.data).toHaveLength(4);
    await request(fixture.origin)
      .get(`/api/v1/chat/sessions/${session.sessionId}/messages`)
      .auth(otherAccess, { type: 'bearer' })
      .expect(403);
  });
  it('creates and edits an internal occupation, protects its image, and keeps saved rankings and goals', async () => {
    const api = request(fixture.origin);
    const auth = (req: request.Test) =>
      req.auth(adminToken, { type: 'bearer' });
    const adminPath = '/api/v1/admin/career-data';
    const saved = await fixture.prisma.recommendationRun.findUniqueOrThrow({
      where: { id: runId },
    });
    const normalized = (saved.input as { normalized: Record<string, number> })
      .normalized;
    const riasec = Object.fromEntries(
      codes.map((code) => [code, (normalized[code] / 100) * 7]),
    );
    const skillId = '2.B.3.e';
    const draft = {
      title: 'Nghề biên tập thử',
      description: 'Mô tả nghề.',
      riasec: Object.fromEntries(codes.map((code) => [code, 0])),
      sourceKind: 'internal',
      sourceVersion: 'Biên tập nội bộ',
      sourceUrl: null,
      tasks: [' Kiểm tra dữ liệu '],
      education: 'Học theo dự án',
      skills: [{ skillId, importance: 4, level: 3 }],
    };
    await api.post(adminPath).send(draft).expect(401);
    await api
      .post(adminPath)
      .auth(access, { type: 'bearer' })
      .send(draft)
      .expect(403);
    const created = (await auth(api.post(adminPath)).send(draft).expect(201))
      .body.data;
    expect(created).toMatchObject({
      active: false,
      revision: 1,
      sourceUrl: null,
      tasks: ['Kiểm tra dữ liệu'],
    });
    expect(created.id).toMatch(/^[a-f0-9-]{36}$/);
    const path = `${adminPath}/${created.id}`;
    const publicPath = `/api/v1/careers/${created.id}`;
    await api.get(publicPath).expect(404);
    await auth(api.patch(path)).send({ revision: 1, active: true }).expect(400);
    await auth(api.patch(path))
      .send({
        revision: 1,
        skills: [{ skillId: 'unknown', level: 1, importance: 1 }],
      })
      .expect(400);
    await auth(api.patch(path))
      .send({ revision: 1, skills: [...draft.skills, ...draft.skills] })
      .expect(400);
    const edits = await Promise.all(
      ['a', 'b'].map((suffix) =>
        auth(api.patch(path)).send({
          revision: 1,
          riasec,
          title: `${draft.title} ${suffix}`,
        }),
      ),
    );
    expect(edits.map((res) => res.status).sort()).toEqual([200, 409]);
    const audit = () =>
      fixture.prisma.adminAuditLog.count({
        where: { entity: 'Career', targetId: created.id },
      });
    expect(await audit()).toBe(2);
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAYAAAAECAIAAAAiZtkUAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEUlEQVQImWOQKKhEQwzkCgEAivEYGZwMFxgAAAAASUVORK5CYII=',
      'base64',
    );
    const upload = (revision: number, image: Buffer, mime = 'image/png') =>
      auth(api.put(`${path}/image`))
        .field('revision', String(revision))
        .field('alt', 'Hình hướng nghiệp thử')
        .attach('image', image, { filename: 'career.png', contentType: mime });
    const limit = 5 * 1024 * 1024;
    const image = (
      await upload(
        2,
        Buffer.concat([png, Buffer.alloc(limit - png.length)]),
      ).expect(200)
    ).body.data;
    expect(image).toMatchObject({
      revision: 3,
      imageAlt: 'Hình hướng nghiệp thử',
    });
    expect(image).not.toHaveProperty('imageKey');
    await api.get(`${publicPath}/image`).expect(404);
    await api.get(image.imageUrl).auth(access, { type: 'bearer' }).expect(403);
    const adminImage = await auth(api.get(image.imageUrl))
      .expect(200)
      .expect('content-type', /image\/webp/);
    await upload(3, Buffer.from('<svg/>')).expect(400);
    await upload(3, png, 'image/jpeg').expect(400);
    const oversized = await upload(3, Buffer.alloc(limit + 1));
    expect([400, 413]).toContain(oversized.status);
    await upload(2, png).expect(409);
    const imageDirectory = join(fixture.directory, 'career-images');
    if (process.getuid && process.getuid() !== 0) {
      await chmod(imageDirectory, 0o500);
      try {
        await upload(3, png).expect(500);
      } finally {
        await chmod(imageDirectory, 0o700);
      }
    }
    expect(
      await readdir(join(fixture.directory, 'career-images')),
    ).toHaveLength(1);
    expect((await auth(api.get(image.imageUrl)).expect(200)).body).toEqual(
      adminImage.body,
    );
    expect(await audit()).toBe(3);
    await auth(api.patch(path)).send({ revision: 3, active: true }).expect(200);
    const published = (await api.get(publicPath).expect(200)).body.data;
    await api.get(published.imageUrl).expect(200);
    const recommend = () =>
      api
        .post('/api/v1/career/recommendations')
        .auth(access, { type: 'bearer' })
        .send({ attemptId })
        .expect(201);
    const ranked = (await recommend()).body.data;
    const match = ranked.items.find((item) => item.careerId === created.id);
    expect(match).toMatchObject({ sourceKind: 'internal', sourceUrl: null });
    expect(match.score).toBeCloseTo(100);
    await api
      .put('/api/v1/career/profile')
      .auth(access, { type: 'bearer' })
      .send({
        revision: 1,
        targetCareerId: created.id,
        skills: [{ skillId, level: 5 }],
      })
      .expect(200);
    const rescored = (await recommend()).body.data;
    expect(rescored.items.map((item) => item.careerId)).toEqual(
      ranked.items.map((item) => item.careerId),
    );
    expect(
      rescored.items.find((item) => item.careerId === created.id).components
        .skills,
    ).toBe(100);
    await api
      .post('/api/v1/career/goals')
      .auth(access, { type: 'bearer' })
      .send({ careerId: created.id })
      .expect(201);
    await auth(api.patch(path))
      .send({ revision: 4, active: false, title: 'Tên đã cập nhật' })
      .expect(200);
    await api.get(published.imageUrl).expect(404);
    await auth(api.delete(`${path}/image?revision=5`)).expect(200);
    expect(
      await readdir(join(fixture.directory, 'career-images')),
    ).toHaveLength(0);
    expect(
      (await recommend()).body.data.items.some(
        (item) => item.careerId === created.id,
      ),
    ).toBe(false);
    const historical = await api
      .get(`/api/v1/career/recommendations/${ranked.id}`)
      .auth(access, { type: 'bearer' })
      .expect(200);
    expect(historical.body.data.items).toEqual(ranked.items);
    const goals = await api
      .get('/api/v1/career/goals')
      .auth(access, { type: 'bearer' })
      .expect(200);
    expect(goals.body.data.some((goal) => goal.careerId === created.id)).toBe(
      true,
    );
  });
});
