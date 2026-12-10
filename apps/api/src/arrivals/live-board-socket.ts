import {
  ForbiddenException, Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy, UnauthorizedException,
} from "@nestjs/common";
import { HttpAdapterHost } from "@nestjs/core";
import { ExecutionContextHost } from "@nestjs/core/helpers/execution-context-host";
import { LIVE_BOARD_ROLES, type LiveBoardEvents, MOVEMENTS_CHANGED } from "@runwayledger/contracts";
import { fromNodeHeaders } from "better-auth/node";
import type { IncomingHttpHeaders, Server as HttpServer } from "node:http";
import { Server } from "socket.io";
import { type Auth, AuthService, type SessionRequest } from "../auth";
import { loadEnv } from "../config/env";
import { type ActiveAirport, ActiveAirportGuard } from "../tenancy";

type LiveBoardServer = Server<Record<never, never>, LiveBoardEvents, Record<never, never>, { airportId: string }>;

@Injectable()
export class LiveBoardSocket implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(LiveBoardSocket.name);
  private io?: LiveBoardServer;

  constructor(
    private readonly http: HttpAdapterHost,
    private readonly auth: AuthService<Auth>,
    private readonly activeAirport: ActiveAirportGuard,
  ) {}

  onApplicationBootstrap(): void {
    const { WEB_ORIGIN } = loadEnv();
    const adapter = this.http.httpAdapter;
    if (!adapter) return; // Standalone commands use the module without an HTTP server.
    const server: HttpServer = adapter.getHttpServer();
    const io: LiveBoardServer = new Server(server, {
      serveClient: false,
      cors: { origin: WEB_ORIGIN, credentials: true },
      allowRequest: (request, done) => done(null, !request.headers.origin || request.headers.origin === WEB_ORIGIN),
    });
    io.use((socket, next) => {
      void this.authorize(socket.handshake.headers).then((airport) => {
        socket.data.airportId = airport.id;
        next();
      }).catch(() => next(new Error("Sign in to view the live board")));
    });
    io.on("connection", (socket) => {
      void socket.join(this.room(socket.data.airportId));
    });
    this.io = io;
  }

  movementChanged(airportId: string): void {
    const io = this.io;
    if (!io) return;
    void this.notify(io, airportId).catch(() => this.logger.warn("Could not notify the live board"));
  }

  onModuleDestroy(): void {
    this.io?.disconnectSockets(true);
    this.io?.engine.close();
  }

  private async notify(io: LiveBoardServer, airportId: string): Promise<void> {
    const sockets = await io.in(this.room(airportId)).fetchSockets();
    await Promise.all(sockets.map(async (socket) => {
      // A session can expire, switch Airports, or lose its role after connecting.
      const airport = await this.authorize(socket.handshake.headers).catch(() => null);
      if (airport?.id === airportId) socket.emit(MOVEMENTS_CHANGED);
      else socket.disconnect(true);
    }));
  }

  private async authorize(headers: IncomingHttpHeaders): Promise<ActiveAirport> {
    const session = await this.auth.instance.api.getSession({
      headers: fromNodeHeaders(headers),
      query: { disableCookieCache: true },
    });
    if (!session) throw new UnauthorizedException();

    // Pass the verified session through the same Airport membership check as REST requests.
    const request: SessionRequest & { activeAirport?: ActiveAirport } = { session };
    await this.activeAirport.canActivate(new ExecutionContextHost([request]));
    const airport = request.activeAirport;
    if (!airport || !LIVE_BOARD_ROLES.some((role) => role === airport.role)) throw new ForbiddenException();
    return airport;
  }

  private room(airportId: string): string {
    return `airport:${airportId}`;
  }
}
