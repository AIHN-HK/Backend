import {
  BadRequestException,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { CurrentUser } from 'src/core/decorators/current-user.decorator';
import { ChatService } from './chat.service';
import { ResponseMessage } from 'src/core/decorators/response-message.decorator';
import { CHAT_PAGE_SIZE, ChatCursor } from './chat.contracts';

function parseCursor(value?: string): ChatCursor | undefined {
  if (value === undefined) return;
  if (typeof value === 'string' && /^-?\d{1,15}:[1-9]\d{0,9}$/.test(value)) {
    const [time, id] = value.split(':').map(Number);
    if (id <= 2147483647) return { createdAt: new Date(time), id };
  }
  throw new BadRequestException('Cursor hội thoại không hợp lệ.');
}

function page<T extends ChatCursor>(rows: T[], response: Response) {
  const items = rows.slice(0, CHAT_PAGE_SIZE);
  const last = items.at(-1);
  if (last && rows.length > CHAT_PAGE_SIZE)
    response.setHeader(
      'X-Next-Cursor',
      `${last.createdAt.getTime()}:${last.id}`,
    );
  return items;
}
@Controller('chat')
export class ChatController {
  constructor(private readonly chatService: ChatService) {}
  @ResponseMessage('get Chat session successfully')
  @Get('sessions')
  async getSessions(
    @CurrentUser('id') userId: number,
    @Query('cursor') cursor: string | undefined,
    @Res({ passthrough: true }) response: Response,
  ) {
    return page(
      await this.chatService.getSessionsChatByUser(userId, parseCursor(cursor)),
      response,
    );
  }
  @Get('sessions/:sessionId/messages')
  async getMessages(
    @Param('sessionId', ParseIntPipe) sessionId: number,
    @CurrentUser('id') userId: number,
    @Query('cursor') cursor: string | undefined,
    @Res({ passthrough: true }) response: Response,
  ) {
    return page(
      await this.chatService.getMessage(sessionId, userId, parseCursor(cursor)),
      response,
    );
  }

  @Delete('sessions/:sessionId')
  @HttpCode(HttpStatus.OK)
  async deleteSession(
    @Param('sessionId', ParseIntPipe) sessionId: number,
    @CurrentUser('id') userId: number,
  ) {
    return this.chatService.deleteSession(sessionId, userId);
  }
}
