import { Global, Module } from '@nestjs/common';
import { CompaniesModule } from '../companies/companies.module';
import { AdminJobReviewController, AdminJobsController, AlumniJobsController, EmployerJobsController, PublicJobsController } from './jobs.controllers';
import { JobsService } from './jobs.service';
import { ScheduledJobs } from './scheduled-jobs';

@Global()
@Module({
  imports: [CompaniesModule],
  controllers: [EmployerJobsController, AlumniJobsController, PublicJobsController, AdminJobsController, AdminJobReviewController],
  providers: [JobsService, ScheduledJobs],
  exports: [JobsService],
})
export class JobsModule {}
