import { Module } from '@nestjs/common';
import { resolve } from 'node:path';
import {
  CareerController,
  PersonalCareerController,
  AdminCareerController,
  CareerProgressController,
  AdminCareerAnalyticsController,
} from './career.controller';
import { CareerProgressRepository } from './career-progress.repository';
import { CareerProgressService } from './career-progress.service';
import { CareerRepository } from './career.repository';
import { CareerService } from './career.service';
import {
  AdminCareerImageController,
  CareerImageController,
} from './career-image.controller';
import {
  CAREER_IMAGE_DIRECTORY,
  CareerImageService,
} from './career-image.service';
@Module({
  controllers: [
    CareerController,
    PersonalCareerController,
    AdminCareerController,
    CareerProgressController,
    AdminCareerAnalyticsController,
    CareerImageController,
    AdminCareerImageController,
  ],
  providers: [
    CareerRepository,
    CareerService,
    CareerProgressRepository,
    CareerProgressService,
    CareerImageService,
    {
      provide: CAREER_IMAGE_DIRECTORY,
      useFactory: () =>
        resolve(process.env.CAREER_IMAGE_DIRECTORY || 'storage/career-images'),
    },
  ],
  exports: [CareerService, CareerProgressService],
})
export class CareerModule {}
