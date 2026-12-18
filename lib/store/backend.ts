/** Minimal storage interface. Keys look like "timers/<design>/<timer>.json". */
export interface StoreBackend {
  /** Returns null if the key does not exist and throws if the store cannot be reached. */
  read(key: string, options?: ReadOptions): Promise<unknown>;
  write(key: string, value: unknown): Promise<void>;
  remove(key: string): Promise<void>;
  /** Keys that start with the prefix, in no particular order. */
  list(prefix: string): Promise<string[]>;
}

export interface ReadOptions {
  /** Accepts a copy that is up to about a minute old, in return for a faster answer. */
  allowStale?: boolean;
  signal?: AbortSignal;
}
