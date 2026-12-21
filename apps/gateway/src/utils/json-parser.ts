export function parseJsonObject<T>(raw: unknown, fallback: T): T {
  if (raw === null || raw === undefined) {
    return fallback;
  }
  if (typeof raw === "string") {
    return JSON.parse(raw) as T;
  }
  return raw as T;
}
