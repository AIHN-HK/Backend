import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { AnswerService } from './answer.service';
import { AnswerRepository } from './answer.repository';
import { SubmitAnswerDto } from './dto/create_answer.dto';
import { ScoreCalculatorService } from '../assessment/domain/score-calculator.service';

describe('five-point submission contract', () => {
  const priorities = ['R', 'I', 'A', 'S', 'E', 'C'].map((type, index) => ({
    type,
    priority: index + 1,
  }));
  function setup(owner = true) {
    const write = jest.fn(async (data: any) => data);
    const service = new AnswerService(
      { submitAnswerTransaction: write } as any,
      {
        findByIdAndUser: async () =>
          owner
            ? {
                totalQuestions: 3,
                finishAt: null,
                questionSet: [
                  { id: 1, type: 'R', content: 'R1', dimension: 'PERSONA' },
                  { id: 2, type: 'R', content: 'R2', dimension: 'ABILITY' },
                  { id: 3, type: 'I', content: 'I1', dimension: 'INTEREST' },
                ],
              }
            : null,
      } as any,
      new ScoreCalculatorService(),
      { getPriorities: async () => priorities } as any,
      { withAttemptLock: async (_id, callback) => callback() } as any,
    );
    return { service, write };
  }
  it('scores 0–4 answers as percentages and snapshots the raw values', async () => {
    const { service, write } = setup();
    const result = await service.submitAnswers(
      {
        attemptId: 1,
        answers: [
          { questionId: 1, value: 4 },
          { questionId: 2, value: null },
          { questionId: 3, value: 1 },
        ],
      },
      9,
    );
    expect(result.score).toEqual({ R: 100, I: 25, A: 0, S: 0, E: 0, C: 0 });
    expect(result.maxScore).toBe(100);
    expect(result.topCode).toBe('RIA');
    const saved = write.mock.calls[0][0];
    expect(saved.answers.map((a) => a.answerValue)).toEqual([4, null, 1]);
    expect(saved.snapshot.scale).toBe('likert5');
    expect(saved.snapshot.answered).toMatchObject({ R: 1, I: 1 });
    expect(saved.userId).toBe(9);
  });
  it('rejects a submission where every answer is "Không rõ"', async () => {
    const { service, write } = setup();
    await expect(
      service.submitAnswers(
        {
          attemptId: 1,
          answers: [1, 2, 3].map((questionId) => ({ questionId, value: null })),
        },
        9,
      ),
    ).rejects.toMatchObject({ status: 400 });
    expect(write).not.toHaveBeenCalled();
  });
  it('denies ownership before any write', async () => {
    const { service, write } = setup(false);
    await expect(
      service.submitAnswers(
        { attemptId: 1, answers: [{ questionId: 1, value: 3 }] },
        8,
      ),
    ).rejects.toMatchObject({ status: 403 });
    expect(write).not.toHaveBeenCalled();
  });
  it.each([5, -1, 2.5, '3', true, undefined])(
    'rejects value %p in the request body',
    async (value) => {
      const dto = plainToInstance(SubmitAnswerDto, {
        attemptId: 1,
        answers: [{ questionId: 1, value }],
      });
      expect((await validate(dto)).length).toBeGreaterThan(0);
    },
  );
  it.each([0, 4, null])('accepts value %p unchanged', async (value) => {
    const dto = plainToInstance(SubmitAnswerDto, {
      attemptId: 1,
      answers: [{ questionId: 1, value }],
    });
    expect(await validate(dto)).toEqual([]);
    expect(dto.answers[0].value).toBe(value);
  });
});

describe('atomic submission persistence', () => {
  function database(failSnapshot = false, otherCompleted = 0) {
    let state = {
      completed: false,
      answers: [],
      results: [],
      snapshots: [],
    } as any;
    let tail = Promise.resolve();
    const prisma = {
      $transaction: (callback) => {
        const run = tail.then(async () => {
          const next = structuredClone(state);
          const tx = {
            attempt: {
              count: async () => otherCompleted,
              updateMany: async () => {
                if (next.completed) return { count: 0 };
                next.completed = true;
                return { count: 1 };
              },
            },
            answer: {
              createMany: async ({ data }) => next.answers.push(...data),
            },
            result: { create: async ({ data }) => next.results.push(data) },
            snapShot: {
              create: async ({ data }) => {
                if (failSnapshot) throw new Error('Snapshot failed');
                next.snapshots.push(data);
              },
            },
          };
          await callback(tx);
          state = next;
        });
        tail = run.then(
          () => {},
          () => {},
        );
        return run;
      },
    };
    return {
      repository: new AnswerRepository(prisma as any),
      state: () => state,
    };
  }
  const input: any = {
    attemptId: 1,
    userId: 9,
    completedAt: new Date(),
    answers: [{ questionId: 1, answerValue: 1 }],
    resultData: { scoreR: 25 },
    snapshot: { result: {}, questions: [] },
  };
  it('allows only one completion when submissions overlap', async () => {
    const fixture = database();
    const outcomes = await Promise.allSettled([
      fixture.repository.submitAnswerTransaction(input),
      fixture.repository.submitAnswerTransaction(input),
    ]);
    expect(
      outcomes.filter((outcome) => outcome.status === 'fulfilled'),
    ).toHaveLength(1);
    expect(fixture.state().answers).toEqual([
      { attemptId: 1, questionId: 1, answerValue: 1 },
    ]);
    expect(fixture.state().results).toEqual([{ attemptId: 1, scoreR: 25 }]);
    expect(fixture.state().snapshots).toEqual([
      { attemptId: 1, snapshot: input.snapshot },
    ]);
  });
  it('refuses a second completed assessment for the same student', async () => {
    const fixture = database(false, 1);
    await expect(
      fixture.repository.submitAnswerTransaction(input),
    ).rejects.toMatchObject({
      response: { code: 'ASSESSMENT_ALREADY_COMPLETED' },
    });
    expect(fixture.state().completed).toBe(false);
  });
  it('reports serialization failures as retryable conflicts, not completed attempts', async () => {
    const repository = new AnswerRepository({
      $transaction: jest.fn().mockRejectedValue({ code: 'P2034' }),
    } as any);
    await expect(
      repository.submitAnswerTransaction(input),
    ).rejects.toMatchObject({
      status: 409,
      response: { code: 'ATTEMPT_WRITE_CONFLICT' },
    });
  });
  it('rolls back answers, result and completion if snapshot fails', async () => {
    const fixture = database(true);
    await expect(
      fixture.repository.submitAnswerTransaction(input),
    ).rejects.toThrow('Snapshot failed');
    expect(fixture.state()).toEqual({
      completed: false,
      answers: [],
      results: [],
      snapshots: [],
    });
  });
});
