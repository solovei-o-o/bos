// Only for values read from our own tables. Parse untrusted requests with the route's schema.
export function storedJson<T=unknown>(value: unknown, fallback: T): T {
  try { return JSON.parse(String(value)) as T; } catch { return fallback; }
}
export function storedStrings(value: unknown): string[] {
  const list=storedJson<unknown>(value,null);
  return Array.isArray(list) ? list.filter(item=>typeof item==='string') : [];
}
export function storedRecord(value: unknown): Record<string,unknown> {
  const data=storedJson<unknown>(value,null);
  return data && !Array.isArray(data) && typeof data==='object' ? data as Record<string,unknown> : {};
}
