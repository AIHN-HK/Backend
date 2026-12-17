import { Roles } from 'src/core/decorators/roles.decorator';
import { UserRole } from 'src/core/types/user.type';
import {
  Controller,
  Post,
  Delete,
  Param,
  ParseIntPipe,
  Get,
  HttpCode,
  Query,
} from '@nestjs/common';
import { TestSessionService } from './test-session.service';
import { ResponseMessage } from 'src/core/decorators/response-message.decorator';
import { CurrentUser } from 'src/core/decorators/current-user.decorator';
import { ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import { HistoryQueryDto } from './dto/history-query.dto';

// import { Session } from 'inspector/promises';
@Controller('test-session')
export class TestSessionController {
  constructor(private readonly sessionService: TestSessionService) {}
  @ResponseMessage('User history retrieved successfully')
  @ApiBearerAuth('JWT-auth')
  @ResponseMessage('Session created successfully')
  @Post()
  async create(@CurrentUser('id') id: number) {
    return await this.sessionService.createSession(id);
  }
  @Get(':id/questions')
  questions(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser('id') ownerId: number,
  ) {
    return this.sessionService.questions(id, ownerId);
  }
  @Delete(':id/draft')
  @HttpCode(204)
  async removeDraft(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser('id') ownerId: number,
  ) {
    await this.sessionService.deleteDraft(id, ownerId);
  }
  // Declared before ':id' so "mine" is not parsed as an attempt id.
  @ApiBearerAuth('JWT-auth')
  @ResponseMessage('Assessment, journey and chat history deleted')
  @Delete('mine')
  resetMine(@CurrentUser('id') userId: number) {
    return this.sessionService.resetMine(userId);
  }
  @ResponseMessage('Session deleted successfully')
  @Roles(UserRole.ADMIN)
  @Delete(':id')
  async remove(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser('id') actorId: number,
  ) {
    return this.sessionService.deleteSession(id, actorId);
  }
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    example: 10,
  })
  @ApiQuery({
    name: 'cursorCreatedAt',
    description: 'Completion timestamp returned by the previous page',
    required: false,
    type: String,
    example: '2026-02-05T12:30:00.000Z',
  })
  @ApiQuery({
    name: 'cursorId',
    required: false,
    type: Number,
    example: 123,
  })
  @ResponseMessage('User history retrieved successfully')
  @ApiBearerAuth('JWT-auth')
  @Get('history-by-user')
  async getHistory(
    @CurrentUser('id') userId: number,
    @Query() query: HistoryQueryDto,
  ) {
    return this.sessionService.getHistoryUser(
      userId,
      query.limit,
      query.cursorCreatedAt,
      query.cursorId,
    );
  }
}
