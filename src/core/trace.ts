import { Chess } from 'chess.js'
import { posKey, sideToMove, START_FEN, tryMove, type PosKey } from './chess'
import type { CourseIndex, CourseNode, Reply } from './course'
import { bareSan } from './grading'

export interface Deviation {
  by: 'me' | 'opponent'
  /** Halbzug, an dem abgewichen wurde (0 ist der erste Zug). */
  ply: number
  fen: string
  key: PosKey
  played: string
  /** Erwarteter Kurszug, wenn der Spieler selbst abgewichen ist. Hauptkapitel zuerst. */
  expected: { chapterId: string; node: CourseNode } | null
}

export interface Trace {
  /** Wurde die Grundstellung des Kurses erreicht (Italienisch)? */
  reachedCourse: boolean
  /** Letzter eigener Zug nach Kurs, als Zugnummer. 0 heißt: keiner. */
  lastCourseMove: number
  deviation: Deviation | null
  /** Der Kurs war zu Ende, ohne dass jemand abgewichen ist. */
  completed: boolean
  /** Kapitel, zu denen die Partie am Ende noch passt. */
  chapters: string[]
  /** Eigene Kursstellungen, die richtig gespielt wurden. */
  correct: { key: PosKey; chapters: string[] }[]
}

/** Endet die Suche nach der Grundstellung über eine andere Zugfolge nach so vielen Halbzügen. */
const TRANSPOSITION_PLIES = 12

/**
 * Verfolgt eine Partie durch den Kurs. Mit `strict` zählt schon die Reihenfolge der ersten Züge,
 * sonst reicht es, dass die Grundstellung über eine beliebige Zugfolge entsteht.
 */
export function traceGame(index: CourseIndex, sans: readonly string[], options: { strict: boolean }): Trace {
  const { course } = index
  const chess = new Chess(START_FEN)
  const trace: Trace = {
    reachedCourse: false,
    lastCourseMove: 0,
    deviation: null,
    completed: false,
    chapters: course.chapters.map((c) => c.id),
    correct: [],
  }

  const rootPly = options.strict ? -1 : findRoot(index, sans)
  let ply = 0
  if (rootPly >= 0) {
    for (; ply < rootPly; ply++) chess.move(sans[ply]!)
    trace.reachedCourse = true
    trace.lastCourseMove = Math.ceil(rootPly / 2)
  } else {
    for (; ply < course.startMoves.length; ply++) {
      const played = sans[ply]
      if (!played) return trace
      const fen = chess.fen()
      const key = posKey(fen)
      const mine = sideToMove(key) === course.side
      const node = course.startNodes[key]
      if (bareSan(played) !== bareSan(course.startMoves[ply]!)) {
        const expected = mine && node?.move ? { chapterId: course.chapters[0]!.id, node } : null
        trace.deviation = { by: mine ? 'me' : 'opponent', ply, fen, key, played, expected }
        return trace
      }
      chess.move(played)
      if (mine) {
        trace.lastCourseMove = Math.floor(ply / 2) + 1
        trace.correct.push({ key, chapters: [course.chapters[0]!.id] })
      }
    }
    trace.reachedCourse = true
  }

  let active = course.chapters
  for (; ply < sans.length; ply++) {
    const played = sans[ply]!
    const fen = chess.fen()
    const key = posKey(fen)
    const mine = sideToMove(key) === course.side
    const here = active.filter((c) => c.nodes[key])
    if (!here.length) {
      trace.completed = true
      break
    }
    const move = tryMove(chess, played)
    if (!move) break
    const childKey = posKey(chess.fen())
    const next = mine
      ? here.filter((c) => bareSan(c.nodes[key]!.move?.san ?? '') === bareSan(move.san))
      : here.filter((c) => c.nodes[key]!.replies?.some((r) => r.san === move.san) || c.nodes[childKey])
    if (!next.length) {
      const expected = mine ? [...here].sort((a, b) => Number(a.bonus) - Number(b.bonus))[0]! : null
      trace.deviation = {
        by: mine ? 'me' : 'opponent',
        ply,
        fen,
        key,
        played: move.san,
        expected: expected ? { chapterId: expected.id, node: expected.nodes[key]! } : null,
      }
      break
    }
    active = next
    trace.chapters = next.map((c) => c.id)
    if (mine) {
      trace.lastCourseMove = Math.floor(ply / 2) + 1
      trace.correct.push({ key, chapters: trace.chapters })
    }
  }
  // Auch wenn die Partie genau am Kursende aufhört, ist der Kurs durchgespielt.
  if (!trace.deviation && trace.reachedCourse && !active.some((c) => c.nodes[posKey(chess.fen())])) {
    trace.completed = true
  }
  return trace
}

function findRoot(index: CourseIndex, sans: readonly string[]): number {
  const chess = new Chess(START_FEN)
  for (let ply = 0; ply <= Math.min(sans.length, TRANSPOSITION_PLIES); ply++) {
    if (posKey(chess.fen()) === index.rootKey) return ply
    const san = sans[ply]
    if (!san || !tryMove(chess, san)) return -1
  }
  return -1
}

/** Antworten aus den Kursdaten für den Bot, solange die Partie im Kurs ist. */
export function bookReplies(index: CourseIndex, sans: readonly string[]): Reply[] {
  const start = index.course.startMoves
  if (sans.length < start.length) {
    const onTrack = sans.every((san, i) => bareSan(san) === bareSan(start[i]!))
    return onTrack ? [{ san: start[sans.length]!, share: 1, games: 1 }] : []
  }
  const trace = traceGame(index, sans, { strict: true })
  if (trace.deviation) return []
  const chess = new Chess(START_FEN)
  for (const san of sans) chess.move(san)
  const key = posKey(chess.fen())
  const replies = new Map<string, Reply>()
  for (const id of trace.chapters) {
    for (const reply of index.chapter(id)?.nodes[key]?.replies ?? []) replies.set(reply.san, reply)
  }
  return [...replies.values()]
}
