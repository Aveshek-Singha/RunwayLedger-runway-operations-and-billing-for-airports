import { AIRPORT_ADMIN_ROLE, type AirportRole, SUPER_ADMIN_ROLE } from "@runwayledger/contracts";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { admin, organization } from "better-auth/plugins";
import { createAccessControl } from "better-auth/plugins/access";
import * as systemAccess from "better-auth/plugins/admin/access";
import * as airportAccess from "better-auth/plugins/organization/access";
import type { Env } from "../config/env";
import type { PrismaClient } from "../generated/prisma/client";

/** Better Auth's mount point on the API. The web app's auth client uses the same path. */
export const AUTH_BASE_PATH = "/api/auth";

/**
 * Airport roles (ADR-0002) as organization member roles. None of them gets Better Auth's own
 * organization-management permissions (rename, invite, add or remove members, change roles):
 * managing an Airport's users goes through RunwayLedger's API and its role guard (#3), so the rules
 * live in one place and every change can be audited. Members can still list and switch Airports.
 */
const airportAc = createAccessControl(airportAccess.defaultStatements);
const airportMember = airportAc.newRole(airportAccess.memberAc.statements);
const airportRoles: Record<AirportRole, typeof airportMember> = {
  airport_admin: airportMember,
  atc: airportMember,
  finance: airportMember,
  management: airportMember,
};

/** System roles (admin plugin). Only Super Admin may manage users across RunwayLedger. */
const systemAc = createAccessControl(systemAccess.defaultStatements);
const systemRoles = {
  [SUPER_ADMIN_ROLE]: systemAc.newRole(systemAccess.adminAc.statements),
  user: systemAc.newRole(systemAccess.userAc.statements),
};

export function createAuth(prisma: PrismaClient, env: Env) {
  return betterAuth({
    basePath: AUTH_BASE_PATH,
    baseURL: env.BETTER_AUTH_URL,
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: [env.WEB_ORIGIN],
    database: prismaAdapter(prisma, { provider: "postgresql" }),
    // Users are added by a Super Admin or an Airport Admin; nobody signs themselves up.
    emailAndPassword: { enabled: true, disableSignUp: true },
    advanced: {
      database: { generateId: "uuid" },
      ...(env.AUTH_COOKIE_DOMAIN
        ? { crossSubDomainCookies: { enabled: true, domain: env.AUTH_COOKIE_DOMAIN } }
        : {}),
    },
    // Better Auth's built-in rate limiting (in memory, on in production only) guards sign-in until
    // the Upstash-backed limits arrive with the public demo (#21).
    telemetry: { enabled: false },
    databaseHooks: {
      session: {
        create: {
          // Start each session in the user's first Airport, so a one-Airport user never has to pick.
          before: async (session) => {
            const membership = await prisma.member.findFirst({
              where: { userId: session.userId },
              orderBy: { createdAt: "asc" },
              select: { organizationId: true },
            });
            return { data: { ...session, activeOrganizationId: membership?.organizationId ?? null } };
          },
        },
      },
    },
    plugins: [
      admin({
        ac: systemAc,
        roles: systemRoles,
        adminRoles: [SUPER_ADMIN_ROLE],
        defaultRole: "user",
      }),
      organization({
        ac: airportAc,
        roles: airportRoles,
        creatorRole: AIRPORT_ADMIN_ROLE,
        // Airports are created by a Super Admin through our own endpoint, never by members, and are
        // retired rather than deleted.
        allowUserToCreateOrganization: false,
        disableOrganizationDeletion: true,
        schema: {
          organization: {
            additionalFields: {
              icaoCode: { type: "string", required: true, input: false },
              iataCode: { type: "string", required: true, input: false },
              timezone: { type: "string", required: true, input: false },
              baseCurrency: { type: "string", required: true, input: false },
              vatRateBasisPoints: { type: "number", required: true, input: false },
            },
          },
        },
      }),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;
