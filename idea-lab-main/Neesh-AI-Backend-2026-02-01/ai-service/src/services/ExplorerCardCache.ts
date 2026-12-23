interface CacheEntry<T> {
  value: T;
  expiresAtMs: number;
}

const DEFAULT_TTL_MS = 60 * 1000;

export class ExplorerCardCache {
  private static cache = new Map<string, CacheEntry<any>>();

  public static get<T>(explorerId: string, nowMs: number = Date.now()): T | null {
    const entry = this.cache.get(explorerId);
    if (!entry) return null;
    if (nowMs >= entry.expiresAtMs) {
      this.cache.delete(explorerId);
      return null;
    }
    return entry.value as T;
  }

  public static set<T>(
    explorerId: string,
    value: T,
    nowMs: number = Date.now(),
    ttlMs: number = DEFAULT_TTL_MS
  ): void {
    this.cache.set(explorerId, {
      value,
      expiresAtMs: nowMs + ttlMs,
    });
  }

  public static invalidate(explorerId: string): void {
    this.cache.delete(explorerId);
  }

  public static clearAll(): void {
    this.cache.clear();
  }
}
