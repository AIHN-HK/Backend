import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { createServer, IncomingMessage, Server } from 'node:http';
import { AddressInfo } from 'node:net';
import request = require('supertest');
import { RolesGuard } from '../../core/guards/roles.guard';
import { TransformInterceptor } from '../../core/interceptors/transform.interceptor';
import { KnowledgeClient } from './knowledge.client';
import { KnowledgeController } from './knowledge.controller';

type Seen = {
  method?: string;
  url?: string;
  key: unknown;
  type?: string;
  body: string;
};

describe('admin knowledge routes against a local ETL stand-in', () => {
  let app: INestApplication;
  let etl: Server;
  let seen: Seen[] = [];
  let answer: {
    status: number;
    body?: string;
    headers?: Record<string, string>;
  };
  const settings: Record<string, string | undefined> = {
    ETL_INTERNAL_API_KEY: 'secret-key',
  };
  const read = async (message: IncomingMessage) => {
    const parts: Buffer[] = [];
    for await (const part of message) parts.push(part as Buffer);
    return Buffer.concat(parts).toString('utf8');
  };

  beforeAll(async () => {
    etl = createServer((message, response) => {
      void read(message).then((body) => {
        seen.push({
          method: message.method,
          url: message.url,
          key: message.headers['x-internal-key'],
          type: message.headers['content-type'],
          body,
        });
        response.writeHead(answer.status, answer.headers);
        response.end(answer.body);
      });
    });
    await new Promise<void>((resolve) =>
      etl.listen(0, '127.0.0.1', () => resolve()),
    );
    settings.ETL_HTTP_URL = `http://127.0.0.1:${(etl.address() as AddressInfo).port}`;
    const module = await Test.createTestingModule({
      controllers: [KnowledgeController],
      providers: [
        KnowledgeClient,
        {
          provide: ConfigService,
          useValue: { get: (name: string) => settings[name] },
        },
      ],
    }).compile();
    app = module.createNestApplication();
    app.use((req: any, _res: unknown, next: () => void) => {
      req.user = { id: 9, role: req.headers['x-test-role'] ?? 'ADMIN' };
      next();
    });
    app.useGlobalGuards(new RolesGuard(app.get(Reflector)));
    app.useGlobalInterceptors(new TransformInterceptor(app.get(Reflector)));
    await app.init();
  });
  afterAll(async () => {
    await app.close();
    await new Promise((resolve) => etl.close(resolve));
  });
  beforeEach(() => {
    seen = [];
    answer = { status: 200, body: '{"ok":true}' };
  });
  const http = () => request(app.getHttpServer());
  const base = '/admin/knowledge';

  it.each([
    ['get', '/stats'],
    ['get', '/documents'],
    ['get', '/documents/a/file'],
    ['post', '/documents'],
    ['post', '/search'],
    ['delete', '/documents/a'],
  ] as const)('keeps students out of %s %s', async (method, path) => {
    await http()
      [method](base + path)
      .set('x-test-role', 'USER')
      .expect(403);
    expect(seen).toEqual([]);
  });

  it.each([
    ['get', '/stats', 'GET', '/v1/stats', 200],
    ['get', '/categories', 'GET', '/v1/categories', 200],
    [
      'get',
      '/documents?status=draft&page=2&size=5&evil=1&q=',
      'GET',
      '/v1/documents?status=draft&page=2&size=5',
      200,
    ],
    ['get', '/documents/a-1', 'GET', '/v1/documents/a-1', 200],
    [
      'get',
      '/documents/a-1/chunks?offset=0&limit=5',
      'GET',
      '/v1/documents/a-1/chunks?offset=0&limit=5',
      200,
    ],
    [
      'post',
      '/documents/a-1/publish',
      'POST',
      '/v1/documents/a-1/publish',
      200,
    ],
    [
      'post',
      '/documents/a-1/unpublish',
      'POST',
      '/v1/documents/a-1/unpublish',
      200,
    ],
    [
      'post',
      '/documents/a-1/reprocess',
      'POST',
      '/v1/documents/a-1/reprocess',
      202,
    ],
  ] as const)(
    '%s %s reaches ETL with the key and is wrapped',
    async (method, path, etlMethod, etlUrl, status) => {
      const response = await http()
        [method](base + path)
        .expect(status);
      expect(response.body).toMatchObject({ status, data: { ok: true } });
      expect(seen).toMatchObject([
        { method: etlMethod, url: etlUrl, key: 'secret-key' },
      ]);
    },
  );

  it('forwards JSON edits and searches unchanged', async () => {
    await http()
      .patch(`${base}/documents/a`)
      .send({ title: 'Sổ tay', tags: [] })
      .expect(200);
    await http()
      .post(`${base}/search`)
      .send({ query: 'nghề', status: null })
      .expect(200);
    expect(seen.map((item) => JSON.parse(item.body))).toEqual([
      { title: 'Sổ tay', tags: [] },
      { query: 'nghề', status: null },
    ]);
    await http().post(`${base}/search`).send([1]).expect(400);
    expect(seen).toHaveLength(2);
  });

  it('answers a delete with the id because ETL sends no body', async () => {
    answer = { status: 204 };
    const response = await http().delete(`${base}/documents/a-1`).expect(200);
    expect(response.body).toMatchObject({ status: 200, data: { id: 'a-1' } });
  });

  it('streams an upload with its form fields and file intact', async () => {
    answer = { status: 202, body: '{"id":"new"}' };
    const content = 'x'.repeat(300_000);
    const response = await http()
      .post(`${base}/documents`)
      .field('category', 'nghe')
      .attach('file', Buffer.from(content), 'sổ tay.txt')
      .expect(202);
    expect(response.body).toMatchObject({ status: 202, data: { id: 'new' } });
    expect(seen[0].type).toMatch(/^multipart\/form-data; boundary=/);
    expect(seen[0].body).toContain('name="category"\r\n\r\nnghe');
    expect(seen[0].body).toContain(content);
  });

  it('rejects a non-multipart or oversized upload before calling ETL', async () => {
    await http()
      .post(`${base}/documents`)
      .send({ category: 'nghe' })
      .expect(415);
    const controller = app.get(KnowledgeController);
    await expect(
      controller.upload(
        {
          headers: {
            'content-type': 'multipart/form-data; boundary=x',
            'content-length': String(300 * 1024 * 1024),
          },
        } as any,
        9,
      ),
    ).rejects.toMatchObject({ status: 413 });
    expect(seen).toEqual([]);
  });

  it('downloads the original file without the JSON envelope or its own type', async () => {
    answer = {
      status: 200,
      body: '<script>',
      headers: {
        'content-type': 'text/html',
        'content-disposition': "attachment; filename*=utf-8''a.html",
      },
    };
    const response = await http()
      .get(`${base}/documents/a/file`)
      .buffer(true)
      .expect(200);
    expect(response.body.toString()).toBe('<script>');
    expect(response.headers['content-type']).toBe('application/octet-stream');
    expect(response.headers['content-disposition']).toContain('a.html');
  });

  it.each([
    [404, 'DOCUMENT_NOT_FOUND'],
    [409, 'DOCUMENT_CONFLICT'],
    [413, 'DOCUMENT_TOO_LARGE'],
    [415, 'DOCUMENT_TYPE_UNSUPPORTED'],
    [422, 'DOCUMENT_INVALID'],
  ])('passes ETL status %i through as %s', async (status, code) => {
    answer = { status, body: '{"detail":"why"}' };
    const response = await http()
      .post(`${base}/documents/a/publish`)
      .expect(status);
    expect(response.body).toMatchObject({ code, message: 'why' });
  });

  it.each([500, 401, 302])('hides ETL status %i behind 503', async (status) => {
    answer = { status, body: '{"detail":"secret-key"}' };
    const response = await http().get(`${base}/stats`).expect(503);
    expect(response.body.code).toBe('KNOWLEDGE_UNAVAILABLE');
    expect(JSON.stringify(response.body)).not.toContain('secret-key');
  });

  it('never lets a document id leave the documents path', async () => {
    for (const id of ['..%2Fstats', '%2E%2E', 'a%20b'])
      await http().get(`${base}/documents/${id}`).expect(404);
    expect(seen).toEqual([]);
  });

  it('says so when ETL is not configured or not reachable', async () => {
    const url = settings.ETL_HTTP_URL;
    try {
      settings.ETL_HTTP_URL = undefined;
      const missing = await http().get(`${base}/stats`).expect(503);
      expect(missing.body.code).toBe('KNOWLEDGE_NOT_CONFIGURED');
      settings.ETL_HTTP_URL = 'http://127.0.0.1:1';
      const offline = await http().get(`${base}/stats`).expect(503);
      expect(offline.body.code).toBe('KNOWLEDGE_UNAVAILABLE');
    } finally {
      settings.ETL_HTTP_URL = url;
    }
  });
});
