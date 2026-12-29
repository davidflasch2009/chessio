import { existsSync, readFileSync } from 'node:fs'
import { Chess } from 'chess.js'
import { posKey, sideToMove, START_FEN } from '../src/core/chess'
import type { Course, CourseMove } from '../src/core/course'
import { BLUE_MAX_LOSS, win } from '../src/core/score'
import { LIMITS, PATHS } from './config'
import { buildCourse } from './lib/build'
import { checkClaim } from './lib/claims'
import { loadContent } from './lib/content'
import { CachedEngine } from './lib/engine'
import { Explorer } from './lib/explorer'
import { lintText } from './lib/textlint'
import { lineKey, type ChapterTree } from './lib/tree'
import { uciLineToSan } from '../src/core/chess'
import { sentences } from '../src/core/texts'

/**
 * Prüft den Kurs (Bauplan 3.7). Mit --datei=content/ruhig/01.txt nur die Texte dieser Datei,
 * praktisch beim Schreiben. Ohne Angabe wird alles geprüft.
 */
const file = process.argv.find((a) => a.startsWith('--datei='))?.split('=')[1]
const only = file?.split('/')[1]
const content = loadContent(file)
const errors: string[] = []
const fail = (where: string, text: string) => errors.push(`${where}: ${text}`)

const explorer = new Explorer()
const engine = new CachedEngine(2)
try {
  const { course: fresh, trees, problems } = await buildCourse(explorer, engine, only, file)
  if (!only) problems.forEach((p) => errors.push(p))
  else problems.filter((p) => p.startsWith(`${file}:`)).forEach((p) => errors.push(p))
  if (!only) {
    if (!existsSync(PATHS.course)) fail(PATHS.course, 'fehlt, bitte npm run course:build')
    else if (readFileSync(PATHS.course, 'utf8') !== JSON.stringify(fresh) + '\n') {
      fail(PATHS.course, 'ist veraltet, bitte npm run course:build')
    }
  }
  if (!only || only === 'start') await checkStart(fresh)
  for (const chapter of fresh.chapters) {
    if (only && chapter.id !== only) continue
    await checkChapter(fresh, chapter.id, trees.get(chapter.id)!)
  }
} finally {
  engine.stop()
}

if (errors.length) {
  for (const error of errors) console.error(error)
  console.error(`\n${errors.length} Fehler im Kurs`)
  process.exitCode = 1
} else console.log('Kurs in Ordnung')

async function checkMove(where: string, fen: string, move: CourseMove, pv: string[]): Promise<void> {
  if (!move.short) {
    fail(where, 'Erklärung fehlt')
    return
  }
  if (move.short.length > 160) fail(where, `short hat ${move.short.length} Zeichen`)
  const count = sentences(move.more).length
  if (count < 2 || count > 5) fail(where, `more hat ${count} Sätze`)
  if (!move.arrows.length) fail(where, 'Pfeil fehlt')
  if (!move.claims.length) fail(where, 'Aussagen fehlen')
  for (const claim of move.claims) {
    const problem = await checkClaim(fen, claim, engine)
    if (problem) fail(where, `Aussage „${claim.type} ${claim.args.join(' ')}“ stimmt nicht: ${problem}`)
  }
  const line = [move.san, ...uciLineToSan(fen, pv).slice(1)]
  for (const text of [move.short, move.more]) {
    for (const problem of lintText(text, fen, line)) fail(where, problem)
  }
  const after = new Chess(fen)
  after.move(move.san)
  for (const arrow of move.arrows) checkArrow(where, arrow, [fen, after.fen()])
  for (const mistake of move.mistakes ?? []) {
    if (!mistake.text) fail(where, `Text zu ${mistake.san} fehlt`)
    if (mistake.text.length > 220) fail(where, `Text zu ${mistake.san} hat ${mistake.text.length} Zeichen`)
    const wrong = new Chess(fen)
    wrong.move(mistake.san)
    const wrongFen = wrong.fen()
    const sans = [mistake.san, ...uciLineToSan(wrongFen, mistake.line)]
    for (const problem of lintText(mistake.text, fen, sans)) fail(`${where} (X ${mistake.san})`, problem)
    const seen = [fen]
    const chess = new Chess(fen)
    for (const san of sans.slice(0, 4)) {
      chess.move(san)
      seen.push(chess.fen())
    }
    if (!mistake.arrows.length) fail(`${where} (X ${mistake.san})`, 'Pfeil fehlt')
    for (const arrow of mistake.arrows) checkArrow(`${where} (X ${mistake.san})`, arrow, seen)
    if (new RegExp(`(?<![\\p{L}\\d])${escape(move.san)}(?![\\p{L}\\d])`, 'u').test(mistake.text)) {
      fail(`${where} (X ${mistake.san})`, 'verrät den Kurszug')
    }
  }
}

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** Ein Pfeil muss bei einer Figur beginnen, die dort in einer der Stellungen steht. */
function checkArrow(where: string, arrow: { from: string; to: string }, fens: string[]): void {
  const starts = fens.some((fen) => new Chess(fen).get(arrow.from as 'a1'))
  if (!starts || arrow.from === arrow.to) fail(where, `Pfeil ${arrow.from}${arrow.to} beginnt bei keiner Figur`)
}

async function checkStart(course: Course): Promise<void> {
  const chess = new Chess(START_FEN)
  for (const san of course.startMoves) {
    const node = course.startNodes[posKey(chess.fen())]
    if (node?.move) await checkMove(`Anfang ${san}`, chess.fen(), node.move, [node.move.uci])
    chess.move(san)
  }
}

async function checkChapter(course: Course, id: string, tree: ChapterTree): Promise<void> {
  const chapter = course.chapters.find((c) => c.id === id)!
  if (!file && (!chapter.title || !chapter.intro)) fail(id, 'Titel oder Einleitung fehlt')
  const reached = new Set<string>()
  const texts = content.chapters.get(id)!
  /** Gehört die Stellung zur gerade geprüften Datei? */
  const selected = (key: string) => !file || texts.get(key)?.file === file

  // Jede Einheit am Brett nachspielen: legal, richtige Kurszüge, Ende nach eigenem Zug.
  for (const unit of chapter.units) {
    const chess = new Chess(START_FEN)
    for (const [i, san] of unit.moves.entries()) {
      const key = posKey(chess.fen())
      if (i >= course.startMoves.length) {
        reached.add(key)
        const node = chapter.nodes[key]
        if (!node) fail(unit.id, `Stellung vor ${san} fehlt`)
        else if (sideToMove(key) === course.side) {
          if (node.move?.san !== san) fail(unit.id, `Zug ${san} ist nicht der Kurszug ${node.move?.san}`)
        } else if (!node.replies?.some((r) => r.san === san)) fail(unit.id, `Antwort ${san} fehlt`)
      }
      try {
        chess.move(san)
      } catch {
        fail(unit.id, `illegaler Zug ${san}`)
        break
      }
    }
    if (unit.moves.length % 2 === (course.side === 'white' ? 0 : 1)) fail(unit.id, 'endet nicht nach eigenem Zug')
    const where = `${id}: ${unit.moves.slice(course.startMoves.length).join(' ')}`
    const leaf = new Chess(START_FEN)
    for (const san of unit.moves.slice(0, -1)) leaf.move(san)
    if (!selected(posKey(leaf.fen()))) continue
    if (!unit.plan.text || !unit.plan.arrows.length) fail(where, 'Plan (Z, ZP) fehlt')
    else {
      for (const problem of lintText(unit.plan.text, chess.fen(), [])) fail(where, `Plan: ${problem}`)
      const targets = new Set<string>(unit.plan.arrows.map((a) => a.to))
      for (const arrow of unit.plan.arrows) {
        if (!targets.has(arrow.from)) checkArrow(where, arrow, [chess.fen()])
      }
    }
  }

  // Vollständigkeit unabhängig vom Baumaufbau aus den Rohdaten nachrechnen.
  const reach = new Map<string, number>()
  const order = [...tree.white.values(), ...tree.black.values()].sort((a, b) => a.path.length - b.path.length)
  const root = order[0]!
  reach.set(root.key, 1)
  const { shared } = tree.def
  /** Übrige Antworten an der geteilten Stellung erklärt ein anderes Kapitel. */
  const covered = (key: string, san: string) =>
    !!shared &&
    key === lineKey(shared.after) &&
    (!!only || !!course.chapters.find((c) => c.id === shared.chapter)?.nodes[key]?.replies?.some((r) => r.san === san))
  for (const { key, fen } of order) {
    const node = chapter.nodes[key]
    // Am Ende einer Variante steht keine Stellung mehr im Kurs. Auch dort darf keine Antwort fehlen.
    const isEnd = !node && tree.black.get(key)?.replies.length === 0
    if (!node && !isEnd) fail(id, `Knoten ${key} fehlt im Kurs`)
    if (node && !reached.has(key)) fail(id, `Knoten ${key} wird von keiner Einheit erreicht`)
    const own = reach.get(key) ?? 0
    const chess = new Chess(fen)
    const add = (san: string, value: number) => {
      chess.move(san)
      const child = posKey(chess.fen())
      chess.undo()
      reach.set(child, (reach.get(child) ?? 0) + value)
    }
    if (node?.move) {
      add(node.move.san, own)
      continue
    }
    const stats = await explorer.fetch(key)
    for (const [written, , w, d, b] of stats.moves) {
      const { san } = new Chess(fen).move(written)
      const share = (w + d + b) / stats.games
      if (node?.replies?.some((r) => r.san === san)) add(san, own * share)
      else if (key !== root.key) {
        // Rundung: Zugumstellungen auf anderem Halbzug können den Anteil minimal verschieben.
        const line = own * share * 0.98
        const needed =
          share >= LIMITS.minShare &&
          (chess.moveNumber() < LIMITS.reachFromMove
            ? line >= LIMITS.minReachEarly
            : line >= LIMITS.minReach && stats.games >= LIMITS.minGames)
        if (needed && !covered(key, san)) fail(id, `${san} fehlt in ${fen} (${(share * 100).toFixed(1)} %)`)
      }
    }
  }
  // Geht nur, wenn alle Kapitel gebaut sind.
  if (tree.def.rest && !only) {
    const stats = await explorer.fetch(root.key)
    const covered = new Set([...course.chapters.flatMap((c) => c.nodes[root.key]?.replies?.map((r) => r.san) ?? [])])
    for (const [san, , w, d, b] of stats.moves) {
      if ((w + d + b) / stats.games >= LIMITS.minShare && !covered.has(san)) fail(id, `Dritter Zug ${san} fehlt`)
    }
  }

  for (const node of tree.white.values()) {
    if (!selected(node.key)) continue
    const where = `${id}: ${node.path.join(' ')} | ${node.san}`
    const move = chapter.nodes[node.key]!.move!
    const limit = node.source === 'vorgabe' || tree.def.bonus ? LIMITS.maxLossFixed : LIMITS.maxLossChosen
    if (node.chosen.loss > limit) fail(where, `Verlust ${node.chosen.loss.toFixed(1)} über der Grenze ${limit}`)
    if (Number.isNaN(win(node.chosen.score))) fail(where, 'keine Bewertung')
    await checkMove(where, node.fen, move, node.chosen.pv)
    const text = texts.get(node.key)
    for (const [san, mistake] of text?.mistakes ?? []) {
      if (!node.popular.some((p) => p.san === san && p.loss > BLUE_MAX_LOSS)) fail(where, `Fehlertext zu ${san} wird nicht gebraucht`)
      for (const claim of mistake.claims) {
        const problem = await checkClaim(node.fen, claim, engine)
        if (problem) fail(`${where} (X ${san})`, `Aussage „${claim.type} ${claim.args.join(' ')}“ stimmt nicht: ${problem}`)
      }
    }
    for (const wrong of node.popular) {
      if (wrong.loss > BLUE_MAX_LOSS && !move.mistakes?.some((m) => m.san === wrong.san)) {
        fail(where, `Fehlertext zu ${wrong.san} fehlt (Verlust ${wrong.loss.toFixed(1)})`)
      }
    }
  }
}
