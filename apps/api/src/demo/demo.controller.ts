import { Controller, Get, Header, Req, Res } from "@nestjs/common";
import { AllowAnonymous } from "../auth";
import { loadEnv } from "../config/env";
import { demoRateLimiter } from "./demo-rate-limit";
import { PrismaService } from "../prisma/prisma.service";
import { demoAirportMetadata, demoAirports, demoRoles } from "./demo-airports";

@AllowAnonymous()
@Controller("demo")
export class DemoController {
  private readonly limit = demoRateLimiter(loadEnv()).demo;

  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @Header("Cache-Control", "no-store")
  async airports(
    @Req() request: Parameters<typeof this.limit>[0],
    @Res() response: Parameters<typeof this.limit>[1],
  ) {
    if (!await this.limit(request, response)) return;
    const provisioned = await this.prisma.organization.findMany({
      where: { metadata: demoAirportMetadata, id: { in: demoAirports.map(({ id }) => id) } },
      select: { id: true },
    });
    response.json({
      airports: demoAirports.filter(({ id }) => provisioned.some((airport) => airport.id === id))
        .map(({ iataCode, name }) => ({ iataCode, name, roles: demoRoles(iataCode) })),
    });
  }
}
