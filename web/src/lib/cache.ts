interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

class MemoryLRUCache<T> {
  private store = new Map<string, CacheEntry<T>>();
  constructor(private readonly maxEntries: number) {}

  get(key: string): T | undefined {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return undefined;
    }
    // refresh LRU order
    this.store.delete(key);
    this.store.set(key, entry);
    return entry.value;
  }

  set(key: string, value: T, ttlMs: number): void {
    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
      }
    }
    this.store.set(key, { value, expiresAt: Date.now() + ttlMs });
  }

  delete(key: string): void {
    this.store.delete(key);
  }
}

const globalForCache = globalThis as unknown as {
  __zhiVerifyCaches?: {
    search: MemoryLRUCache<unknown>;
    hot: MemoryLRUCache<unknown>;
    report: MemoryLRUCache<unknown>;
  };
};

if (!globalForCache.__zhiVerifyCaches) {
  globalForCache.__zhiVerifyCaches = {
    search: new MemoryLRUCache<unknown>(200),
    hot: new MemoryLRUCache<unknown>(10),
    report: new MemoryLRUCache<unknown>(60),
  };
}

export const searchCache = globalForCache.__zhiVerifyCaches.search;
export const hotCache = globalForCache.__zhiVerifyCaches.hot;
export const reportCache = globalForCache.__zhiVerifyCaches.report;
