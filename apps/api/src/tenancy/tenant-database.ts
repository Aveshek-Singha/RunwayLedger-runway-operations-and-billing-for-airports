import { Injectable } from "@nestjs/common";
import type { Prisma } from "../generated/prisma/client";
import { INVOICE_PRICING_QUEUE } from "../invoices/pricing-queue";
import { PrismaService } from "../prisma/prisma.service";

/** The Postgres role per-Airport queries run as; row-level security always applies to it. */
const TENANT_ROLE = "runwayledger_app";

/** A Prisma transaction in which Postgres shows only one Airport's rows. */
export type TenantTransaction = Prisma.TransactionClient;

/**
 * The only way the API reads or writes per-Airport data (ADR-0006). Each call opens a transaction,
 * switches to the tenant role and sets `app.airport_id`, so row-level security hides every other
 * Airport's rows, even from a query that forgets to filter or is handed another Airport's ID.
 * `app.invoice_pricing_queue` names the queue the pricing worker reads, so row-level security
 * lets a tenant transaction enqueue a pricing job and nothing else.
 * All settings are LOCAL: they end with the transaction and never leak to a pooled connection.
 */
@Injectable()
export class TenantDatabase {
  constructor(private readonly prisma: PrismaService) {}

  run<T>(airportId: string, work: (tx: TenantTransaction) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(`SET LOCAL ROLE ${TENANT_ROLE}`);
      await tx.$queryRaw`SELECT set_config('app.airport_id', ${airportId}, true)`;
      await tx.$queryRaw`SELECT set_config('app.invoice_pricing_queue', ${INVOICE_PRICING_QUEUE}, true)`;
      return work(tx);
    });
  }
}
