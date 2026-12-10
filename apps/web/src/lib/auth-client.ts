"use client";

import { adminClient, organizationClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import { apiUrl } from "./api-status";

/**
 * Better Auth's client, talking to the API's /api/auth (ADR-0002). Session cookies are shared with
 * the API through the common parent domain (ADR-0003), so every request includes credentials.
 * Better Auth calls an Airport an "organization".
 */
export const authClient = createAuthClient({
  baseURL: apiUrl("/api/auth"),
  fetchOptions: { credentials: "include" },
  plugins: [organizationClient(), adminClient()],
});
