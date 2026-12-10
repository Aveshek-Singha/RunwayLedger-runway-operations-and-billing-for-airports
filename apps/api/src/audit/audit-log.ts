import { createParamDecorator, type ExecutionContext, UnauthorizedException } from "@nestjs/common";
import type { AuditEntry } from "@runwayledger/contracts";
import type { SessionRequest } from "../auth";
import { Prisma } from "../generated/prisma/client";

export const AuditActorId = createParamDecorator((_data: unknown, context: ExecutionContext): string => {
  const actorId = context.switchToHttp().getRequest<SessionRequest>().session?.user.id;
  if (!actorId) throw new UnauthorizedException();
  return actorId;
});

type AuditChange = Pick<AuditEntry, "actorId" | "action" | "resourceType" | "resourceId"> & {
  airportId: string | null;
  before: Prisma.InputJsonObject | null;
  after: Prisma.InputJsonObject;
  occurredAt: Date;
};

/** Use the transaction that changes the record. Global entries have no Airport. */
export async function recordAuditEntry(tx: Prisma.TransactionClient, change: AuditChange): Promise<void> {
  const actor = await tx.user.findUniqueOrThrow({ where: { id: change.actorId }, select: { name: true } });
  await tx.auditEntry.create({
    data: { ...change, actorName: actor.name, before: change.before ?? Prisma.DbNull },
  });
}

export async function listAuditEntries(
  db: Pick<Prisma.TransactionClient, "auditEntry">,
  where: { airportId: string | null; resourceType?: string },
): Promise<AuditEntry[]> {
  const entries = await db.auditEntry.findMany({
    where,
    omit: { airportId: true },
    orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
  });
  return entries.map((entry) => ({ ...entry, occurredAt: entry.occurredAt.toISOString() }));
}
