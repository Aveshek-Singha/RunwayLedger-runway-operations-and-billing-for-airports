import { createParamDecorator, type ExecutionContext, UnauthorizedException } from "@nestjs/common";
import type { AuditEntry } from "@runwayledger/contracts";
import type { SessionRequest } from "../auth";
import { Prisma } from "../generated/prisma/client";
import type { TenantTransaction } from "../tenancy";

export const AuditActorId = createParamDecorator((_data: unknown, context: ExecutionContext): string => {
  const actorId = context.switchToHttp().getRequest<SessionRequest>().session?.user.id;
  if (!actorId) throw new UnauthorizedException();
  return actorId;
});

type AuditChange = Pick<AuditEntry, "actorId" | "action" | "resourceType" | "resourceId"> & {
  airportId: string;
  before: Prisma.InputJsonObject | null;
  after: Prisma.InputJsonObject;
  occurredAt: Date;
};

/** Call inside the same Airport transaction that changes the record. */
export async function recordAuditEntry(tx: TenantTransaction, change: AuditChange): Promise<void> {
  const actor = await tx.user.findUniqueOrThrow({ where: { id: change.actorId }, select: { name: true } });
  await tx.auditEntry.create({
    data: { ...change, actorName: actor.name, before: change.before ?? Prisma.DbNull },
  });
}
