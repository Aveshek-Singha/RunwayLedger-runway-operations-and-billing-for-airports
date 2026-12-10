import { SUPER_ADMIN_ROLE } from "@runwayledger/contracts";
import type { Auth } from "./auth";

/**
 * Creates a Super Admin. Called without request headers, Better Auth treats this as a trusted
 * server-side call, so it works before any Super Admin exists. Used by the create-super-admin
 * script and by tests.
 */
export async function createSuperAdmin(
  auth: Auth,
  input: { name: string; email: string; password: string },
): Promise<{ id: string; email: string }> {
  const { user } = await auth.api.createUser({ body: { ...input, role: SUPER_ADMIN_ROLE } });
  return { id: user.id, email: user.email };
}
