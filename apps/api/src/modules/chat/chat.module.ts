import { Body, Controller, Get, Module, Param, Post, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ConnectedSocket, MessageBody, SubscribeMessage, WebSocketGateway } from '@nestjs/websockets';
import { Transform } from 'class-transformer';
import { IsEnum, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import type { Socket } from 'socket.io';
import { AuthUser, CurrentUser, ReqMeta, RequestMeta, Roles } from '../../common/decorators';
import { ParseBigIntPipe } from '../../common/ids';
import { SOCKET_OPTIONS, SocketUser } from '../../infra/realtime';
import { MAX_UPLOAD_BYTES } from '../../infra/storage.service';
import { ChatService } from './chat.service';

class SendDto {
  @IsOptional() @IsString() @MaxLength(5000) body?: string;
}

class ReportDto {
  @IsString() @MinLength(5) @MaxLength(500) reason: string;
}

class ResolveDto {
  @IsEnum(['reviewed', 'actioned']) action: 'reviewed' | 'actioned';
}

class MessagesQuery {
  @IsOptional() @Transform(({ value }) => (value ? BigInt(value) : undefined)) before?: bigint;
}

class ReportsQuery {
  @IsOptional() @IsEnum(['open', 'reviewed', 'actioned']) status?: 'open' | 'reviewed' | 'actioned';
}

@Controller()
export class ChatController {
  constructor(private readonly chat: ChatService) {}

  @Roles('alumni', 'employer')
  @Get('conversations')
  list(@CurrentUser() user: AuthUser) {
    return this.chat.list(user);
  }

  @Roles('alumni', 'employer')
  @Get('conversations/:id/messages')
  messages(@CurrentUser() user: AuthUser, @Param('id', ParseBigIntPipe) id: bigint, @Query() q: MessagesQuery) {
    return this.chat.messages(user, id, q.before);
  }

  /** Alternatif REST bila socket terputus; lampiran hanya lewat jalur ini. */
  @Roles('alumni', 'employer')
  @Post('conversations/:id/messages')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES } }))
  send(@CurrentUser() user: AuthUser, @Param('id', ParseBigIntPipe) id: bigint, @Body() dto: SendDto, @UploadedFile() file?: Express.Multer.File) {
    return this.chat.send(user, id, dto.body, file);
  }

  @Roles('alumni', 'employer')
  @Get('messages/:id/attachment-url')
  attachment(@CurrentUser() user: AuthUser, @Param('id', ParseBigIntPipe) id: bigint) {
    return this.chat.attachmentUrl(user, id);
  }

  @Roles('alumni', 'employer')
  @Post('messages/:id/report')
  report(@CurrentUser() user: AuthUser, @Param('id', ParseBigIntPipe) id: bigint, @Body() dto: ReportDto) {
    return this.chat.report(user, id, dto.reason);
  }

  @Roles('admin_tracer', 'super_admin')
  @Get('admin/message-reports')
  reports(@CurrentUser() user: AuthUser, @Query() q: ReportsQuery) {
    return this.chat.reports(user, q.status);
  }

  @Roles('admin_tracer', 'super_admin')
  @Post('admin/message-reports/:id/resolve')
  resolve(@CurrentUser() user: AuthUser, @Param('id', ParseBigIntPipe) id: bigint, @Body() dto: ResolveDto, @ReqMeta() meta: RequestMeta) {
    return this.chat.resolve(user, id, dto.action, meta);
  }
}

@WebSocketGateway(SOCKET_OPTIONS)
export class ChatGateway {
  constructor(private readonly chat: ChatService) {}

  /** Satu-satunya event klien yang mengubah data; aturan sama dengan REST karena memakai ChatService. */
  @SubscribeMessage('message:send')
  async send(@ConnectedSocket() socket: Socket, @MessageBody() data: { conversationId?: string; body?: string }) {
    const user = socket.data.user as SocketUser | undefined;
    if (!user) return { ok: false, code: 'UNAUTHORIZED' };
    try {
      const message = await this.chat.send({ id: user.id, role: user.role as AuthUser['role'] }, BigInt(String(data.conversationId)), data.body);
      return { ok: true, message: JSON.parse(JSON.stringify(message, (_k, v) => (typeof v === 'bigint' ? v.toString() : v))) };
    } catch (err) {
      return { ok: false, message: (err as Error).message };
    }
  }
}

@Module({ controllers: [ChatController], providers: [ChatService, ChatGateway] })
export class ChatModule {}
