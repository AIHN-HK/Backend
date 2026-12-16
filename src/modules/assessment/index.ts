export {
  ScoreCalculatorService,
  LIKERT_MAX,
  SCORE_SCALE,
} from './domain/score-calculator.service';
export type { LikertValue } from './domain/score-calculator.service';
export { analyzeRiasec } from './domain/analyze-riasec';
export { rankScores } from './domain/rank-scores';
export type { ScoreItem } from './domain/rank-scores';
export { RIASEC_KEYS, RiasecType } from './domain/riasec.types';
export type {
  RiasecCode,
  RiasecScore,
  AnalyzeMeta,
} from './domain/riasec.types';
export { QuestionDimension } from './domain/question-dimension';
export {
  assertReadyQuestionBank,
  QUESTIONS_PER_RIASEC_GROUP,
  TOTAL_ASSESSMENT_QUESTIONS,
} from './question-bank';
export { ASSESSMENT_ALREADY_COMPLETED } from './errors';
