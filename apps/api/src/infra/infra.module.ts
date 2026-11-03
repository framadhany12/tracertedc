import { Controller, Get, Global, Module, Param, Res } from '@nestjs/common';
import type { Response } from 'express';
import { Public } from '../common/decorators';
import { QueueService } from './queue.service';
import { RealtimeGateway, RealtimeService } from './realtime';
import { SchedulerService } from './scheduler.service';
import { StorageService } from './storage.service';

@Controller('files')
export class FilesController {
  constructor(private readonly storage: StorageService) {}

  @Public()
  @Get(':token')
  download(@Param('token') token: string, @Res() res: Response) {
    const { path, name } = this.storage.verify(token);
    res.setHeader('Content-Disposition', `attachment; filename="${name.replace(/[^\w.\- ]/g, '_')}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    this.storage.stream(path).on('error', () => res.status(404).end()).pipe(res);
  }
}

@Global()
@Module({
  controllers: [FilesController],
  providers: [StorageService, QueueService, SchedulerService, RealtimeGateway, RealtimeService],
  exports: [StorageService, QueueService, SchedulerService, RealtimeService],
})
export class InfraModule {}
