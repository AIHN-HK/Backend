import { Module } from '@nestjs/common';
import { KnowledgeClient } from './knowledge.client';
import { KnowledgeController } from './knowledge.controller';

@Module({
  controllers: [KnowledgeController],
  providers: [KnowledgeClient],
})
export class KnowledgeModule {}
