/** Sends JSON to a storage endpoint and throws an Error with a message for the user. */
export async function send<T>(method: "POST" | "PUT" | "DELETE", url: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error("The server could not be reached. Check your connection and try again.");
  }
  const result = (await response.json().catch(() => ({}))) as { error?: string };
  if (!response.ok) throw new Error(result.error ?? "Something went wrong. Try again.");
  return result as T;
}

export const messageOf = (error: unknown) => (error instanceof Error ? error.message : "Something went wrong.");

export const copyName = (name: string) => `Copy of ${name}`.slice(0, 80);
