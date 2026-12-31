/** Call the dashboard API with the session cookie. Throws the server's message on failure. */
export async function dash<T = any>(path: string, method = "GET", body?: unknown): Promise<T> {
  const res = await fetch(`/dash${path}`, {
    method,
    credentials: "same-origin",
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error ?? `Request failed (${res.status})`) as Error & { status: number };
    err.status = res.status;
    throw err;
  }
  return data as T;
}

export const naira = (s: string | null | undefined) =>
  s == null ? "—" : `₦${Number(s).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
