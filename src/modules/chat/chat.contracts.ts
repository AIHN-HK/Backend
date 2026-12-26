import type { ResultService } from '../result';

export interface ChatMessageInput {
  sessionId: number;
  content: string;
}
export interface ChatJobData extends ChatMessageInput {
  turnId: string;
  userId: number;
}
export interface ChatTurnInput extends ChatJobData {
  signal?: AbortSignal;
  onToken: (token: string) => void;
  onTool?: (tool: string) => void;
  onEnd: () => void;
}
export type AiStreamOutcome = 'completed' | 'cancelled';
export interface ChatTokenEvent {
  sessionId: number;
  turnId: string;
  token: string;
}
/** AI-Service is about to run a tool; the page shows it while the student waits. */
export interface ChatToolEvent {
  sessionId: number;
  turnId: string;
  tool: string;
}
export type ChatEndEvent =
  | { sessionId: number; turnId: string; status: AiStreamOutcome }
  | {
      sessionId: number;
      turnId: string;
      status: 'failed';
      code: string;
      message: string;
    };

/** AI-Service no longer reads the profile; an empty object keeps the frame shape. */
export type ChatProfile = Record<string, never>;
export interface ChatContext {
  profile_json: ChatProfile;
  test_json: Omit<
    Awaited<ReturnType<ResultService['getResultRanking']>>,
    'attemptId'
  > & { max_score: number };
}
export interface AiStreamInput {
  sessionId: number;
  /** Student id: AI-Service keys the journey and chat history by `user-{userId}`. */
  userId: number;
  turnId: string;
  message: string;
  profile_json: unknown;
  test_json: unknown;
  signal?: AbortSignal;
  onToken: (token: string) => void;
  /** Tool name sent by AI-Service in the `tool` field of an empty token frame. */
  onTool?: (tool: string) => void;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
export function hasSessionId(
  value: unknown,
): value is { sessionId: number } & Record<string, unknown> {
  return (
    isRecord(value) &&
    typeof value.sessionId === 'number' &&
    Number.isSafeInteger(value.sessionId) &&
    value.sessionId > 0
  );
}
export function isChatMessage(
  value: unknown,
): value is ChatMessageInput & Record<string, unknown> {
  return (
    hasSessionId(value) &&
    typeof value.content === 'string' &&
    !!value.content.trim() &&
    Array.from(value.content).length <= 5000
  );
}
export function isChatJob(value: unknown): value is ChatJobData {
  return (
    isChatMessage(value) &&
    typeof value.turnId === 'string' &&
    value.turnId.length > 0 &&
    typeof value.userId === 'number' &&
    Number.isSafeInteger(value.userId) &&
    value.userId > 0
  );
}
