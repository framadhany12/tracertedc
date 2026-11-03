import { Module } from '@nestjs/common';
import { AdminCompaniesController, EmployerCompanyController } from './companies.controllers';
import { CompaniesService } from './companies.service';

@Module({ controllers: [EmployerCompanyController, AdminCompaniesController], providers: [CompaniesService] })
export class CompaniesModule {}
