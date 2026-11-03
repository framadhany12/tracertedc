import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { QueueService } from './queue.service';

interface ScheduledJob {
  name: string;
  /** 'every5m' atau jam harian (0–23) waktu server. */
  when: 'every5m' | number;
  monthly?: boolean;
  run: () => Promise<unknown>;
}

const TICK_MS = 5 * 60_000;

/**
 * Hanya berjalan di satu proses (worker bila ada Redis, api bila inline) agar job tidak dobel saat api diskalakan.
 * Jejak eksekusi harian disimpan di tabel settings supaya restart tidak menjalankan ulang job hari yang sama.
 */
@Injectable()
export class SchedulerService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger('Scheduler');
  private readonly jobs: ScheduledJob[] = [];
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly prisma: PrismaService,
    private readonly queue: QueueService,
    private readonly config: ConfigService,
  ) {}

  register(job: ScheduledJob) {
    this.jobs.push(job);
  }

  onApplicationBootstrap() {
    if (!this.queue.processesJobs || this.config.get('RUN_SCHEDULER') === 'false') return;
    this.timer = setInterval(() => this.tick(), TICK_MS);
    setTimeout(() => this.tick(), 10_000);
    this.logger.log(`${this.jobs.length} job terjadwal aktif`);
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  async tick(now = new Date()) {
    for (const job of this.jobs) {
      if (job.when !== 'every5m') {
        if (now.getHours() < job.when) continue;
        const period = job.monthly ? now.toISOString().slice(0, 7) : now.toISOString().slice(0, 10);
        const key = `scheduler.last_run.${job.name}`;
        const last = await this.prisma.setting.findUnique({ where: { key } });
        if (last?.value === period) continue;
        await this.prisma.setting.upsert({ where: { key }, create: { key, value: period }, update: { value: period } });
      }
      await this.runNow(job.name);
    }
  }

  async runNow(name: string) {
    const job = this.jobs.find((j) => j.name === name);
    if (!job) return;
    try {
      const result = await job.run();
      if (result) this.logger.log(`${name}: ${JSON.stringify(result)}`);
    } catch (err) {
      this.logger.error(`${name} gagal: ${(err as Error).message}`);
    }
  }
}
