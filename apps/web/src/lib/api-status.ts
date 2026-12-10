export type ApiStatus = "checking" | "waking" | "up";

/**
 * What the UI should say after one health check. The API sleeps on Render's free plan and takes
 * about a minute to wake, so a failed or non-OK answer means "waking", not "down".
 */
export function statusAfterCheck(response: { ok: boolean } | Error): ApiStatus {
  if (response instanceof Error) return "waking";
  return response.ok ? "up" : "waking";
}

export function apiUrl(path: string, base = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000"): string {
  return new URL(path, base).toString();
}
