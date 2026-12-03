import { Injectable, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import { PrismaService } from '../prisma/prisma.service';

export const SOCKET_OPTIONS = { path: '/api/v1/socket', cors: { origin: process.env.WEB_URL ?? 'http://localhost:3000', credentials: true } };

export interface SocketUser {
  id: bigint;
  role: string;
  companyId?: bigint;
}

@WebSocketGateway(SOCKET_OPTIONS)
export class RealtimeGateway implements OnGatewayConnection {
  private readonly logger = new Logger('Realtime');
  @WebSocketServer() server: Server;

  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async handleConnection(socket: Socket) {
    try {
      const payload = this.jwt.verify<{ sub: string; role: string }>(String(socket.handshake.auth?.token ?? ''));
      const user = await this.prisma.user.findFirst({ where: { id: BigInt(payload.sub), status: 'active', deletedAt: null } });
      if (!user) throw new Error('inactive');
      const data: SocketUser = { id: user.id, role: user.role };
      await socket.join(`user:${user.id}`);
      if (user.role === 'employer') {
        const member = await this.prisma.companyUser.findUnique({ where: { userId: user.id } });
        if (member) {
          data.companyId = member.companyId;
          await socket.join(`company:${member.companyId}`);
        }
      }
      socket.data.user = data;
    } catch {
      socket.emit('error', { code: 'UNAUTHORIZED' });
      socket.disconnect(true);
    }
  }

  /** Event berisi id saja; angka tetap diambil ulang lewat API yang menerapkan scope admin. */
  @SubscribeMessage('monitoring:watch')
  async watch(@ConnectedSocket() socket: Socket, @MessageBody() periodId: string) {
    const user = socket.data.user as SocketUser | undefined;
    if (!user || (user.role !== 'admin_tracer' && user.role !== 'super_admin') || !/^\d+$/.test(String(periodId))) return { ok: false };
    await socket.join(`admin-period:${periodId}`);
    return { ok: true };
  }
}

/** Dipanggil service. Di proses worker (mode Redis) server tidak ada; event dilewati dan klien memakai polling. */
@Injectable()
export class RealtimeService {
  constructor(private readonly gateway: RealtimeGateway) {}

  emit(rooms: string | string[], event: string, data: unknown) {
    const server = this.gateway.server;
    if (!server) return;
    server.to(rooms).emit(event, JSON.parse(JSON.stringify(data, (_k, v) => (typeof v === 'bigint' ? v.toString() : v))));
  }

  toUser(userId: bigint | null | undefined, event: string, data: unknown) {
    if (userId) this.emit(`user:${userId}`, event, data);
  }
}
