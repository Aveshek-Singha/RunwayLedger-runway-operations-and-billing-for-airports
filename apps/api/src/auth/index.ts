import { SUPER_ADMIN_ROLE } from "@runwayledger/contracts";
import { Roles } from "@thallesp/nestjs-better-auth";

export { AllowAnonymous, AuthService, Session } from "@thallesp/nestjs-better-auth";
export type { UserSession } from "@thallesp/nestjs-better-auth";
export { AUTH_BASE_PATH, type Auth } from "./auth";
export { AuthModule } from "./auth.module";

/**
 * Only a Super Admin (the system role) may call this route. It checks user.role alone, never an
 * Airport role, so an Airport Admin can never pass it.
 */
export const SuperAdminOnly = () => Roles([SUPER_ADMIN_ROLE]);
