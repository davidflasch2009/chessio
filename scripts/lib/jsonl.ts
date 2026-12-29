import { appendFileSync, existsSync, readFileSync } from 'node:fs'

/** Zwischenspeicher mit einer JSON-Zeile pro Eintrag. Übersteht einen Abbruch mitten im Schreiben. */
export class JsonlCache<T extends object> {
  private readonly entries = new Map<string, T>()

  constructor(
    private readonly path: string,
    private readonly keyOf: (entry: T) => string,
  ) {
    if (!existsSync(path)) return
    const text = readFileSync(path, 'utf8')
    for (const line of text.split('\n')) {
      if (!line) continue
      try {
        const entry = JSON.parse(line) as T
        this.entries.set(keyOf(entry), entry)
      } catch {
        console.warn(`Unvollständige Zeile in ${path} übersprungen`)
      }
    }
    if (text && !text.endsWith('\n')) appendFileSync(path, '\n')
  }

  get(key: string): T | undefined {
    return this.entries.get(key)
  }

  add(entry: T): void {
    this.entries.set(this.keyOf(entry), entry)
    appendFileSync(this.path, JSON.stringify(entry) + '\n')
  }

  get size(): number {
    return this.entries.size
  }

  values(): T[] {
    return [...this.entries.values()]
  }
}
