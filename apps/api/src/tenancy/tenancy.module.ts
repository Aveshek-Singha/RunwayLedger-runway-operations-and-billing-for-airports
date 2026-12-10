import { Global, Module } from "@nestjs/common";
import { ActiveAirportGuard } from "./active-airport.guard";
import { TenantDatabase } from "./tenant-database";

@Global()
@Module({
  providers: [TenantDatabase, ActiveAirportGuard],
  exports: [TenantDatabase, ActiveAirportGuard],
})
export class TenancyModule {}
