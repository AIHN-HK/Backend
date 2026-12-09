import { BadRequestException } from '@nestjs/common';
import { RIASEC_KEYS } from './domain/riasec.types';

export const QUESTIONS_PER_RIASEC_GROUP = 6;
export const TOTAL_ASSESSMENT_QUESTIONS =
  RIASEC_KEYS.length * QUESTIONS_PER_RIASEC_GROUP;

export function assertReadyQuestionBank(
  questions: readonly { type: string }[],
  priorities: readonly { type: string; priority: number }[],
) {
  const counts = new Map<string, number>();
  for (const { type } of questions)
    counts.set(type, (counts.get(type) ?? 0) + 1);

  if (
    questions.length !== TOTAL_ASSESSMENT_QUESTIONS ||
    RIASEC_KEYS.some(
      (type) => counts.get(type) !== QUESTIONS_PER_RIASEC_GROUP,
    ) ||
    priorities.length !== RIASEC_KEYS.length ||
    RIASEC_KEYS.some((type) => !priorities.some((row) => row.type === type)) ||
    new Set(priorities.map(({ priority }) => priority)).size !==
      RIASEC_KEYS.length ||
    priorities.some(
      ({ priority }) => priority < 1 || priority > RIASEC_KEYS.length,
    )
  ) {
    throw new BadRequestException({
      code: 'ASSESSMENT_BANK_NOT_READY',
      message: `Bộ đề cần ${QUESTIONS_PER_RIASEC_GROUP} câu mỗi nhóm RIASEC và thứ tự ưu tiên đầy đủ.`,
    });
  }
}
