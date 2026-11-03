import { Global, Module } from '@nestjs/common';
import { AlumniJobsController, EmployerJobsController } from './jobs.controllers';
import { JobsService } from './jobs.service';
import { ScheduledJobs } from './scheduled-jobs';

@Global()
@Module({ controllers: [EmployerJobsController, AlumniJobsController], providers: [JobsService, ScheduledJobs], exports: [JobsService] })
export class JobsModule {}
