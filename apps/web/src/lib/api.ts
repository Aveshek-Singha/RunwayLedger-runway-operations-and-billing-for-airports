import { apiUrl } from "./api-status";

export type ApiResult<T> = { ok: true; data: T } | { ok: false; status: number; message: string };

/** Calls one of RunwayLedger's own API routes as the signed-in user. */
export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<ApiResult<T>> {
  const response = await fetch(apiUrl(path), {
    method: init.method ?? "GET",
    credentials: "include",
    headers: init.body === undefined ? undefined : { "Content-Type": "application/json" },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    cache: "no-store",
  });
  const body: unknown = await response.json().catch(() => null);
  if (response.ok) return { ok: true, data: body as T };
  return { ok: false, status: response.status, message: errorMessage(body, response.status) };
}

/** One line naming each broken rule, from a shared contracts schema's failed parse. */
export function issueMessages(issues: readonly { message: string }[]): string {
  return issues.map((issue) => issue.message).join("; ");
}

/** The API's error bodies name the broken rule; validation errors list each field. */
export function errorMessage(body: unknown, status: number): string {
  if (body && typeof body === "object") {
    const { message, issues } = body as { message?: unknown; issues?: { path: string; message: string }[] };
    if (Array.isArray(issues) && issues.length > 0) {
      return issues.map((issue) => (issue.path ? `${issue.path}: ${issue.message}` : issue.message)).join("; ");
    }
    if (typeof message === "string") return message;
  }
  return `Request failed (${status})`;
}
