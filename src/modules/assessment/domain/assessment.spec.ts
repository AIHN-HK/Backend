import { ScoreCalculatorService } from './score-calculator.service';
import { rankScores, ScoreItem } from './rank-scores';
import { analyzeRiasec } from './analyze-riasec';
import { RiasecCode, RiasecScore } from './riasec.types';

const uniform = (value: number): RiasecScore => ({
  R: value,
  I: value,
  A: value,
  S: value,
  E: value,
  C: value,
});

describe('five-point scoring', () => {
  const calc = new ScoreCalculatorService();
  it('scores each group as a percentage of its answered maximum', () => {
    const { score, answered } = calc.calculateScores([
      { type: 'R', value: 4 },
      { type: 'R', value: 2 },
      { type: 'I', value: 0 },
      { type: 'I', value: 1 },
      { type: 'C', value: 3 },
    ]);
    expect(score).toEqual({ R: 75, I: 13, A: 0, S: 0, E: 0, C: 75 });
    expect(answered).toEqual({ R: 2, I: 2, A: 0, S: 0, E: 0, C: 1 });
  });
  it('leaves "Không rõ" out of both the sum and the maximum', () => {
    const { score, answered } = calc.calculateScores([
      { type: 'A', value: 4 },
      { type: 'A', value: null },
      { type: 'A', value: null },
    ]);
    expect(score.A).toBe(100);
    expect(answered.A).toBe(1);
  });
  it('scores a group answered only with "Không rõ" as 0', () => {
    const { score, answered } = calc.calculateScores([
      { type: 'S', value: null },
      { type: 'S', value: null },
      { type: 'E', value: 2 },
    ]);
    expect(score.S).toBe(0);
    expect(answered.S).toBe(0);
    expect(score.E).toBe(50);
  });
  it('reaches the full scale when every answer is "Rất thích"', () => {
    const answers = (['R', 'I', 'A', 'S', 'E', 'C'] as RiasecCode[]).flatMap(
      (type) => Array.from({ length: 6 }, () => ({ type, value: 4 as const })),
    );
    expect(calc.calculateScores(answers).score).toEqual(uniform(100));
  });
});

describe('ranking', () => {
  it('keeps stable ties and competition ranks without mutating input', () => {
    const input: ScoreItem[] = [
      { type: 'I', score: 75 },
      { type: 'R', score: 75 },
      { type: 'A', score: 25 },
    ];
    expect(rankScores(input)).toEqual([
      { type: 'I', score: 75, rank: 1 },
      { type: 'R', score: 75, rank: 1 },
      { type: 'A', score: 25, rank: 3 },
    ]);
    expect(input.every((item) => item.rank === undefined)).toBe(true);
  });
  it('uses the saved priority order to break ties', () => {
    const ranked = rankScores(
      [
        { type: 'R', score: 80 },
        { type: 'I', score: 60 },
        { type: 'S', score: 60 },
      ],
      'RSI',
    );
    expect(ranked.map(({ type, rank }) => [type, rank])).toEqual([
      ['R', 1],
      ['S', 2],
      ['I', 2],
    ]);
  });
});

describe('Holland special cases on the 0–100 scale', () => {
  it.each([67, 80, 100])('classifies %i in every group as ALL_HIGH', (v) => {
    expect(analyzeRiasec('RIA', uniform(v))).toEqual({
      type: 'ALL_HIGH',
      condition: 'ALL_HIGH',
    });
  });
  it.each([0, 20, 33])('classifies %i in every group as ALL_LOW', (v) => {
    expect(analyzeRiasec('RIA', uniform(v))).toEqual({
      type: 'ALL_LOW',
      condition: 'ALL_LOW',
    });
  });
  it.each([34, 50, 66])('treats uniform %i as a normal result', (v) => {
    expect(analyzeRiasec('RIA', uniform(v)).type).toBe('NORMAL');
  });
  it.each<[RiasecCode, RiasecCode, string]>([
    ['R', 'S', 'R_S'],
    ['I', 'E', 'I_E'],
    ['A', 'C', 'A_C'],
  ])('uses opposite pair %s/%s', (first, second, condition) => {
    const scores = uniform(0);
    scores[first] = 90;
    scores[second] = 85;
    expect(analyzeRiasec(first + second + 'A', scores)).toEqual({
      type: 'OPPOSITE',
      condition,
    });
  });
  it('preserves normal top-code order', () => {
    expect(
      analyzeRiasec('RIA', { R: 90, I: 60, A: 40, S: 10, E: 0, C: 0 }),
    ).toEqual({ type: 'NORMAL', codes: ['R', 'I', 'A'] });
  });
});
