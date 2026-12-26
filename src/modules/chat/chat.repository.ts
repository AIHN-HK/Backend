import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from 'src/core/database/prisma.service';

const NEW_CHAT_TITLE = 'Trò chuyện với AIHN';
const MAX_OPEN_SESSION_ATTEMPTS = 3;

function isRetryableSessionConflict(error: unknown): boolean {
  const conflict = error as { code?: string; meta?: { target?: unknown } };
  if (conflict?.code === 'P2034') return true;
  if (conflict?.code !== 'P2002') return false;
  const target = conflict?.meta?.target;
  return (
    target != null &&
    (target === 'ChatSession_userId_key' ||
      (Array.isArray(target) && target.length === 1 && target[0] === 'userId'))
  );
}

/**
 * Chat sessions only: one row per student gives Backend and AI-Service a shared
 * integer `sessionId`. Messages live at AI-Service (ADR 0009, 0012).
 */
@Injectable()
export class ChatRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Reconnect to the student's single persistent chat (works with or without unique userId index). */
  async openStudentSession(userId: number, socketId: string) {
    const update = { socketId, status: 'ACTIVE', closedAt: null } as const;
    for (let attempt = 1; attempt <= MAX_OPEN_SESSION_ATTEMPTS; attempt++) {
      try {
        return await this.prisma.$transaction(
          async (tx) => {
            const existing = await tx.chatSession.findFirst({
              where: { userId },
              orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
              select: { id: true },
            });
            return existing
              ? tx.chatSession.update({
                  where: { id: existing.id },
                  data: update,
                })
              : tx.chatSession.create({
                  data: {
                    socketId,
                    userId,
                    title: NEW_CHAT_TITLE,
                    status: 'ACTIVE',
                  },
                });
          },
          { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
        );
      } catch (error) {
        if (
          attempt === MAX_OPEN_SESSION_ATTEMPTS ||
          !isRetryableSessionConflict(error)
        ) {
          throw error;
        }
      }
    }
    throw new Error('Failed to open chat session');
  }
  async closeSession(sessionId: number, socketId: string) {
    return this.prisma.chatSession.updateMany({
      where: { id: sessionId, socketId },
      data: {
        status: 'CLOSED',
        closedAt: new Date(),
      },
    });
  }
  /** Legacy list for the current Frontend: the student's chat, at most one row in practice. */
  getSessionsByUser(userId: number) {
    return this.prisma.chatSession.findMany({
      where: { userId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 1,
      select: { id: true, title: true, status: true, createdAt: true },
    });
  }
  findSession(sessionId: number) {
    return this.prisma.chatSession.findUnique({ where: { id: sessionId } });
  }
  findUser(userId: number) {
    return this.prisma.user.findUnique({ where: { id: userId } });
  }
}
