import { UsersService } from '../src/modules/users/users.service';
import { ChatService } from '../src/modules/chat/chat.service';
import { ChatRepository } from '../src/modules/chat/chat.repository';
import { ChatContextBuilder } from '../src/modules/chat/chat-context.builder';
describe('profile and AI context', () => {
  it('profile commit invalidates legacy context without reintroducing profile cache', async () => {
    const deleted: string[] = [];
    const s = new (UsersService as any)(
      {
        update: async () => ({
          fullname: 'New',
          email: 'a@example.test',
          yob: new Date('2009-01-01'),
        }),
      },
      { del: async (key: string) => deleted.push(key) },
    );
    await s.update(1, { fullname: 'New', phone: '0901234567' });
    expect(deleted).toContain('user-context-1');
  });
  it("a chat turn reads the student's result and sends no profile or history", async () => {
    let sent: any;
    const getResultRanking = jest.fn(async () => ({
      attemptId: 9,
      ranked: [],
      scores: {},
      top3: [],
      top_code: 'RIA',
    }));
    const database: any = {
      chatSession: { findUnique: async () => ({ id: 10, userId: 1 }) },
    };
    const ai = {
      streamAsk: (payload: any) => {
        sent = payload;
        return Promise.resolve('completed');
      },
    };
    const s = new ChatService(
      new ChatRepository(database),
      ai as any,
      new ChatContextBuilder(
        { latestCompleted: async () => ({ id: 9 }) } as any,
        { getResultRanking } as any,
      ),
      {} as any,
    );
    await s.handleUserMessageStream({
      sessionId: 10,
      userId: 1,
      turnId: 'a',
      content: 'first',
      onToken: () => {},
      onEnd: () => {},
    });
    expect(getResultRanking).toHaveBeenCalledWith(9, 1);
    expect(sent.userId).toBe(1);
    expect(sent.profile_json).toEqual({});
    expect(sent).not.toHaveProperty('history');
    expect(sent.test_json).toEqual({
      ranked: [],
      scores: {},
      top3: [],
      top_code: 'RIA',
      max_score: 100,
    });
  });
});
