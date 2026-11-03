import { Body, Controller, Global, Headers, HttpCode, Module, Post, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Public } from '../../common/decorators';
import { safeEqual } from '../../infra/crypto';
import { MessagingService } from './messaging.service';

@Controller('webhooks')
export class WebhooksController {
  constructor(
    private readonly messaging: MessagingService,
    private readonly config: ConfigService,
  ) {}

  @Public()
  @Post('whatsapp')
  @HttpCode(204)
  async whatsapp(@Headers('x-webhook-token') token: string | undefined, @Body() body: { id?: string; status?: string }) {
    const expected = this.config.get<string>('WA_WEBHOOK_TOKEN');
    if (!expected || !token || !safeEqual(token, expected)) throw new UnauthorizedException();
    if (body.id && body.status) await this.messaging.applyProviderStatus(String(body.id), String(body.status));
  }
}

@Global()
@Module({ controllers: [WebhooksController], providers: [MessagingService], exports: [MessagingService] })
export class MessagingModule {}
