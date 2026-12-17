import { ServiceStatusController } from './service-status.controller';

describe('service status', () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
  });
  const controller = (values: Record<string, string>) =>
    new ServiceStatusController({ get: (name: string) => values[name] } as any);

  it('reports each service from its own health check', async () => {
    const fetchMock = jest.fn(async (url: string) =>
      url.startsWith('http://ai')
        ? new Response('{}', { status: 200 })
        : new Response('{}', { status: 503 }),
    );
    global.fetch = fetchMock as any;
    const result = await controller({
      AI_HTTP_URL: 'http://ai:8000/',
      ETL_HTTP_URL: 'http://etl:8001',
    }).services();
    expect(result.map(({ key, status }) => [key, status])).toEqual([
      ['backend', 'up'],
      ['chatbot', 'up'],
      ['knowledge', 'down'],
    ]);
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      'http://ai:8000/health',
      'http://etl:8001/health',
    ]);
  });

  it('keeps answering when a service is offline or not configured', async () => {
    global.fetch = jest.fn(async () => {
      throw new TypeError('connect ECONNREFUSED 10.0.0.5');
    }) as any;
    const result = await controller({ AI_HTTP_URL: 'http://ai' }).services();
    expect(result.slice(1).map(({ detail }) => detail)).toEqual([
      'Dịch vụ không phản hồi.',
      'Chưa cấu hình địa chỉ dịch vụ ở Backend.',
    ]);
  });
});
