import { SUPER_ADMIN_ROLE } from "@runwayledger/contracts";
import { Roles } from "@thallesp/nestjs-better-auth";

export { AllowAnonymous, AuthService } from "@thallesp/nestjs-better-auth";
export { type Auth } from "./auth";
export { AuthModule } from "./auth.module";

/** What Better Auth's global guard attaches to each request: the session, or null if signed out. */
export type SessionRequest = {
  session?: {
    user: { id: string; role?: string | null };
    session: { activeOrganizationId?: string | null };
  } | null;
};

/**
 * Only a Super Admin (the system role) may call this route. It checks user.role alone, never an
 * Airport role, so an Airport Admin can never pass it.
 */
export const SuperAdminOnly = () => Roles([SUPER_ADMIN_ROLE]);
