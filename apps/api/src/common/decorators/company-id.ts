import { createParamDecorator, ExecutionContext } from '@nestjs/common';

// Hanya terisi setelah CompanyApprovedGuard.
export const CompanyId = createParamDecorator((_: unknown, ctx: ExecutionContext): bigint => {
  return ctx.switchToHttp().getRequest().companyId;
});
