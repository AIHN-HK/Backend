import {
  RIASEC_KEYS,
  RiasecScore,
  AnalyzeMeta,
  RiasecCode,
} from './riasec.types';
import { SCORE_SCALE } from './score-calculator.service';

const OPPOSITE_MAP: Record<RiasecCode, RiasecCode> = {
  R: 'S',
  S: 'R',
  I: 'E',
  E: 'I',
  A: 'C',
  C: 'A',
};

const OPPOSITE_PAIR_MAP: Record<RiasecCode, string> = {
  R: 'R_S',
  S: 'R_S',
  I: 'I_E',
  E: 'I_E',
  A: 'A_C',
  C: 'A_C',
};

/**
 * Scores are percentages (0–100). Every group at or above 2/3 of the scale is
 * ALL_HIGH, every group at or below 1/3 is ALL_LOW (same cut as AI-Service).
 */
export function analyzeRiasec(
  topCode: string,
  scores: RiasecScore,
): AnalyzeMeta {
  const values = RIASEC_KEYS.map((code) => scores[code]);
  if (values.every((value) => value * 3 >= SCORE_SCALE * 2))
    return { type: 'ALL_HIGH', condition: 'ALL_HIGH' };
  if (values.every((value) => value * 3 <= SCORE_SCALE))
    return { type: 'ALL_LOW', condition: 'ALL_LOW' };

  const codes = topCode.split('') as RiasecCode[];
  const [first, second] = codes;
  if (first && second && OPPOSITE_MAP[first] === second)
    return { type: 'OPPOSITE', condition: OPPOSITE_PAIR_MAP[first] };

  return { type: 'NORMAL', codes };
}
