import { Module } from '@nestjs/common';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';
import { AdminRepository } from './admin.repository';
import { ServiceStatusController } from './service-status.controller';
@Module({
  controllers: [AdminController, ServiceStatusController],
  providers: [AdminService, AdminRepository],
})
export class AdminModule {}
