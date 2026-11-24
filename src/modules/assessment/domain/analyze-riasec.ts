import {
  RIASEC_KEYS,
  RiasecScore,
  AnalyzeMeta,
  RiasecCode,
} from './riasec.types';

const OPPOSITE_MAP: Record<RiasecCode, RiasecCode> = {
  R: 'S',
  S: 'R',
  I: 'E',
  E: 'I',
  A: 'C',
  C: 'A',
};

export function analyzeRiasec(
  topCode: string,
  scores: RiasecScore,
  questions?: unknown,
): AnalyzeMeta {
  const totals: RiasecScore = { R: 0, I: 0, A: 0, S: 0, E: 0, C: 0 };
  if (Array.isArray(questions)) {
    for (const question of questions) {
      const type = question?.type as RiasecCode;
      if (!RIASEC_KEYS.includes(type)) break;
      totals[type]++;
    }
  }
  // Put each group on the original 18-question scale. Legacy results have no snapshot.
  const hasTotals =
    Array.isArray(questions) &&
    questions.length > 0 &&
    RIASEC_KEYS.reduce((sum, code) => sum + totals[code], 0) ===
      questions.length;
  const values = RIASEC_KEYS.map((code) =>
    hasTotals
      ? totals[code]
        ? (scores[code] * 18) / totals[code]
        : 0
      : scores[code],
  );
  const highCount = values.filter((value) => value >= 12 && value <= 18).length;
  const lowCount = values.filter((value) => value >= 3 && value <= 6).length;

  const codes = topCode.split('') as RiasecCode[];

  const top2 = codes.slice(0, 2);

  const OPPOSITE_PAIR_MAP: Record<RiasecCode, string> = {
    R: 'R_S',
    S: 'R_S',
    I: 'I_E',
    E: 'I_E',
    A: 'A_C',
    C: 'A_C',
  };

  let oppositeCondition: string | null = null;

  if (top2.length === 2 && OPPOSITE_MAP[top2[0]] === top2[1]) {
    oppositeCondition = OPPOSITE_PAIR_MAP[top2[0]];
  }

  if (highCount === 6) {
    return { type: 'ALL_HIGH', condition: 'ALL_HIGH' };
  }

  if (lowCount === 6) {
    return { type: 'ALL_LOW', condition: 'ALL_LOW' };
  }

  if (oppositeCondition) {
    return { type: 'OPPOSITE', condition: oppositeCondition };
  }

  return { type: 'NORMAL', codes };
}
