import { Module } from '@nestjs/common';
import { AttemptModule } from '../attempt';
import { JourneyClient } from './journey.client';
import { JourneyController } from './journey.controller';
import { JourneyService } from './journey.service';

@Module({
  imports: [AttemptModule],
  controllers: [JourneyController],
  providers: [JourneyClient, JourneyService],
  exports: [JourneyClient, JourneyService],
})
export class JourneyModule {}
