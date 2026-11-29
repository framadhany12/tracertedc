import { Global, Module } from '@nestjs/common';
import { AdminTracerController, AlumniAccessController, AlumniTracerController } from './tracer.controllers';
import { RemindersService } from './reminders.service';
import { TracerService } from './tracer.service';

@Global()
@Module({ controllers: [AlumniTracerController, AlumniAccessController, AdminTracerController], providers: [TracerService, RemindersService], exports: [TracerService, RemindersService] })
export class TracerModule {}
