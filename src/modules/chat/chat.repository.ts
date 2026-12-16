import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/core/database/prisma.service';

const NEW_CHAT_TITLE = 'Trò chuyện với AIHN';

/**
 * Chat sessions only: one row per student gives Backend and AI-Service a shared
 * integer `sessionId`. Messages live at AI-Service (ADR 0009, 0012).
 */
@Injectable()
export class ChatRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** The student's single chat: reuse the latest row, else create it. */
  async openStudentSession(userId: number, socketId: string) {
    const existing = await this.prisma.chatSession.findFirst({
      where: { userId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { id: true },
    });
    if (existing)
      return this.prisma.chatSession.update({
        where: { id: existing.id },
        data: { socketId, status: 'ACTIVE', closedAt: null },
      });
    return this.prisma.chatSession.create({
      data: { socketId, userId, title: NEW_CHAT_TITLE, status: 'ACTIVE' },
    });
  }
  async closeSession(sessionId: number) {
    return this.prisma.chatSession.updateMany({
      where: { id: sessionId },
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
