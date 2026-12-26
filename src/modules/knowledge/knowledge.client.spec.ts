import { ConfigService } from '@nestjs/config';
import { PassThrough, Readable } from 'node:stream';
import { KnowledgeClient } from './knowledge.client';
import { KnowledgeController } from './knowledge.controller';

describe('KnowledgeClient mocked transport', () => {
  const fetchMock = jest.fn();
  const realFetch = global.fetch;
  const client = new KnowledgeClient(
    new ConfigService({
      ETL_HTTP_URL: 'http://etl.example',
      INTERNAL_API_KEY: 'ai-key',
      ETL_INTERNAL_API_KEY: 'etl-key',
    }),
  );
  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock;
  });
  afterEach(() => {
    global.fetch = realFetch;
  });

  it('streams intact content below the byte cap and uses only the ETL key', async () => {
    fetchMock.mockImplementation(async (_url, init) => {
      expect(init.headers['x-internal-key']).toBe('etl-key');
      expect(
        Buffer.from(await new Response(init.body).arrayBuffer()).toString(),
      ).toBe('é');
      return new Response('{"id":"new"}', { status: 202 });
    });
    await expect(
      client.request({
        path: '/documents',
        method: 'POST',
        stream: {
          source: Readable.from([Buffer.from('é')]),
          contentType: 'multipart/form-data; boundary=x',
          maxBytes: 2,
        },
      }),
    ).resolves.toEqual({ id: 'new' });
  });

  it('rejects oversized chunks without Content-Length and preserves the request socket', async () => {
    fetchMock.mockImplementation(async (_url, init) => {
      await new Response(init.body).arrayBuffer();
      return new Response('{"id":"new"}', { status: 202 });
    });
    const source = new PassThrough();
    source.write(Buffer.from('é'));
    source.write(Buffer.from('x')); // Still open as an HTTP request with unread data.
    await expect(
      client.request({
        path: '/documents',
        method: 'POST',
        stream: {
          source,
          contentType: 'multipart/form-data; boundary=x',
          maxBytes: 2,
        },
      }),
    ).rejects.toMatchObject({
      status: 413,
      response: { code: 'DOCUMENT_TOO_LARGE' },
    });
    expect(source.destroyed).toBe(false);
    source.destroy();
  });

  it('rejects a known oversized upload before reaching ETL', async () => {
    const controller = new KnowledgeController(client);
    await expect(
      controller.upload(
        {
          headers: {
            'content-type': 'multipart/form-data; boundary=x',
            'content-length': String(300 * 1024 * 1024),
          },
        } as any,
        1,
      ),
    ).rejects.toMatchObject({ status: 413 });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
