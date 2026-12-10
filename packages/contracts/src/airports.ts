import { z } from "zod";

function isIanaTimezone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

const upperCode = (length: number, what: string) =>
  z
    .string()
    .trim()
    .toUpperCase()
    .regex(new RegExp(`^[A-Z]{${length}}$`), `${what} must be ${length} letters`);

/** Super Admin creates an Airport. */
export const createAirportSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(120),
  icaoCode: upperCode(4, "ICAO code"),
  iataCode: upperCode(3, "IATA code"),
  timezone: z.string().trim().refine(isIanaTimezone, "Timezone must be an IANA name such as Asia/Dhaka"),
  baseCurrency: upperCode(3, "Base currency"),
  /** VAT rate in basis points: 1500 is 15%. Integers keep money maths exact. */
  vatRateBasisPoints: z.number().int().min(0).max(10_000),
});
export type CreateAirportInput = z.infer<typeof createAirportSchema>;

/**
 * Super Admin adds an Airport Admin. A new user needs a password; an existing user (found by email)
 * is added to the Airport as they are, and their password is left alone.
 */
export const addAirportAdminSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(120),
  email: z.email().trim().toLowerCase(),
  password: z.string().min(8, "Password must be at least 8 characters").max(128).optional(),
});
export type AddAirportAdminInput = z.infer<typeof addAirportAdminSchema>;

/** An Airport as the API returns it. */
export type Airport = {
  id: string;
  name: string;
  icaoCode: string;
  iataCode: string;
  timezone: string;
  baseCurrency: string;
  vatRateBasisPoints: number;
  createdAt: string;
};

/**
 * Roles a user can hold at one Airport (organization member roles, ADR-0002). The Operator portal
 * role (ADR-0004) is out of scope for the MVP and arrives with the portal.
 */
export const AIRPORT_ROLES = ["airport_admin", "atc", "finance", "management"] as const;
export type AirportRole = (typeof AIRPORT_ROLES)[number];
export const AIRPORT_ADMIN_ROLE = "airport_admin" satisfies AirportRole;

export function isAirportRole(value: string): value is AirportRole {
  return (AIRPORT_ROLES as readonly string[]).includes(value);
}

export const addAirportMemberSchema = addAirportAdminSchema.extend({ role: z.enum(AIRPORT_ROLES) });
export type AddAirportMemberInput = z.infer<typeof addAirportMemberSchema>;

export const changeAirportMemberRoleSchema = addAirportMemberSchema.pick({ role: true });
export type ChangeAirportMemberRoleInput = z.infer<typeof changeAirportMemberRoleSchema>;

/** The one system role (Better Auth admin plugin), never mixed with Airport roles. */
export const SUPER_ADMIN_ROLE = "super_admin";

export type AirportMember = {
  userId: string;
  name: string;
  email: string;
  role: AirportRole;
};
