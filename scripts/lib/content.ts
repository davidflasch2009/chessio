import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { Chess } from 'chess.js'
import { CHAPTERS } from '../../content/chapters'
import { posKey, START_FEN, type PosKey } from '../../src/core/chess'
import { CLAIM_TYPES, type Claim, type ClaimType } from '../../src/core/course'
import type { Arrow } from '../../src/core/explain'
import { ROOT_FEN } from './tree'

/**
 * Liest die Erklärungen aus content/<kapitel>/*.txt. Aufbau eines Blocks:
 *
 *   ## Nf6 | Ng5          Zugfolge nach 3.Bc4, dann der Kurszug
 *   S: kurzer Text        höchstens 160 Zeichen
 *   M: mehr dazu          2 bis 5 Sätze
 *   P: g5f7 c4f7          Pfeile
 *   F: f7                 markierte Felder (optional)
 *   C: attacks g5 f7; forks f7 d8 h8 @ -- Nxf7
 *   X Bb3: Text           Text zu einem typischen Fehler
 *   XP Bb3: d5b3          Pfeile dazu
 *   XC Bb3: attacks ...   Aussagen dazu, Grundlage ist die Stellung nach dem Fehler
 *   Z: Plan               nur am Ende einer Variante
 *   ZP: f1e1              Pfeile zum Plan
 *
 * Aussagen gelten nach dem Kurszug. `@ -- Nxf7` spielt danach weitere Züge, `--` heißt aussetzen.
 * `@vor` meint die Stellung vor dem Kurszug, auch mit folgenden Zügen.
 */
export interface MistakeContent {
  text: string
  arrows: Arrow[]
  claims: Claim[]
}

export interface MoveContent {
  file: string
  path: string[]
  san: string
  key: PosKey
  short: string
  more: string
  arrows: Arrow[]
  squares: string[]
  claims: Claim[]
  mistakes: Map<string, MistakeContent>
  plan: string
  planArrows: Arrow[]
  line: number
}

export function parseArrows(text: string): Arrow[] {
  return text
    .split(/\s+/)
    .filter(Boolean)
    .map((a) => {
      if (!/^[a-h][1-8][a-h][1-8]$/.test(a)) throw new Error(`Kein Pfeil: ${a}`)
      return { from: a.slice(0, 2), to: a.slice(2, 4) }
    })
}

function parseClaims(text: string, san: string): Claim[] {
  return text
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const match = part.match(/^([^@]+?)\s*(?:@(vor)?\s*(.*))?$/)
      if (!match) throw new Error(`Aussage unlesbar: ${part}`)
      const [type, ...args] = match[1]!.trim().split(/\s+/)
      if (!CLAIM_TYPES.includes(type as ClaimType)) throw new Error(`Unbekannte Art: ${type}`)
      const extra = match[3]?.split(/\s+/).filter(Boolean) ?? []
      return { type: type as ClaimType, args, on: match[2] ? extra : [san, ...extra] }
    })
}

export function parseContent(file: string, text: string, startFen = ROOT_FEN): MoveContent[] {
  const blocks: MoveContent[] = []
  let block: MoveContent | null = null
  for (const [i, raw] of text.split('\n').entries()) {
    const line = raw.trim()
    if (!line || line.startsWith('//')) continue
    try {
      if (line.startsWith('## ')) {
        const [path = '', written = ''] = line.slice(3).split('|').map((p) => p.trim())
        const chess = new Chess(startFen)
        const moves = path.split(/\s+/).filter(Boolean)
        for (const move of moves) chess.move(move)
        const key = posKey(chess.fen())
        const { san } = chess.move(written)
        block = {
          file,
          path: moves,
          san,
          key,
          short: '',
          more: '',
          arrows: [],
          squares: [],
          claims: [],
          mistakes: new Map(),
          plan: '',
          planArrows: [],
          line: i + 1,
        }
        blocks.push(block)
        continue
      }
      const match = line.match(/^(S|M|P|F|C|Z|ZP|X|XP|XC)(?:\s+(\S+))?:\s*(.*)$/)
      if (!match || !block) throw new Error(`Zeile nicht erkannt: ${line.slice(0, 60)}`)
      const [, tag, arg, value = ''] = match
      if (tag === 'S') block.short = value
      else if (tag === 'M') block.more = value
      else if (tag === 'P') block.arrows = parseArrows(value)
      else if (tag === 'F') block.squares = value.split(/\s+/).filter(Boolean)
      else if (tag === 'C') block.claims.push(...parseClaims(value, block.san))
      else if (tag === 'Z') block.plan = value
      else if (tag === 'ZP') block.planArrows = parseArrows(value)
      else {
        if (!arg) throw new Error('Bei X fehlt der Zug')
        const mistake: MistakeContent = block.mistakes.get(arg) ?? { text: '', arrows: [], claims: [] }
        if (tag === 'X') mistake.text = value
        else if (tag === 'XP') mistake.arrows = parseArrows(value)
        else mistake.claims.push(...parseClaims(value, arg))
        block.mistakes.set(arg, mistake)
      }
    } catch (error) {
      throw new Error(`${file}:${i + 1}: ${(error as Error).message}`, { cause: error })
    }
  }
  return blocks
}

export type ContentMap = Map<PosKey, MoveContent>

function toMap(blocks: MoveContent[]): ContentMap {
  const map: ContentMap = new Map()
  for (const block of blocks) {
    if (map.has(block.key)) {
      const old = map.get(block.key)!
      throw new Error(`${block.file}:${block.line}: Stellung schon erklärt in ${old.file}:${old.line}`)
    }
    map.set(block.key, block)
  }
  return map
}

/** Liest alle Texte, mit `only` bloß eine Datei. Dann stören halbfertige Dateien daneben nicht. */
export function loadContent(only?: string): { start: ContentMap; chapters: Map<string, ContentMap> } {
  const read = (id: string, startFen?: string): MoveContent[] => {
    const dir = `content/${id}`
    if (!existsSync(dir)) return []
    return readdirSync(dir)
      .filter((name) => name.endsWith('.txt') && (!only || `${dir}/${name}` === only))
      .sort()
      .flatMap((name) => parseContent(`${dir}/${name}`, readFileSync(`${dir}/${name}`, 'utf8'), startFen))
  }
  return {
    start: toMap(read('start', START_FEN)),
    chapters: new Map(CHAPTERS.map((c) => [c.id, toMap(read(c.id))])),
  }
}
