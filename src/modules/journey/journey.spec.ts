import { ConfigService } from '@nestjs/config';
import { JourneyClient, studentKey } from './journey.client';
import { JourneyController } from './journey.controller';
import { JourneyService } from './journey.service';

function respond(status: number, body?: unknown) {
  return new Response(body === undefined ? '' : JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('JourneyClient (Backend -> AI-Service REST)', () => {
  const fetchMock = jest.fn();
  const realFetch = global.fetch;
  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock as any;
  });
  afterAll(() => {
    global.fetch = realFetch;
  });
  const client = (values: Record<string, unknown> = {}) =>
    new JourneyClient(
      new ConfigService({
        AI_HTTP_URL: 'http://ai:8000',
        AI_WS_URL: '',
        INTERNAL_API_KEY: 'secret-key',
        ...values,
      }),
    );

  it('names the student from the id and sends the internal key server-side', async () => {
    fetchMock.mockResolvedValue(respond(200, { revision: 3 }));
    await expect(
      client().request(42, {
        method: 'PUT',
        path: '/basket/K%E1%BA%BF%20to%C3%A1n/form',
        body: { revision: 3, bieu_mau: {} },
      }),
    ).resolves.toEqual({ revision: 3 });
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe(
      'http://ai:8000/api/v1/journey/user-42/basket/K%E1%BA%BF%20to%C3%A1n/form',
    );
    expect(init.method).toBe('PUT');
    expect(init.headers['x-internal-key']).toBe('secret-key');
    expect(JSON.parse(init.body)).toEqual({ revision: 3, bieu_mau: {} });
    expect(studentKey(42)).toBe('user-42');
  });
  it('drops empty query values and keeps the rest', async () => {
    fetchMock.mockResolvedValue(respond(200, []));
    await client().request(1, {
      path: '/messages',
      query: { limit: 30, before: undefined, session_no: '' },
    });
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      'http://ai:8000/api/v1/journey/user-1/messages?limit=30',
    );
  });
  it.each([
    [404, 'JOURNEY_NOT_FOUND'],
    [409, 'JOURNEY_CONFLICT'],
    [422, 'JOURNEY_INVALID'],
    [423, 'CHAT_IN_PROGRESS'],
  ])('passes AI status %i through as %s', async (status, code) => {
    fetchMock.mockResolvedValue(respond(status, { detail: 'why' }));
    await expect(client().request(1)).rejects.toMatchObject({
      status,
      response: { code, message: 'why' },
    });
  });
  it('keeps structured validation details from AI-Service', async () => {
    const detail = [{ loc: ['body', 'revision'], msg: 'required' }];
    fetchMock.mockResolvedValue(respond(422, { detail }));
    await expect(client().request(1)).rejects.toMatchObject({
      status: 422,
      response: { code: 'JOURNEY_INVALID', errors: detail },
    });
  });
  it.each([
    ['a 5xx answer', () => Promise.resolve(respond(500, { detail: 'boom' }))],
    ['a 401 (wrong key)', () => Promise.resolve(respond(401, {}))],
    ['a network failure', () => Promise.reject(new TypeError('fetch failed'))],
  ])('turns %s into 503 AI_UNAVAILABLE', async (_name, outcome) => {
    fetchMock.mockImplementation(outcome);
    await expect(client().request(1)).rejects.toMatchObject({
      status: 503,
      response: { code: 'AI_UNAVAILABLE' },
    });
  });
  it.each(['', 'broken', 'null'])(
    'rejects invalid successful body %s',
    async (body) => {
      fetchMock.mockResolvedValue(new Response(body, { status: 200 }));
      await expect(client().request(1)).rejects.toMatchObject({
        status: 503,
        response: { code: 'AI_UNAVAILABLE' },
      });
    },
  );
  it('maps body read failure to AI_UNAVAILABLE', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      text: () => Promise.reject(new Error('timeout')),
    });
    await expect(client().request(1)).rejects.toMatchObject({ status: 503 });
  });
  it('allows an empty 204 only for DELETE', async () => {
    fetchMock.mockImplementation(() =>
      Promise.resolve(new Response(null, { status: 204 })),
    );
    await expect(client().deleteStudent(1)).resolves.toBeUndefined();
    await expect(client().request(1)).rejects.toMatchObject({ status: 503 });
  });
  it('refuses to call anything when AI_HTTP_URL is missing', async () => {
    const c = client({ AI_HTTP_URL: '' });
    expect(c.isConfigured()).toBe(false);
    await expect(c.request(1)).rejects.toMatchObject({
      status: 503,
      response: { code: 'AI_NOT_CONFIGURED' },
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it.each([
    {},
    { deleted: false },
    { deleted: 'true' },
    { journey_deleted: true },
    { journey_deleted: 'true', messages_deleted: 0 },
    { journey_deleted: true, messages_deleted: -1 },
    [],
  ])('rejects an unconfirmed erasure: %j', async (ack) => {
    fetchMock.mockResolvedValue(respond(200, ack));
    await expect(client().deleteStudent(1)).rejects.toMatchObject({
      status: 503,
    });
  });
  it.each([
    { journey_deleted: true, messages_deleted: 3 },
    { journey_deleted: false, messages_deleted: 0 },
  ])('accepts AI-Service erasure summary: %j', async (ack) => {
    fetchMock.mockResolvedValue(respond(200, ack));
    await expect(client().deleteStudent(1)).resolves.toEqual(ack);
  });
  it('blocks erasure when WS is configured without an HTTP endpoint', async () => {
    await expect(
      client({
        AI_HTTP_URL: '',
        AI_WS_URL: 'wss://ai.example.test',
      }).eraseIfConfigured(1),
    ).rejects.toMatchObject({ status: 503 });
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('allows erasure when neither AI endpoint is configured', async () => {
    await expect(
      client({ AI_HTTP_URL: '' }).eraseIfConfigured(1),
    ).resolves.toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('deletes the whole student at AI-Service', async () => {
    fetchMock.mockResolvedValue(respond(200, { deleted: true }));
    await client().deleteStudent(7);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe('http://ai:8000/api/v1/journey/user-7');
    expect(init.method).toBe('DELETE');
  });
});

describe('journey routes', () => {
  function setup(completed = true) {
    const request = jest.fn(async () => ({ ok: true }));
    const attempts = {
      latestCompleted: jest.fn(async () => (completed ? { id: 1 } : null)),
    };
    const controller = new JourneyController(
      new JourneyService({ request } as any, attempts as any),
    );
    return { controller, request };
  }
  it('requires a completed assessment before reaching AI-Service', async () => {
    const { controller, request } = setup(false);
    await expect(controller.get(5)).rejects.toMatchObject({
      status: 403,
      response: { code: 'ASSESSMENT_REQUIRED' },
    });
    expect(request).not.toHaveBeenCalled();
  });
  it('maps each route to the AI-Service path for the signed-in student', async () => {
    const { controller, request } = setup();
    await controller.get(5);
    await controller.messages(5, '30', '2026-12-16T08:00:00Z');
    await controller.addSlot(5, 'so_thich', { revision: 1, text: 'vẽ' });
    await controller.deleteSlot(5, 'so_thich', 3, '2');
    await controller.removeCareer(5, 'Kế toán', '4');
    await controller.updateCareer(5, 'Kế toán', 'reason', { revision: 4 });
    await controller.saveForm(5, 'plan', { revision: 5 });
    await controller.appointment(5, 2, { revision: 6, done: true });
    expect(request.mock.calls).toEqual([
      [5, {}],
      [
        5,
        {
          path: '/messages',
          query: {
            limit: '30',
            before: '2026-12-16T08:00:00Z',
            session_no: undefined,
          },
        },
      ],
      [
        5,
        {
          method: 'POST',
          path: '/slots/so_thich',
          body: { revision: 1, text: 'vẽ' },
        },
      ],
      [
        5,
        { method: 'DELETE', path: '/slots/so_thich/3', query: { revision: 2 } },
      ],
      [
        5,
        {
          method: 'DELETE',
          path: '/basket/K%E1%BA%BF%20to%C3%A1n',
          query: { revision: 4 },
        },
      ],
      [
        5,
        {
          method: 'PUT',
          path: '/basket/K%E1%BA%BF%20to%C3%A1n/reason',
          body: { revision: 4 },
        },
      ],
      [5, { method: 'PUT', path: '/forms/plan', body: { revision: 5 } }],
      [
        5,
        {
          method: 'PATCH',
          path: '/appointments/2',
          body: { revision: 6, done: true },
        },
      ],
    ]);
  });
  it.each([
    ['unknown form', (c: JourneyController) => c.saveForm(5, 'secrets', {})],
    [
      'unknown basket field',
      (c: JourneyController) => c.updateCareer(5, 'A', 'other', {}),
    ],
    ['a non-object body', (c: JourneyController) => c.decide(5, [1, 2])],
    [
      'a delete without revision',
      (c: JourneyController) => c.deleteSlot(5, 'so_thich', 1, undefined),
    ],
    ['a bad limit', (c: JourneyController) => c.messages(5, 'all')],
    [
      'a bad before time',
      (c: JourneyController) => c.messages(5, '10', 'yesterday'),
    ],
  ])('rejects %s with 400 before calling AI', async (_name, call) => {
    const { controller, request } = setup();
    expect(() => call(controller)).toThrow(
      expect.objectContaining({ status: 400 }),
    );
    expect(request).not.toHaveBeenCalled();
  });
  it('encodes path segments so a name cannot escape its route', async () => {
    const { controller, request } = setup();
    await controller.addSlot(5, '../../user-6', { revision: 1 });
    expect((request.mock.calls[0] as any)[1].path).toBe(
      '/slots/..%2F..%2Fuser-6',
    );
  });
});
