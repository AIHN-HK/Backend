import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Put,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes } from '@nestjs/swagger';
import { Response } from 'express';
import { CurrentUser } from '../../core/decorators/current-user.decorator';
import { Public } from '../../core/decorators/public.decorator';
import { Roles } from '../../core/decorators/roles.decorator';
import { UserRole } from '../../core/types/user.type';
import { MAX_IMAGE_BYTES } from '../../core/utils/stored-image';
import { CareerImageService } from './career-image.service';

function sendImage(response: Response, image: Buffer) {
  response
    .set({
      'Content-Type': 'image/webp',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    })
    .send(image);
}

@Controller('careers/:id/image')
export class CareerImageController {
  constructor(private readonly images: CareerImageService) {}

  @Public()
  @Get()
  async read(@Param('id') id: string, @Res() response: Response) {
    sendImage(response, await this.images.read(id, false));
  }
}

@Controller('admin/career-data/:id/image')
@Roles(UserRole.ADMIN)
export class AdminCareerImageController {
  constructor(private readonly images: CareerImageService) {}

  @Get()
  async read(@Param('id') id: string, @Res() response: Response) {
    sendImage(response, await this.images.read(id, true));
  }

  @Put()
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('image', {
      limits: {
        fileSize: MAX_IMAGE_BYTES + 1,
        files: 1,
        fields: 2,
        fieldSize: 1024,
      },
    }),
  )
  save(
    @Param('id') id: string,
    @Body('revision', ParseIntPipe) revision: number,
    @Body('alt') alt: unknown,
    @CurrentUser('id') actor: number,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    if (!Number.isSafeInteger(revision) || revision < 1)
      throw new BadRequestException('Invalid revision');
    return this.images.save(id, revision, alt, actor, file);
  }

  @Delete()
  remove(
    @Param('id') id: string,
    @Query('revision', ParseIntPipe) revision: number,
    @CurrentUser('id') actor: number,
  ) {
    if (!Number.isSafeInteger(revision) || revision < 1)
      throw new BadRequestException('Invalid revision');
    return this.images.remove(id, revision, actor);
  }
}
