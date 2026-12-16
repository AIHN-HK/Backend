import { ChatContextBuilder } from './chat-context.builder';

describe("AI context: the student's Holland result only", () => {
  const ranking = {
    attemptId: 5,
    ranked: [{ type: 'S', score: 80, rank: 1 }],
    scores: { R: 10, I: 20, A: 70, S: 80, E: 60, C: 30 },
    top3: ['S', 'A', 'E'],
    top_code: 'SAE',
  };
  function setup(attempt: { id: number } | null = { id: 5 }) {
    const results = { getResultRanking: jest.fn(async () => ranking) };
    const attempts = { latestCompleted: jest.fn(async () => attempt) };
    return {
      builder: new ChatContextBuilder(attempts as any, results as any),
      results,
      attempts,
    };
  }
  it('sends the completed assessment on the 0–100 scale and an empty profile', async () => {
    const { builder, results } = setup();
    await expect(builder.build(9)).resolves.toEqual({
      profile_json: {},
      test_json: {
        ranked: ranking.ranked,
        scores: ranking.scores,
        top3: ranking.top3,
        top_code: 'SAE',
        max_score: 100,
      },
    });
    expect(results.getResultRanking).toHaveBeenCalledWith(5, 9);
  });
  it('refuses a turn before the assessment is complete', async () => {
    const { builder, results } = setup(null);
    await expect(builder.build(9)).rejects.toMatchObject({ status: 403 });
    expect(results.getResultRanking).not.toHaveBeenCalled();
  });
});
