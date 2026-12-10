import { z } from "zod";

export const RUNWAY_STATUSES = ["open", "closed", "maintenance"] as const;
export type RunwayStatus = (typeof RUNWAY_STATUSES)[number];

export const createRunwaySchema = z.object({
  designator: z.string().trim().toUpperCase().max(16)
    .regex(/^[A-Z0-9]+(?:[/-][A-Z0-9]+)*$/, "Enter a runway designator such as 09L/27R"),
  status: z.enum(RUNWAY_STATUSES),
});
export type CreateRunwayInput = z.infer<typeof createRunwaySchema>;

export const changeRunwayStatusSchema = createRunwaySchema.pick({ status: true });
export type ChangeRunwayStatusInput = z.infer<typeof changeRunwayStatusSchema>;

export const runwayStatusAtSchema = z.iso.datetime({ offset: true })
  .transform((value) => new Date(value));
export const includeRetiredRunwaysSchema = z.enum(["true", "false"]).default("false")
  .transform((value) => value === "true");

export type RunwayStatusChange = {
  status: RunwayStatus;
  changedAt: string;
};

export type Runway = {
  id: string;
  designator: string;
  status: RunwayStatus;
  statusChangedAt: string;
  retiredAt: string | null;
};

export type AuditEntry = {
  id: string;
  actorId: string;
  actorName: string;
  action: "create" | "change" | "retire";
  resourceType: string;
  resourceId: string;
  before: unknown;
  after: unknown;
  occurredAt: string;
};
