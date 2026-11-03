import { Global, Module } from '@nestjs/common';
import { AccountsService } from './accounts.service';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { OtpService } from './otp.service';
import { TwoFactorService } from './two-factor.service';

@Global()
@Module({
  controllers: [AuthController],
  providers: [AuthService, AccountsService, OtpService, TwoFactorService],
  exports: [AuthService, AccountsService],
})
export class AuthModule {}
