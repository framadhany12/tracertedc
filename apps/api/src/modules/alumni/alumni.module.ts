import { Global, Module } from '@nestjs/common';
import { AlumniProfileController } from './alumni-profile.controller';
import { AlumniService } from './alumni.service';

@Global()
@Module({ controllers: [AlumniProfileController], providers: [AlumniService], exports: [AlumniService] })
export class AlumniModule {}
