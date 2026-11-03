import { Global, Module } from '@nestjs/common';
import { CareerController } from './career.controller';
import { CareerService } from './career.service';

@Global()
@Module({ controllers: [CareerController], providers: [CareerService], exports: [CareerService] })
export class CareerModule {}
