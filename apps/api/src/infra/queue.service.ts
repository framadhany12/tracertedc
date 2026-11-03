import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue, Worker } from 'bullmq';

export type QueueName = 'mail' | 'whatsapp' | 'imports' | 'exports' | 'tracer' | 'notifications';
export type JobHandler = (name: string, data: any) => Promise<void>;

interface AddOptions {
  delayMs?: number;
  jobId?: string;
}

const ATTEMPTS = 3;

/**
 * REDIS_URL terisi → BullMQ: proses `api` hanya mengantre, proses `worker` (src/worker.ts) memproses.
 * REDIS_URL kosong → mode inline untuk pengembangan: job dijalankan di proses yang sama dengan retry yang sama.
 */
@Injectable()
export class QueueService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger('Queue');
  private readonly handlers = new Map<QueueName, JobHandler>();
  private readonly queues = new Map<QueueName, Queue>();
  private readonly workers: Worker[] = [];
  private readonly timers = new Map<string, NodeJS.Timeout>();
  private readonly connection?: { url: string };
  readonly role: 'api' | 'worker';

  constructor(config: ConfigService) {
    const url = config.get<string>('REDIS_URL');
    this.connection = url ? { url } : undefined;
    this.role = config.get('PROCESS_ROLE') === 'worker' ? 'worker' : 'api';
  }

  get inline() {
    return !this.connection;
  }

  /** Proses yang menjalankan job & scheduler: worker saat ada Redis, api saat inline. */
  get processesJobs() {
    return this.inline || this.role === 'worker';
  }

  register(queue: QueueName, handler: JobHandler) {
    this.handlers.set(queue, handler);
  }

  onApplicationBootstrap() {
    if (this.inline || this.role !== 'worker') return;
    for (const [name, handler] of this.handlers) {
      const worker = new Worker(name, (job) => handler(job.name, job.data), {
        connection: this.connection!,
        // Batas kirim WhatsApp mengikuti kuota provider.
        ...(name === 'whatsapp' ? { limiter: { max: 20, duration: 60_000 } } : {}),
      });
      worker.on('failed', (job, err) => this.logger.warn(`${name}:${job?.name} gagal: ${err.message}`));
      this.workers.push(worker);
    }
    this.logger.log(`Worker BullMQ aktif untuk: ${[...this.handlers.keys()].join(', ')}`);
  }

  private queue(name: QueueName) {
    let q = this.queues.get(name);
    if (!q) {
      q = new Queue(name, { connection: this.connection! });
      this.queues.set(name, q);
    }
    return q;
  }

  async add(queue: QueueName, name: string, data: unknown, opts: AddOptions = {}) {
    if (!this.inline) {
      await this.queue(queue).add(name, data, {
        delay: opts.delayMs,
        jobId: opts.jobId,
        attempts: ATTEMPTS,
        backoff: { type: 'exponential', delay: 5_000 },
        removeOnComplete: 1000,
        removeOnFail: 5000,
      });
      return;
    }
    const run = async (attempt: number) => {
      if (opts.jobId) this.timers.delete(opts.jobId);
      const handler = this.handlers.get(queue);
      if (!handler) return this.logger.error(`Tidak ada handler untuk antrean ${queue}`);
      try {
        await handler(name, data);
      } catch (err) {
        if (attempt >= ATTEMPTS) return this.logger.warn(`${queue}:${name} gagal setelah ${ATTEMPTS}x: ${(err as Error).message}`);
        setTimeout(() => run(attempt + 1), 1_000 * 4 ** (attempt - 1));
      }
    };
    const timer = setTimeout(() => run(1), opts.delayMs ?? 0);
    if (opts.jobId) this.timers.set(opts.jobId, timer);
  }

  async remove(queue: QueueName, jobId: string) {
    if (this.inline) {
      clearTimeout(this.timers.get(jobId));
      this.timers.delete(jobId);
      return;
    }
    await this.queue(queue).remove(jobId);
  }

  async onModuleDestroy() {
    this.timers.forEach((t) => clearTimeout(t));
    await Promise.all([...this.workers.map((w) => w.close()), ...[...this.queues.values()].map((q) => q.close())]);
  }
}
