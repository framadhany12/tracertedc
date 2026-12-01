import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { IsString, Matches, MaxLength } from 'class-validator';
import { AuthUser, CurrentUser } from '../../common/decorators';
import { NotificationsService } from './notifications.service';

class ReadPathDto {
  @IsString() @MaxLength(200) @Matches(/^\/[\w\-/]*$/, { message: 'Path menu tidak valid.' }) path: string;
}

@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.notifications.list(user.id);
  }

  /** Badge per menu sidebar: notifikasi belum dibaca per tautan + hal yang menunggu tindakan. */
  @Get('nav-counts')
  navCounts(@CurrentUser() user: AuthUser) {
    return this.notifications.navCounts(user);
  }

  @Post('read-all')
  @HttpCode(204)
  async readAll(@CurrentUser() user: AuthUser) {
    await this.notifications.readAll(user.id);
  }

  /** Dipanggil saat menu dibuka: notifikasi untuk menu itu dianggap sudah dilihat. */
  @Post('read-path')
  @HttpCode(204)
  async readPath(@CurrentUser() user: AuthUser, @Body() dto: ReadPathDto) {
    await this.notifications.readPath(user.id, dto.path);
  }
}
