import { ScoreCalculatorService } from './score-calculator.service';
import { rankScores, ScoreItem } from './rank-scores';
import { analyzeRiasec } from './analyze-riasec';
import { RiasecCode, RiasecScore } from './riasec.types';

describe('assessment domain invariants', () => {
  it('counts only selected inputs passed by submission', () => {
    expect(
      new ScoreCalculatorService().calculateScores([
        { type: 'R' },
        { type: 'R' },
        { type: 'C' },
      ]).score,
    ).toEqual({ R: 2, I: 0, A: 0, S: 0, E: 0, C: 1 });
  });
  it('keeps stable ties and competition ranks without mutating input', () => {
    const input: ScoreItem[] = [
      { type: 'I', score: 3 },
      { type: 'R', score: 3 },
      { type: 'A', score: 1 },
    ];
    expect(rankScores(input)).toEqual([
      { type: 'I', score: 3, rank: 1 },
      { type: 'R', score: 3, rank: 1 },
      { type: 'A', score: 1, rank: 3 },
    ]);
    expect(input.every((item) => item.rank === undefined)).toBe(true);
  });
  it.each([12, 18])('classifies inclusive high boundary %i', (score) => {
    expect(
      analyzeRiasec('RIA', {
        R: score,
        I: score,
        A: score,
        S: score,
        E: score,
        C: score,
      }),
    ).toEqual({ type: 'ALL_HIGH', condition: 'ALL_HIGH' });
  });
  it.each([0, 2, 3, 6])('classifies inclusive low boundary %i', (score) => {
    expect(
      analyzeRiasec('RIA', {
        R: score,
        I: score,
        A: score,
        S: score,
        E: score,
        C: score,
      }),
    ).toEqual({ type: 'ALL_LOW', condition: 'ALL_LOW' });
  });
  it.each<[RiasecCode, RiasecCode, string]>([
    ['R', 'S', 'R_S'],
    ['I', 'E', 'I_E'],
    ['A', 'C', 'A_C'],
  ])('uses opposite pair %s/%s', (first, second, condition) => {
    const scores: RiasecScore = { R: 0, I: 0, A: 0, S: 0, E: 0, C: 0 };
    scores[first] = 10;
    scores[second] = 9;
    expect(analyzeRiasec(first + second, scores)).toEqual({
      type: 'OPPOSITE',
      condition,
    });
  });
  it('preserves normal top-code order outside uniform thresholds', () => {
    expect(
      analyzeRiasec('RIA', { R: 19, I: 11, A: 2, S: 0, E: 0, C: 0 }),
    ).toEqual({ type: 'NORMAL', codes: ['R', 'I', 'A'] });
  });
});

it('uses saved TopCode to break score ties in ranking and interpretation', () => {
  const scores = { R: 8, I: 7, A: 0, S: 7, E: 0, C: 0 };
  expect(analyzeRiasec('RSI', scores)).toEqual({
    type: 'OPPOSITE',
    condition: 'R_S',
  });
  const ranked = rankScores(
    [
      { type: 'R', score: 8 },
      { type: 'I', score: 7 },
      { type: 'S', score: 7 },
    ],
    'RSI',
  );
  expect(ranked.map(({ type, rank }) => [type, rank])).toEqual([
    ['R', 1],
    ['S', 2],
    ['I', 2],
  ]);
});

it('classifies a full Yes result relative to the question count in each group', () => {
  const scores = { R: 19, I: 18, A: 18, S: 18, E: 18, C: 18 };
  const questions = Object.entries(scores).flatMap(([type, count]) =>
    Array.from({ length: count }, () => ({ type })),
  );
  expect(analyzeRiasec('RIA', scores, questions)).toEqual({
    type: 'ALL_HIGH',
    condition: 'ALL_HIGH',
  });
});

it('scales 6-question groups to high and low thresholds', () => {
  const questions = ['R', 'I', 'A', 'S', 'E', 'C'].flatMap((type) =>
    Array.from({ length: 6 }, () => ({ type })),
  );
  expect(
    analyzeRiasec('RIA', { R: 4, I: 4, A: 4, S: 4, E: 4, C: 4 }, questions),
  ).toEqual({ type: 'ALL_HIGH', condition: 'ALL_HIGH' });
  expect(
    analyzeRiasec('RIA', { R: 2, I: 2, A: 2, S: 2, E: 2, C: 2 }, questions),
  ).toEqual({ type: 'ALL_LOW', condition: 'ALL_LOW' });
});
