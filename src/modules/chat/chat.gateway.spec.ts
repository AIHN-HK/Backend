import { ConflictException, ServiceUnavailableException } from '@nestjs/common';
import { ChatGateway } from './chat.gateway';

describe('chat turn coordination at the gateway', () => {
  it('reports cancellation coordination failure without clearing an unknown lease', async () => {
    const fixture = setup();
    fixture.turns.cancel.mockRejectedValue(new Error('Redis offline'));
    await fixture.gateway.handleStop({ sessionId: 9 }, fixture.socket);
    expect(fixture.turns.release).not.toHaveBeenCalled();
    expect(fixture.socket.emit).toHaveBeenCalledWith(
      'error',
      expect.objectContaining({ code: 'CHAT_QUEUE_UNAVAILABLE' }),
    );
  });
  it('releases an abandoned lease only after an explicit stop', async () => {
    const fixture = setup();
    fixture.queue.getJob.mockResolvedValue({ getState: async () => 'failed' });
    await fixture.gateway.handleStop({ sessionId: 9 }, fixture.socket);
    expect(fixture.turns.release).toHaveBeenCalledWith(9, 'a');
  });
  function setup() {
    const emit = jest.fn();
    const turns: any = {
      reserve: jest.fn(async () => 'a'),
      takeDailyQuota: jest.fn(async () => true),
      cancel: jest.fn(async () => 'a'),
      release: jest.fn(async () => {}),
    };
    const queue: any = {
      add: jest.fn(async () => {}),
      getJob: jest.fn(async () => null),
    };
    const chat: any = {
      assertSessionOwner: async () => ({}),
      stopGeneration: jest.fn(async () => {}),
      closeSession: jest.fn(async () => {}),
      openStudentSession: jest.fn(async (userId: number) => ({
        id: 9,
        userId,
        title: 'Trò chuyện với AIHN',
      })),
    };
    const attempts: any = {
      latestCompleted: jest.fn(async () => ({ id: 5, finishAt: new Date() })),
    };
    const access = { assertActive: jest.fn(async () => {}) };
    const gateway = new ChatGateway(
      chat,
      { findUser: async () => ({ id: 1 }) } as any,
      { verify: () => ({ userId: 1 }) } as any,
      queue,
      turns,
      attempts,
      access as any,
    );
    gateway.server = { to: () => ({ emit }) } as any;
    const socket: any = {
      handshake: { auth: { token: 'fixture' } },
      data: { user: { userId: 1 }, sessionId: 9 },
      emit: jest.fn(),
      join: jest.fn(),
      leave: jest.fn(),
    };
    return { gateway, turns, queue, chat, attempts, socket, emit, access };
  }
  function connecting() {
    return {
      id: 'socket-1',
      handshake: { auth: { token: 'fixture' } },
      data: {} as any,
      emit: jest.fn(),
      join: jest.fn(),
      disconnect: jest.fn(),
    } as any;
  }
  it('disconnects a revoked access token before opening a chat session', async () => {
    const fixture = setup();
    fixture.access.assertActive.mockRejectedValueOnce(new Error('revoked'));
    const socket = connecting();
    await fixture.gateway.handleConnection(socket);
    expect(socket.emit).toHaveBeenCalledWith(
      'error',
      expect.objectContaining({ code: 'CHAT_AUTH_REQUIRED' }),
    );
    expect(socket.disconnect).toHaveBeenCalled();
    expect(fixture.chat.openStudentSession).not.toHaveBeenCalled();
  });
  it('emits CHAT_UNAVAILABLE on Redis 503 or DB error without misclassifying as auth failure', async () => {
    const redisFixture = setup();
    redisFixture.access.assertActive.mockRejectedValueOnce(
      new ServiceUnavailableException('Session verification unavailable'),
    );
    const s1 = connecting();
    await redisFixture.gateway.handleConnection(s1);
    expect(s1.emit).toHaveBeenCalledWith(
      'error',
      expect.objectContaining({ code: 'CHAT_UNAVAILABLE' }),
    );
    expect(s1.disconnect).toHaveBeenCalled();

    const dbFixture = setup();
    dbFixture.chat.openStudentSession.mockRejectedValueOnce({
      name: 'PrismaClientUnknownRequestError',
      code: '42P10',
    });
    const s2 = connecting();
    await dbFixture.gateway.handleConnection(s2);
    expect(s2.emit).toHaveBeenCalledWith(
      'error',
      expect.objectContaining({ code: 'CHAT_UNAVAILABLE' }),
    );
    expect(s2.disconnect).toHaveBeenCalled();
  });
  it('checks the disconnected socket id when closing a session', async () => {
    const fixture = setup();
    await fixture.gateway.handleDisconnect({
      id: 'old-socket',
      data: { sessionId: 9 },
    } as any);
    expect(fixture.chat.closeSession).toHaveBeenCalledWith(9, 'old-socket');
  });
  it("reopens the student's single chat on every connection", async () => {
    const fixture = setup();
    const client = connecting();
    await fixture.gateway.handleConnection(client);
    expect(fixture.chat.openStudentSession).toHaveBeenCalledWith(1, 'socket-1');
    expect(client.data.sessionId).toBe(9);
    expect(client.emit).toHaveBeenCalledWith(
      'connected',
      expect.objectContaining({ sessionId: 9, attemptId: 5 }),
    );
    expect(client.disconnect).not.toHaveBeenCalled();
  });
  it('refuses to open a chat before the assessment is complete', async () => {
    const fixture = setup();
    fixture.attempts.latestCompleted.mockResolvedValue(null);
    const client = connecting();
    await fixture.gateway.handleConnection(client);
    expect(fixture.chat.openStudentSession).not.toHaveBeenCalled();
    expect(client.emit).toHaveBeenCalledWith(
      'error',
      expect.objectContaining({ code: 'ASSESSMENT_REQUIRED' }),
    );
    expect(client.disconnect).toHaveBeenCalled();
  });
  it('rejects a busy session without queueing another turn', async () => {
    const fixture = setup();
    fixture.turns.reserve.mockRejectedValue(new ConflictException());
    await fixture.gateway.handleAsk(
      { sessionId: 9, content: 'message' },
      fixture.socket,
    );
    expect(fixture.queue.add).not.toHaveBeenCalled();
    expect(fixture.socket.emit).toHaveBeenCalledWith(
      'error',
      expect.objectContaining({ code: 'CHAT_BUSY' }),
    );
  });
  it('acknowledges only the tab whose concurrent ask won the lease', async () => {
    const fixture = setup();
    const loser = {
      ...fixture.socket,
      data: { ...fixture.socket.data },
      emit: jest.fn(),
    };
    fixture.turns.reserve
      .mockResolvedValueOnce('a')
      .mockRejectedValueOnce(new ConflictException());
    await Promise.all([
      fixture.gateway.handleAsk(
        { sessionId: 9, content: 'winner' },
        fixture.socket,
      ),
      fixture.gateway.handleAsk({ sessionId: 9, content: 'loser' }, loser),
    ]);
    expect(fixture.queue.add).toHaveBeenCalledTimes(1);
    expect(fixture.socket.emit).toHaveBeenCalledWith(
      'queue_joined',
      expect.objectContaining({ sessionId: 9, turnId: 'a' }),
    );
    expect(loser.emit).not.toHaveBeenCalledWith(
      'queue_joined',
      expect.anything(),
    );
    expect(loser.emit).toHaveBeenCalledWith(
      'error',
      expect.objectContaining({ code: 'CHAT_BUSY' }),
    );
    expect(fixture.emit).not.toHaveBeenCalledWith(
      'queue_joined',
      expect.anything(),
    );
    fixture.gateway.handleChatEnd({
      sessionId: 9,
      turnId: 'a',
      status: 'completed',
    });
    expect(fixture.emit).toHaveBeenCalledWith('answer_end', {
      sessionId: 9,
      turnId: 'a',
      status: 'completed',
    });
  });
  it.each([
    null,
    [],
    {},
    { sessionId: '9' },
    { sessionId: -1 },
    { sessionId: 9, content: false },
    { sessionId: 9, content: ' ' },
  ])('rejects malformed payload %p without side effects', async (payload) => {
    const fixture = setup();
    await fixture.gateway.handleAsk(payload, fixture.socket);
    expect(fixture.turns.reserve).not.toHaveBeenCalled();
    expect(fixture.queue.add).not.toHaveBeenCalled();
    expect(fixture.socket.emit).toHaveBeenCalled();
  });
  it.each([null, [], {}])(
    'rejects malformed stop/auth payload %p',
    async (payload) => {
      const fixture = setup();
      await fixture.gateway.handleStop(payload, fixture.socket);
      await fixture.gateway.handleRefreshAuth(payload, fixture.socket);
      expect(fixture.turns.cancel).not.toHaveBeenCalled();
      expect(fixture.chat.stopGeneration).not.toHaveBeenCalled();
      expect(fixture.socket.emit).toHaveBeenCalled();
    },
  );
  it('queues only server-owned identity and message fields', async () => {
    const fixture = setup();
    await fixture.gateway.handleAsk(
      {
        sessionId: 9,
        content: ' message ',
        userId: 999,
        profile_json: { injected: true },
      },
      fixture.socket,
    );
    expect(fixture.queue.add.mock.calls[0][1]).toEqual({
      sessionId: 9,
      content: ' message ',
      userId: 1,
      turnId: 'a',
    });
    expect(fixture.turns.takeDailyQuota).toHaveBeenCalledWith(1);
  });
  it('releases the session lease and rejects turns over the account quota', async () => {
    const fixture = setup();
    fixture.turns.takeDailyQuota.mockResolvedValue(false);
    await fixture.gateway.handleAsk(
      { sessionId: 9, content: 'message' },
      fixture.socket,
    );
    expect(fixture.queue.add).not.toHaveBeenCalled();
    expect(fixture.turns.release).toHaveBeenCalledWith(9, 'a');
    expect(fixture.socket.emit).toHaveBeenCalledWith(
      'error',
      expect.objectContaining({ code: 'CHAT_QUOTA_EXCEEDED' }),
    );
  });
  it('releases reservation after enqueue failure and never reports queue success', async () => {
    const fixture = setup();
    fixture.queue.add.mockRejectedValue(new Error('Queue failed'));
    await fixture.gateway.handleAsk(
      { sessionId: 9, content: 'message' },
      fixture.socket,
    );
    expect(fixture.turns.release).toHaveBeenCalledWith(9, 'a');
    expect(fixture.emit).not.toHaveBeenCalled();
  });
  it('ignores old turn completion instead of hiding new turn tokens', () => {
    const fixture = setup();
    (fixture.gateway as any).generatingMap.set(9, 'b');
    fixture.gateway.handleChatEnd({
      sessionId: 9,
      turnId: 'a',
      status: 'completed',
    });
    fixture.gateway.handleChatTool({
      sessionId: 9,
      turnId: 'a',
      tool: 'search_web',
    });
    expect(fixture.emit).not.toHaveBeenCalledWith(
      'answer_tool',
      expect.anything(),
    );
    const tool = { sessionId: 9, turnId: 'b', tool: 'search_web' };
    fixture.gateway.handleChatTool(tool);
    expect(fixture.emit).toHaveBeenCalledWith('answer_tool', tool);
    fixture.gateway.handleChatToken({
      sessionId: 9,
      turnId: 'b',
      token: 'current',
    });
    expect(fixture.emit).toHaveBeenCalledWith('answer_token', {
      sessionId: 9,
      turnId: 'b',
      content: 'current',
    });
  });
  it('keeps an active lease if a waiting job is claimed during cancellation', async () => {
    const fixture = setup();
    fixture.queue.getJob.mockResolvedValue({
      getState: async () => 'waiting',
      remove: async () => {
        throw new Error('Job already active');
      },
    });
    await fixture.gateway.handleStop({ sessionId: 9 }, fixture.socket);
    expect(fixture.turns.release).not.toHaveBeenCalled();
    expect(fixture.chat.stopGeneration).toHaveBeenCalledWith(9, 'a');
  });
  it.each(['', ' ', 'x'.repeat(5001)])(
    'rejects empty or oversized messages before reserving',
    async (content) => {
      const fixture = setup();
      await fixture.gateway.handleAsk(
        { sessionId: 9, content },
        fixture.socket,
      );
      expect(fixture.turns.reserve).not.toHaveBeenCalled();
    },
  );
});
