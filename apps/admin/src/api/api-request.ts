export interface ApiEnvelope<T> {
  data?: T;
  error?: { code?: string; message?: string; issues?: Array<{ field: string; message: string }> };
}

export async function apiRequest<T>(path: string, method = "GET", body?: unknown, init?: { signal?: AbortSignal }): Promise<T> {
  const request: RequestInit = {
    method,
    credentials: "same-origin",
    ...(body !== undefined ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
    ...(init?.signal ? { signal: init.signal } : {}),
  };
  const response = await fetch(path, request);
  const text = await response.text();
  let result: ApiEnvelope<T> = {};
  if (text) {
    try {
      result = JSON.parse(text) as ApiEnvelope<T>;
    } catch {
      // Non-JSON body (e.g. a proxy error page); fall back to the status message.
    }
  }
  if (!response.ok || result.data === undefined) {
    const issueText = result.error?.issues?.map((issue) => issue.message).join(" · ");
    throw new Error(issueText || result.error?.message || `Die Anfrage ist fehlgeschlagen (HTTP ${response.status}).`);
  }
  return result.data;
}
