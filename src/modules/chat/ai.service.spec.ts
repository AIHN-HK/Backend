import { EventEmitter } from 'events';
import { ConfigService } from '@nestjs/config';
import { AiService, AiStreamInput } from './ai.service';

class FakeSocket extends EventEmitter {
  readyState = 1;
  close = jest.fn(() => {
    this.readyState = 3;
    this.emit('close');
  });
  terminate = this.close;
  send = jest.fn((_body, callback) => callback?.());
}

describe('AI stream lifecycle', () => {
  function setup(values: Record<string, unknown> = {}) {
    const sockets: FakeSocket[] = [];
    const factory = jest.fn(() => {
      const socket = new FakeSocket();
      sockets.push(socket);
      return socket as any;
    });
    const service = new AiService(
      new ConfigService({ AI_WS_URL: 'ws://127.0.0.1:9000', ...values }),
      factory,
    );
    const input: AiStreamInput = {
      sessionId: 1,
      userId: 7,
      turnId: 'a',
      message: 'fixture',
      profile_json: {},
      test_json: { top3: ['S', 'A', 'E'], max_score: 100 },
      onToken: jest.fn(),
    };
    return { service, sockets, factory, input };
  }

  it('ends successfully once and ignores frames after completion', async () => {
    const { service, sockets, input } = setup();
    const pending = service.streamAsk(input);
    const socket = sockets[0];
    socket.emit('open');
    const wire = JSON.parse(socket.send.mock.calls[0][0]);
    expect(wire).toEqual({
      sessionId: input.sessionId,
      user_id: '7',
      message: input.message,
      profile_json: input.profile_json,
      test_json: input.test_json,
    });
    expect(wire).not.toHaveProperty('turnId');
    expect(wire).not.toHaveProperty('history');
    socket.emit('message', Buffer.from('{"type":"token","content":"Hello"}'));
    socket.emit('message', Buffer.from('{"type":"end"}'));
    socket.emit('message', Buffer.from('{"type":"token","content":"late"}'));
    await expect(pending).resolves.toBe('completed');
    expect(input.onToken).toHaveBeenCalledTimes(1);
    expect(socket.close).toHaveBeenCalledTimes(1);
  });

  it('sends internal credentials and treats cancellation as safe', async () => {
    const { service, sockets, input, factory } = setup({
      INTERNAL_API_KEY: 'ai-key',
    });
    const onTool = jest.fn();
    const pending = service.streamAsk({ ...input, onTool });
    expect(factory).toHaveBeenCalledWith(
      'ws://127.0.0.1:9000/ws/chat/1',
      expect.objectContaining({ headers: { 'x-internal-key': 'ai-key' } }),
    );
    sockets[0].emit('open');
    sockets[0].emit('message', Buffer.from('{"type":"queued"}'));
    sockets[0].emit(
      'message',
      Buffer.from('{"type":"tool_start","input":"secret"}'),
    );
    sockets[0].emit('message', Buffer.from('{"type":"cancelled"}'));
    await expect(pending).resolves.toBe('cancelled');
    expect(onTool).not.toHaveBeenCalled();
    expect(input.onToken).not.toHaveBeenCalled();
  });

  it('reports tool names and ignores malformed ones', async () => {
    const { service, sockets, input } = setup();
    const onTool = jest.fn();
    const pending = service.streamAsk({ ...input, onTool });
    const socket = sockets[0];
    socket.emit('open');
    for (const tool of ['search_web', 5, '<b>x</b>', ''])
      socket.emit(
        'message',
        Buffer.from(JSON.stringify({ type: 'token', content: '', tool })),
      );
    socket.emit('message', Buffer.from('{"type":"token","content":"Xong"}'));
    socket.emit('message', Buffer.from('{"type":"end"}'));
    await expect(pending).resolves.toBe('completed');
    expect(onTool.mock.calls).toEqual([['search_web']]);
  });

  it.each([
    ['message', '{"type":"end"}', 'AI_PROTOCOL_ERROR'],
    ['close', undefined, 'AI_CONNECTION_CLOSED'],
    ['message', 'not-json', 'AI_PROTOCOL_ERROR'],
    ['message', '{"type":"token","content":false}', 'AI_PROTOCOL_ERROR'],
    ['message', '{"type":"error","content":"private-data"}', 'AI_REMOTE_ERROR'],
    ['error', new Error('private-data'), 'AI_CONNECTION_FAILED'],
  ])(
    'settles %s failure and releases the session',
    async (event, value, code) => {
      const { service, sockets, input } = setup();
      const pending = service.streamAsk(input);
      const rejection = expect(pending).rejects.toMatchObject({ code });
      sockets[0].emit(
        event,
        typeof value === 'string' ? Buffer.from(value) : value,
      );
      await rejection;
      const next = service.streamAsk({ ...input, turnId: 'b' });
      service.stopGeneration(1, 'b');
      await expect(next).resolves.toBe('cancelled');
    },
  );

  it('rejects overlapping turns and ignores cancellation for another turn', async () => {
    const { service, sockets, input } = setup();
    const first = service.streamAsk(input);
    await expect(
      service.streamAsk({ ...input, turnId: 'b' }),
    ).rejects.toMatchObject({ code: 'CHAT_BUSY' });
    service.stopGeneration(1, 'b');
    expect(sockets[0].close).not.toHaveBeenCalled();
    service.stopGeneration(1, 'a');
    await expect(first).resolves.toBe('cancelled');
    const second = service.streamAsk({ ...input, turnId: 'b' });
    sockets[0].emit('close');
    service.stopGeneration(1, 'b');
    await expect(second).resolves.toBe('cancelled');
  });

  it('handles abort and shutdown without successful completion', async () => {
    const { service, input } = setup();
    const controller = new AbortController();
    const first = service.streamAsk({ ...input, signal: controller.signal });
    controller.abort();
    await expect(first).resolves.toBe('cancelled');
    const second = service.streamAsk(input);
    service.onModuleDestroy();
    await expect(second).resolves.toBe('cancelled');
  });

  it.each(['connect', 'idle', 'duration'])(
    'bounds %s waiting',
    async (kind) => {
      jest.useFakeTimers();
      try {
        const { service, sockets, input } = setup({
          AI_CONNECT_TIMEOUT_MS: kind === 'connect' ? 10 : 100,
          AI_IDLE_TIMEOUT_MS: kind === 'idle' ? 10 : 100,
          AI_MAX_DURATION_MS: kind === 'duration' ? 10 : 100,
        });
        const pending = service.streamAsk(input);
        const rejection = expect(pending).rejects.toMatchObject({
          code: 'AI_TIMEOUT',
        });
        if (kind !== 'connect') sockets[0].emit('open');
        await jest.advanceTimersByTimeAsync(11);
        await rejection;
        expect(jest.getTimerCount()).toBe(0);
      } finally {
        jest.useRealTimers();
      }
    },
  );

  it('fails immediately without configuration', async () => {
    const service = new AiService(new ConfigService({}));
    await expect(
      service.streamAsk({
        sessionId: 1,
        userId: 7,
        turnId: 'a',
        message: '',
        profile_json: {},
        test_json: {},
        onToken: () => {},
      }),
    ).rejects.toMatchObject({ code: 'AI_NOT_CONFIGURED' });
  });
});
