import { Body, Controller, Get, HttpCode, Param, Post, Put, Req, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Throttle } from '@nestjs/throttler';
import { IsBoolean, IsIn, IsOptional, IsString, Length, MaxLength, MinLength } from 'class-validator';
import type { Request, Response } from 'express';
import { AuthUser, CurrentUser, Public, ReqMeta, RequestMeta, Roles } from '../../common/decorators';
import { forbidden } from '../../common/app-exception';
import { ParseBigIntPipe } from '../../common/ids';
import { AccountsService } from './accounts.service';
import { AuthService, IssuedTokens } from './auth.service';
import { ImpersonationService } from './impersonation.service';
import { TwoFactorService } from './two-factor.service';

const COOKIE = 'tracer_rt';
const COOKIE_PATH = '/api/v1/auth';
const HOUR = 3_600_000;

class ChangePasswordDto {
  @IsString() @MinLength(1) @MaxLength(100) currentPassword: string;
  @IsString() @MinLength(8) @MaxLength(100) newPassword: string;
  @IsOptional() @IsBoolean() consent?: boolean;
}

class LoginDto {
  @IsString() @MinLength(3) @MaxLength(150) identifier: string;
  @IsString() @MinLength(1) @MaxLength(200) password: string;
}

class TwoFactorLoginDto {
  @IsString() challenge: string;
  @IsString() @Length(6, 6) code: string;
}

class CodeDto {
  @IsString() @Length(6, 6) code: string;
}

class ActivationDto {
  @IsString() @MinLength(8) @MaxLength(200) password: string;
  @IsOptional() @IsString() @MaxLength(150) email?: string;
  @IsOptional() @IsString() @MaxLength(20) phone?: string;
  @IsOptional() @IsString() emailCode?: string;
  @IsBoolean() consent: boolean;
}

class OtpDto {
  @IsOptional() @IsIn(['email']) channel?: 'email';
  @IsString() @MaxLength(150) target: string;
}

class ForgotDto {
  @IsString() @MinLength(3) @MaxLength(150) identifier: string;
}

class ResetDto {
  @IsString() @MinLength(8) @MaxLength(200) password: string;
}

/** Selama "login as", sandi dan 2FA akun yang dipinjam tidak boleh diubah. */
function assertNotImpersonating(user: AuthUser) {
  if (user.impersonatorId) throw forbidden('Tidak bisa mengubah sandi atau autentikasi dua langkah saat login as. Kembali ke akun Anda dulu.');
}

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly accounts: AccountsService,
    private readonly twoFactor: TwoFactorService,
    private readonly config: ConfigService,
    private readonly impersonation: ImpersonationService,
  ) {}

  private setCookie(res: Response, tokens: IssuedTokens) {
    res.cookie(COOKIE, tokens.refreshToken, {
      httpOnly: true,
      secure: this.config.get('COOKIE_SECURE') === 'true',
      sameSite: 'strict',
      path: COOKIE_PATH,
      expires: tokens.refreshExpiresAt,
    });
  }

  private session(res: Response, result: Awaited<ReturnType<AuthService['startSession']>>) {
    this.setCookie(res, result.tokens);
    return { accessToken: result.tokens.accessToken, user: result.me };
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('login')
  @HttpCode(200)
  async login(@Body() dto: LoginDto, @ReqMeta() meta: RequestMeta, @Res({ passthrough: true }) res: Response) {
    const result = await this.auth.login(dto.identifier.trim(), dto.password, meta);
    if (result.twoFactorRequired) return { twoFactorRequired: true, challenge: result.challenge };
    return this.session(res, result);
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('2fa/login')
  @HttpCode(200)
  async loginTwoFactor(@Body() dto: TwoFactorLoginDto, @ReqMeta() meta: RequestMeta, @Res({ passthrough: true }) res: Response) {
    return this.session(res, await this.auth.loginTwoFactor(dto.challenge, dto.code, meta));
  }

  @Roles('super_admin', 'admin_tracer')
  @Post('2fa/setup')
  setupTwoFactor(@CurrentUser() user: AuthUser) {
    assertNotImpersonating(user);
    return this.twoFactor.setup(user.id);
  }

  @Roles('super_admin', 'admin_tracer')
  @Post('2fa/verify')
  @HttpCode(200)
  async verifyTwoFactor(@CurrentUser() user: AuthUser, @Body() dto: CodeDto) {
    assertNotImpersonating(user);
    await this.twoFactor.confirm(user.id, dto.code);
    return this.auth.me(user.id);
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  async refresh(@Req() req: Request, @ReqMeta() meta: RequestMeta, @Res({ passthrough: true }) res: Response) {
    const { tokens, me } = await this.auth.refresh(req.cookies?.[COOKIE], meta);
    this.setCookie(res, tokens);
    return { accessToken: tokens.accessToken, user: me };
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(req.cookies?.[COOKIE]);
    res.clearCookie(COOKIE, { path: COOKIE_PATH });
  }

  @Throttle({ default: { limit: 10, ttl: 3_600_000 } })
  @Put('password')
  changePassword(@CurrentUser() user: AuthUser, @Body() dto: ChangePasswordDto, @ReqMeta() meta: RequestMeta) {
    assertNotImpersonating(user);
    return this.accounts.changePassword(user.id, dto.currentPassword, dto.newPassword, dto.consent, meta);
  }

  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return this.auth.me(user.id, user.impersonatorId);
  }

  // ---- login as jurusan (super admin & admin universitas)

  @Roles('super_admin', 'admin_tracer')
  @Get('impersonation/targets')
  impersonationTargets(@CurrentUser() user: AuthUser) {
    return this.impersonation.targets(user);
  }

  @Roles('super_admin', 'admin_tracer')
  @Throttle({ default: { limit: 20, ttl: 3_600_000 } })
  @Post('impersonate/:userId')
  @HttpCode(200)
  async impersonate(@CurrentUser() user: AuthUser, @Param('userId', ParseBigIntPipe) userId: bigint, @Req() req: Request, @ReqMeta() meta: RequestMeta, @Res({ passthrough: true }) res: Response) {
    return this.session(res, await this.impersonation.start(user, userId, req.cookies?.[COOKIE], meta));
  }

  @Post('impersonation/stop')
  @HttpCode(200)
  async stopImpersonation(@CurrentUser() user: AuthUser, @Req() req: Request, @ReqMeta() meta: RequestMeta, @Res({ passthrough: true }) res: Response) {
    return this.session(res, await this.impersonation.stop(user, req.cookies?.[COOKIE], meta));
  }

  // ---- aktivasi (B4)

  @Public()
  @Get('activation/:token')
  activationInfo(@Param('token') token: string) {
    return this.accounts.activationInfo(token);
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: HOUR } })
  @Post('activation/:token/otp')
  @HttpCode(200)
  activationOtp(@Param('token') token: string, @Body() dto: OtpDto) {
    return this.accounts.sendActivationOtp(token, dto.target);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('activation/:token')
  @HttpCode(200)
  async activate(@Param('token') token: string, @Body() dto: ActivationDto, @ReqMeta() meta: RequestMeta, @Res({ passthrough: true }) res: Response) {
    return this.session(res, await this.accounts.activate(token, dto, meta));
  }

  // ---- lupa password (B5)

  @Public()
  @Throttle({ default: { limit: 3, ttl: HOUR } })
  @Post('forgot')
  @HttpCode(200)
  forgot(@Body() dto: ForgotDto) {
    return this.accounts.forgot(dto.identifier);
  }

  @Public()
  @Get('reset/:token')
  checkReset(@Param('token') token: string) {
    return this.accounts.checkReset(token);
  }

  @Public()
  @Post('reset/:token')
  @HttpCode(200)
  reset(@Param('token') token: string, @Body() dto: ResetDto) {
    return this.accounts.reset(token, dto.password);
  }

  // ---- verifikasi email perusahaan (D1)

  @Public()
  @Post('verify-email/:token')
  @HttpCode(200)
  verifyEmail(@Param('token') token: string) {
    return this.accounts.verifyEmployerEmail(token);
  }

  @Roles('employer')
  @Throttle({ default: { limit: 3, ttl: HOUR } })
  @Post('resend-verification')
  @HttpCode(200)
  resendVerification(@CurrentUser() user: AuthUser) {
    return this.accounts.sendEmployerVerification(user.id);
  }
}
