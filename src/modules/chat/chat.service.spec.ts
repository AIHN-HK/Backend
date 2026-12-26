import { ChatService } from './chat.service';

describe('chat turn relay (AI-Service stores the conversation)', () => {
  const context = {
    profile_json: {},
    test_json: { top3: ['S', 'A', 'E'], max_score: 100 },
  };
  function setup(outcome: 'completed' | 'cancelled' | 'failed' = 'completed') {
    const repository = {
      findSession: jest.fn(async (id: number) =>
        id === 9 ? { id: 9, userId: 1 } : null,
      ),
    };
    const ai = {
      streamAsk: jest.fn(async (input: any) => {
        input.onToken('Xin chào');
        if (outcome === 'failed') throw new Error('AI failed');
        return outcome;
      }),
    };
    const builder = { build: jest.fn(async () => context) };
    const journey = { forStudent: jest.fn() };
    const service = new ChatService(
      repository as any,
      ai as any,
      builder as any,
      journey as any,
    );
    const onToken = jest.fn();
    const onEnd = jest.fn();
    const run = (userId = 1) =>
      service.handleUserMessageStream({
        sessionId: 9,
        content: 'Em thích vẽ',
        userId,
        turnId: 'a',
        onToken,
        onEnd,
      });
    return { service, ai, builder, journey, run, onToken, onEnd };
  }

  it('sends the student id and Holland result, relays tokens, writes nothing', async () => {
    const fixture = setup();
    await expect(fixture.run()).resolves.toBe('completed');
    const sent = fixture.ai.streamAsk.mock.calls[0][0];
    expect(sent).toMatchObject({
      sessionId: 9,
      userId: 1,
      turnId: 'a',
      message: 'Em thích vẽ',
      ...context,
    });
    expect(sent).not.toHaveProperty('history');
    expect(fixture.builder.build).toHaveBeenCalledWith(1);
    expect(fixture.onToken).toHaveBeenCalledWith('Xin chào');
    expect(fixture.onEnd).toHaveBeenCalledTimes(1);
  });
  it.each(['cancelled', 'failed'] as const)(
    'does not report completion when AI is %s',
    async (outcome) => {
      const fixture = setup(outcome);
      if (outcome === 'failed')
        await expect(fixture.run()).rejects.toThrow('AI failed');
      else await expect(fixture.run()).resolves.toBe('cancelled');
      expect(fixture.onEnd).not.toHaveBeenCalled();
    },
  );
  it('checks the queued owner before contacting AI', async () => {
    const fixture = setup();
    await expect(fixture.run(8)).rejects.toMatchObject({ status: 403 });
    expect(fixture.builder.build).not.toHaveBeenCalled();
    expect(fixture.ai.streamAsk).not.toHaveBeenCalled();
  });

  it('maps AI-Service history to the shape the current Frontend reads', async () => {
    const fixture = setup();
    fixture.journey.forStudent.mockResolvedValue([
      { role: 'student', content: 'alo', created_at: '2026-12-16T08:00:00' },
      {
        role: 'agent',
        content: 'Chào bạn',
        created_at: '2026-12-16T08:00:05+07:00',
      },
      {
        role: 'system',
        content: 'ignored',
        created_at: '2026-12-16T08:00:06Z',
      },
    ]);
    await expect(fixture.service.getLegacyMessages(9, 1)).resolves.toEqual([
      {
        id: 1,
        sessionId: 9,
        role: 'user',
        content: 'alo',
        createdAt: '2026-12-16T08:00:00.000Z',
      },
      {
        id: 2,
        sessionId: 9,
        role: 'assistant',
        content: 'Chào bạn',
        createdAt: '2026-12-16T01:00:05.000Z',
      },
    ]);
    expect(fixture.journey.forStudent).toHaveBeenCalledWith(1, {
      path: '/messages',
      query: { limit: 200 },
    });
  });
  it('rejects malformed legacy history rather than returning an empty list', async () => {
    const fixture = setup();
    fixture.journey.forStudent.mockResolvedValue({ invalid: true } as any);
    await expect(fixture.service.getLegacyMessages(9, 1)).rejects.toMatchObject(
      { status: 503 },
    );
  });
  it("refuses another student's chat before calling AI-Service", async () => {
    const fixture = setup();
    await expect(fixture.service.getLegacyMessages(9, 2)).rejects.toMatchObject(
      { status: 403 },
    );
    expect(fixture.journey.forStudent).not.toHaveBeenCalled();
  });
});
