import type { ResultService } from '../result';

export const CHAT_PAGE_SIZE = 50;
export type ChatCursor = { id: number; createdAt: Date };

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
  onEnd: () => void;
}
export type AiStreamOutcome = 'completed' | 'cancelled';
export interface ChatTokenEvent {
  sessionId: number;
  turnId: string;
  token: string;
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

export interface ChatProfile {
  career_context?: unknown;
}
export interface PendingChatMessage {
  id: number;
  role: string | null;
  content: string;
}
export interface ChatContext {
  profile_json: ChatProfile;
  test_json: Omit<
    Awaited<ReturnType<ResultService['getResultRanking']>>,
    'attemptId'
  >;
}
export interface AiStreamInput {
  sessionId: number;
  turnId: string;
  message: string;
  profile_json: unknown;
  test_json: unknown;
  history: unknown[];
  signal?: AbortSignal;
  onToken: (token: string) => void;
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
    value.content.length <= 8000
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
