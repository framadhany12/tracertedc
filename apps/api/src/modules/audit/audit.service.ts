import { Global, Injectable, Module } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { RequestMeta } from '../../common/decorators';
import { PrismaService } from '../../prisma/prisma.service';

type Tx = Prisma.TransactionClient | PrismaService;

export interface AuditEntry {
  userId: bigint | null;
  action: string;
  subjectType?: string;
  subjectId?: bigint;
  oldValues?: Prisma.InputJsonValue;
  newValues?: Prisma.InputJsonValue;
  meta?: RequestMeta;
}

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  log(entry: AuditEntry, tx: Tx = this.prisma) {
    return tx.auditLog.create({
      data: {
        userId: entry.userId,
        action: entry.action,
        subjectType: entry.subjectType,
        subjectId: entry.subjectId,
        oldValues: entry.oldValues,
        newValues: entry.meta?.impersonatorId
          ? { ...(entry.newValues && typeof entry.newValues === 'object' && !Array.isArray(entry.newValues) ? entry.newValues : { value: entry.newValues ?? null }), impersonatedBy: entry.meta.impersonatorId.toString() }
          : entry.newValues,
        ipAddress: entry.meta?.ip,
        userAgent: entry.meta?.userAgent,
      },
    });
  }
}

@Global()
@Module({ providers: [AuditService], exports: [AuditService] })
export class AuditModule {}
