import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import { CurrentUser } from 'src/core/decorators/current-user.decorator';
import { ResponseMessage } from 'src/core/decorators/response-message.decorator';
import { JourneyService } from './journey.service';

type JsonObject = Record<string, unknown>;
function body(value: unknown): JsonObject {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new BadRequestException('Body must be a JSON object.');
  return value as JsonObject;
}
function revision(value: string | undefined) {
  if (value === undefined || !/^\d{1,9}$/.test(value))
    throw new BadRequestException('revision is required.');
  return Number(value);
}
const segment = (value: string) => `/${encodeURIComponent(value)}`;

/**
 * Pass-through to AI-Service's journey API (FE-HANDOFF 5.2). The student key is
 * taken from the JWT; the browser never names a student.
 */
@ApiBearerAuth('JWT-auth')
@Controller('journey')
export class JourneyController {
  constructor(private readonly journey: JourneyService) {}

  @ResponseMessage('Journey')
  @Get()
  get(@CurrentUser('id') userId: number) {
    return this.journey.forStudent(userId);
  }

  @ResponseMessage('Journey sessions')
  @Get('sessions')
  sessions(@CurrentUser('id') userId: number) {
    return this.journey.forStudent(userId, { path: '/sessions' });
  }

  @ResponseMessage('Journey messages')
  @Get('messages')
  messages(
    @CurrentUser('id') userId: number,
    @Query('limit') limit?: string,
    @Query('before') before?: string,
    @Query('session_no') sessionNo?: string,
  ) {
    if (limit !== undefined && !/^\d{1,3}$/.test(limit))
      throw new BadRequestException('limit must be 1–200.');
    if (before !== undefined && Number.isNaN(Date.parse(before)))
      throw new BadRequestException('before must be an ISO time.');
    if (sessionNo !== undefined && !/^\d{1,6}$/.test(sessionNo))
      throw new BadRequestException('session_no must be a number.');
    return this.journey.forStudent(userId, {
      path: '/messages',
      query: { limit, before, session_no: sessionNo },
    });
  }

  @ResponseMessage('Journey updated')
  @Post('slots/:slot')
  addSlot(
    @CurrentUser('id') userId: number,
    @Param('slot') slot: string,
    @Body() payload: unknown,
  ) {
    return this.journey.forStudent(userId, {
      method: 'POST',
      path: `/slots${segment(slot)}`,
      body: body(payload),
    });
  }

  @ResponseMessage('Journey updated')
  @Patch('slots/:slot/:itemId')
  editSlot(
    @CurrentUser('id') userId: number,
    @Param('slot') slot: string,
    @Param('itemId', ParseIntPipe) itemId: number,
    @Body() payload: unknown,
  ) {
    return this.journey.forStudent(userId, {
      method: 'PATCH',
      path: `/slots${segment(slot)}/${itemId}`,
      body: body(payload),
    });
  }

  @ResponseMessage('Journey updated')
  @Delete('slots/:slot/:itemId')
  deleteSlot(
    @CurrentUser('id') userId: number,
    @Param('slot') slot: string,
    @Param('itemId', ParseIntPipe) itemId: number,
    @Query('revision') rev?: string,
  ) {
    return this.journey.forStudent(userId, {
      method: 'DELETE',
      path: `/slots${segment(slot)}/${itemId}`,
      query: { revision: revision(rev) },
    });
  }

  @ResponseMessage('Journey updated')
  @Post('basket')
  addCareer(@CurrentUser('id') userId: number, @Body() payload: unknown) {
    return this.journey.forStudent(userId, {
      method: 'POST',
      path: '/basket',
      body: body(payload),
    });
  }

  @ResponseMessage('Journey updated')
  @Delete('basket/:name')
  removeCareer(
    @CurrentUser('id') userId: number,
    @Param('name') name: string,
    @Query('revision') rev?: string,
  ) {
    return this.journey.forStudent(userId, {
      method: 'DELETE',
      path: `/basket${segment(name)}`,
      query: { revision: revision(rev) },
    });
  }

  @ResponseMessage('Journey updated')
  @Put('basket/:name/:part')
  updateCareer(
    @CurrentUser('id') userId: number,
    @Param('name') name: string,
    @Param('part') part: string,
    @Body() payload: unknown,
  ) {
    if (part !== 'form' && part !== 'reason')
      throw new BadRequestException('Unknown basket field.');
    return this.journey.forStudent(userId, {
      method: 'PUT',
      path: `/basket${segment(name)}/${part}`,
      body: body(payload),
    });
  }

  @ResponseMessage('Journey updated')
  @Put('forms/:form')
  saveForm(
    @CurrentUser('id') userId: number,
    @Param('form') form: string,
    @Body() payload: unknown,
  ) {
    if (!['schools', 'experience', 'plan'].includes(form))
      throw new BadRequestException('Unknown form.');
    return this.journey.forStudent(userId, {
      method: 'PUT',
      path: `/forms/${form}`,
      body: body(payload),
    });
  }

  @ResponseMessage('Journey updated')
  @Put('decision')
  decide(@CurrentUser('id') userId: number, @Body() payload: unknown) {
    return this.journey.forStudent(userId, {
      method: 'PUT',
      path: '/decision',
      body: body(payload),
    });
  }

  @ResponseMessage('Journey updated')
  @Patch('appointments/:id')
  appointment(
    @CurrentUser('id') userId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body() payload: unknown,
  ) {
    return this.journey.forStudent(userId, {
      method: 'PATCH',
      path: `/appointments/${id}`,
      body: body(payload),
    });
  }
}
