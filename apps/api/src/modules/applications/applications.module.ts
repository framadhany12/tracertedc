import { Module } from '@nestjs/common';
import { AlumniApplicationsController, EmployerApplicationsController } from './applications.controllers';
import { ApplicationsService } from './applications.service';
import { AlumniInvitationsController, EmployerTalentsController, TalentsService } from './talents';

@Module({
  controllers: [AlumniApplicationsController, EmployerApplicationsController, EmployerTalentsController, AlumniInvitationsController],
  providers: [ApplicationsService, TalentsService],
  exports: [ApplicationsService],
})
export class ApplicationsModule {}
