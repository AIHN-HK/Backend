export interface TokenPayload {
  userId: number;
  email: string;
  role: string;
  iat?: number;
  sessionStartedAtMs?: number;
}
