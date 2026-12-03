// A minimal repository contract; adapters implement it per storage engine.
export interface Repository<T extends { id: string }> {
  get(id: string): Promise<T | null>;
  list(filter?: Partial<T>): Promise<T[]>;
  put(item: T): Promise<T>;
  remove(id: string): Promise<void>;
}
