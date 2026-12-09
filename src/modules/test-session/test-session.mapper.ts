import { AnalyzeMeta } from '../assessment';
import { AnalyzeDataDto, HistoryItemDto } from './dto/history-item.dto';
import { AttemptWithResultDto } from './dto/attempt-with-result.dto';

export function mapAttemptToHistoryItem(
  attempt: AttemptWithResultDto,
  meta: AnalyzeMeta,
  analyzeData: AnalyzeDataDto | null,
  attemptNumber?: number,
): HistoryItemDto {
  return {
    attemptId: attempt.id,
    ...(attemptNumber ? { attemptNumber } : {}),
    finishAt: attempt.finishAt.toISOString(),
    analyzeType: meta.type,
    primaryAnalyze: analyzeData,
  };
}
