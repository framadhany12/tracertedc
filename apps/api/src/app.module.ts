import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { ThrottlerModule } from '@nestjs/throttler';
import { AppExceptionFilter } from './common/filters/app-exception.filter';
import { ActiveAccountGuard } from './common/guards/active-account.guard';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { RolesGuard } from './common/guards/roles.guard';
import { AppThrottlerGuard } from './common/guards/throttler.guard';
import { AlumniModule } from './modules/alumni/alumni.module';
import { ApplicationsModule } from './modules/applications/applications.module';
import { AuditModule } from './modules/audit/audit.service';
import { AuthModule } from './modules/auth/auth.module';
import { CareerModule } from './modules/career/career.module';
import { CompaniesModule } from './modules/companies/companies.module';
import { JobsModule } from './modules/jobs/jobs.module';
import { MasterModule } from './modules/master/master.controller';
import { SeminarsModule } from './modules/seminars/seminars.module';
import { SiteInfoModule } from './modules/site-info/site-info.module';
import { CareerReportsModule } from './modules/career-reports/career-reports.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { SettingsModule } from './modules/settings/settings.service';
import { TracerModule } from './modules/tracer/tracer.module';
import { PrismaModule } from './prisma/prisma.module';
import { InfraModule } from './infra/infra.module';
import { MessagingModule } from './modules/messaging/messaging.module';
import { ImportsModule } from './modules/imports/imports.module';
import { QuestionnairesModule } from './modules/questionnaires/questionnaires.module';
import { DocumentsModule } from './modules/documents/documents.module';
import { ChatModule } from './modules/chat/chat.module';
import { ExportsModule } from './modules/exports/exports.module';
import { FinalReportModule } from './modules/final-report/final-report.module';
import { SuperAdminModule } from './modules/super-admin/super-admin.module';
import { ReportsModule } from './modules/reports/reports.module';
import { PrivacyModule } from './modules/privacy/privacy.module';
import { StatsModule } from './modules/stats/stats.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    // In-memory; ganti storage Redis saat API diskalakan lebih dari satu instance.
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 120 }]),
    JwtModule.registerAsync({
      global: true,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>('JWT_ACCESS_SECRET'),
        signOptions: { expiresIn: '15m' },
      }),
    }),
    PrismaModule,
    InfraModule,
    SettingsModule,
    MessagingModule,
    AuditModule,
    NotificationsModule,
    AlumniModule,
    CareerModule,
    TracerModule,
    AuthModule,
    CompaniesModule,
    JobsModule,
    ApplicationsModule,
    MasterModule,
    SeminarsModule,
    SiteInfoModule,
    CareerReportsModule,
    ImportsModule,
    QuestionnairesModule,
    DocumentsModule,
    ChatModule,
    ExportsModule,
    FinalReportModule,
    SuperAdminModule,
    ReportsModule,
    PrivacyModule,
    StatsModule,
  ],
  providers: [
    { provide: APP_FILTER, useClass: AppExceptionFilter },
    // Urutan penting: throttle → JWT → status akun → peran. Guard fitur dipasang per controller.
    { provide: APP_GUARD, useClass: AppThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: ActiveAccountGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
