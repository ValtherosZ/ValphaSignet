class TTLCache<T> {
  private store = new Map<string, { value: T; expires: number }>()

  get(key: string): T | undefined {
    const entry = this.store.get(key)
    if (!entry) return undefined
    if (Date.now() > entry.expires) {
      this.store.delete(key)
      return undefined
    }
    return entry.value
  }

  set(key: string, value: T, ttlMs: number) {
    this.store.set(key, { value, expires: Date.now() + ttlMs })
  }

  has(key: string): boolean {
    return this.get(key) !== undefined
  }

  delete(key: string) {
    this.store.delete(key)
  }

  clear() {
    this.store.clear()
  }
}

export const priceCache = new TTLCache<number>()
export const fundamentalsCache = new TTLCache<Record<string, any>>()

export const PRICE_TTL = 5 * 60 * 1000
export const FUNDAMENTALS_TTL = 60 * 60 * 1000
