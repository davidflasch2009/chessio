import type { Analyzer, SearchLimits, SearchResult } from '../core/analysis'
import { goCommand, SearchCollector } from './uci'

const ENGINE_URL = `${import.meta.env.BASE_URL}engine/stockfish-19-lite-single.js`
const START_TIMEOUT_MS = 20_000
/** Ohne Zeitlimit darf eine Suche höchstens so lange dauern. */
const SEARCH_TIMEOUT_MS = 20_000
/** Spielraum über `movetime` hinaus, bevor die Engine als ausgefallen gilt. */
const GRACE_MS = 4000

export class EngineError extends Error {}

/** Stockfish im Web Worker. Suchen laufen nacheinander, nach einem Ausfall startet er neu. */
export class StockfishEngine implements Analyzer {
  private worker: Worker | null = null
  private ready: Promise<void> | null = null
  private queue: Promise<unknown> = Promise.resolve()
  private onLine: (line: string) => void = () => undefined
  private onFail: (error: Error) => void = () => undefined

  /** Lädt die Engine im Voraus, damit der erste Zug nicht warten muss. */
  warmUp(): void {
    this.start().catch(() => undefined)
  }

  analyse(fen: string, limits: SearchLimits): Promise<SearchResult> {
    const job = this.queue.then(() => this.search(fen, limits))
    this.queue = job.catch(() => undefined)
    return job
  }

  private start(): Promise<void> {
    this.ready ??= new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => fail(new EngineError('Engine startet nicht')), START_TIMEOUT_MS)
      const fail = (error: Error) => {
        clearTimeout(timer)
        this.stop()
        reject(error)
      }
      this.onFail = fail
      this.onLine = (line) => {
        if (line !== 'readyok') return
        clearTimeout(timer)
        resolve()
      }
      try {
        const worker = new Worker(ENGINE_URL)
        worker.onmessage = (event: MessageEvent<unknown>) => {
          if (typeof event.data === 'string') for (const line of event.data.split('\n')) this.onLine(line)
        }
        worker.onerror = () => this.onFail(new EngineError('Engine ist abgestürzt'))
        this.worker = worker
        worker.postMessage('uci')
        worker.postMessage('setoption name Hash value 16')
        worker.postMessage('isready')
      } catch (error) {
        fail(error instanceof Error ? error : new EngineError('Kein Web Worker'))
      }
    })
    return this.ready
  }

  private stop(): void {
    this.worker?.terminate()
    this.worker = null
    this.ready = null
  }

  private async search(fen: string, limits: SearchLimits): Promise<SearchResult> {
    await this.start()
    const worker = this.worker
    if (!worker) throw new EngineError('Engine fehlt')
    const collector = new SearchCollector()
    return new Promise((resolve, reject) => {
      const limit = limits.movetime ? limits.movetime + GRACE_MS : SEARCH_TIMEOUT_MS
      const fail = (error: Error) => {
        clearTimeout(timer)
        this.stop()
        reject(error)
      }
      const timer = setTimeout(() => fail(new EngineError('Engine antwortet nicht')), limit)
      this.onFail = fail
      this.onLine = (line) => {
        if (line.startsWith('bestmove')) {
          clearTimeout(timer)
          resolve(collector.result())
        } else collector.add(line)
      }
      worker.postMessage(`setoption name MultiPV value ${limits.multiPv ?? 1}`)
      worker.postMessage(`position fen ${fen}`)
      worker.postMessage(goCommand(limits))
    })
  }
}
