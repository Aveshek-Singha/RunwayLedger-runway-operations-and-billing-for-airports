import { Controller, Get, ServiceUnavailableException } from "@nestjs/common";
import { AllowAnonymous } from "../auth";
import { PrismaService } from "../prisma/prisma.service";

/** Public: Render's health check and the web app's "Waking up the demo…" check call it signed out. */
@AllowAnonymous()
@Controller("health")
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  /** Liveness: the process is up. Render's health check points here, so it never touches the database. */
  @Get()
  live(): { status: "ok" } {
    return { status: "ok" };
  }

  /** Readiness: the database answers. */
  @Get("ready")
  async ready(): Promise<{ status: "ok"; database: "ok" }> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      throw new ServiceUnavailableException({ status: "error", database: "unreachable" });
    }
    return { status: "ok", database: "ok" };
  }
}
