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

const clockTime = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const closingTime = /^(?:(?:[01]\d|2[0-3]):[0-5]\d|24:00)$/;

const operatingWindowSchema = z.object({
  weekday: z.number().int().min(1).max(7), // ISO weekday: Monday is 1.
  opensAt: z.string().regex(clockTime, "Opening time must be HH:mm"),
  closesAt: z.string().regex(closingTime, "Closing time must be HH:mm or 24:00"),
});

export type OperatingWindow = z.infer<typeof operatingWindowSchema>;

export const setOperatingHoursSchema = z.object({ windows: z.array(operatingWindowSchema) })
  .transform(({ windows }) => ({
    windows: [...windows].sort((a, b) => a.weekday - b.weekday || a.opensAt.localeCompare(b.opensAt)),
  }))
  .superRefine(({ windows }, context) => {
    for (const [index, window] of windows.entries()) {
      const previous = windows[index - 1];
      if (window.closesAt <= window.opensAt) {
        context.addIssue({ code: "custom", path: ["windows", index], message: "Split overnight hours at midnight" });
      }
      if (previous?.weekday === window.weekday && previous.closesAt > window.opensAt) {
        context.addIssue({ code: "custom", path: ["windows", index], message: "Operating hours must not overlap" });
      }
    }
  });

export type SetOperatingHoursInput = z.infer<typeof setOperatingHoursSchema>;

export type OperatingHours = {
  timezone: string;
  /** Null until configured. An empty schedule means closed all week. */
  windows: OperatingWindow[] | null;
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
