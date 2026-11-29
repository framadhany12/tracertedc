import { Module } from '@nestjs/common';
import { AdminCompaniesController, AdminCooperationController, EmployerCompanyController } from './companies.controllers';
import { CompaniesService } from './companies.service';
import { CooperationService } from './cooperation.service';

@Module({
  controllers: [EmployerCompanyController, AdminCompaniesController, AdminCooperationController],
  providers: [CompaniesService, CooperationService],
  exports: [CompaniesService],
})
export class CompaniesModule {}
