import { Controller, Get, Param, ParseIntPipe } from '@nestjs/common';
import { CurrentUser } from 'src/core/decorators/current-user.decorator';
import { ChatService } from './chat.service';
import { ResponseMessage } from 'src/core/decorators/response-message.decorator';

/**
 * Transitional endpoints for the current Frontend. Each student has one chat;
 * its messages come from AI-Service. New pages use `/journey/messages`.
 */
@Controller('chat')
export class ChatController {
  constructor(private readonly chatService: ChatService) {}
  @ResponseMessage('get Chat session successfully')
  @Get('sessions')
  getSessions(@CurrentUser('id') userId: number) {
    return this.chatService.getSessionsByUser(userId);
  }
  @Get('sessions/:sessionId/messages')
  getMessages(
    @Param('sessionId', ParseIntPipe) sessionId: number,
    @CurrentUser('id') userId: number,
  ) {
    return this.chatService.getLegacyMessages(sessionId, userId);
  }
}
