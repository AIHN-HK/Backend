import { RIASEC_KEYS, RiasecCode, RiasecScore } from './riasec.types';

/** Five-point scale: 0 Rất không thích … 4 Rất thích. null = Không rõ (not scored). */
export const LIKERT_MAX = 4;
export const SCORE_SCALE = 100;
export type LikertValue = 0 | 1 | 2 | 3 | 4 | null;

interface ScoreInput {
  type: RiasecCode;
  value: LikertValue;
}
function emptyScore(): RiasecScore {
  return { R: 0, I: 0, A: 0, S: 0, E: 0, C: 0 };
}
export class ScoreCalculatorService {
  /**
   * Each group scores the share of its maximum, as a percentage 0–100:
   * sum / (answered × 4) × 100. "Không rõ" answers are left out of both
   * sides; a group with no answered question scores 0.
   */
  calculateScores(answers: ScoreInput[]) {
    const sum = emptyScore();
    const answered = emptyScore();
    for (const answer of answers) {
      if (answer.value === null) continue;
      sum[answer.type] += answer.value;
      answered[answer.type] += 1;
    }
    const score = emptyScore();
    for (const type of RIASEC_KEYS)
      score[type] = answered[type]
        ? Math.round((sum[type] * SCORE_SCALE) / (answered[type] * LIKERT_MAX))
        : 0;
    return { score, answered };
  }
}
