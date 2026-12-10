import { SUPER_ADMIN_ROLE } from "@runwayledger/contracts";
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
 * Airport roles (ADR-0002) as organization member roles. Only Airport Admin may manage the
 * Airport's members and invitations; what the other roles may do in RunwayLedger itself is
 * enforced by our own role guard (#3), not by these Better Auth permissions.
 */
const airportAc = createAccessControl(airportAccess.defaultStatements);
const airportStaff = airportAc.newRole(airportAccess.memberAc.statements);
const airportRoles = {
  airport_admin: airportAc.newRole(airportAccess.ownerAc.statements),
  atc: airportStaff,
  finance: airportStaff,
  management: airportStaff,
  operator: airportStaff,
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
    // Rate limiting of sign-in through Upstash arrives with the public demo (#21).
    rateLimit: { enabled: false },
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
        creatorRole: "airport_admin",
        // Airports are created by a Super Admin through our own endpoint, never by members.
        allowUserToCreateOrganization: false,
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
