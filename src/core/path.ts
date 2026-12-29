import { Chess } from 'chess.js'
import { posKey, START_FEN, type PosKey } from './chess'
import { START_CHAPTER, type Course, type CourseMove, type CourseNode, type Lesson, type LessonLine, type Stage } from './course'
import { goalOf, sayMove } from './speech'
import { sideName } from './texts'

export const MAX_NEW = 3
/** Ab diesem Anteil aller Partien gehört ein Zug zum Wichtigsten, darunter zu den seltenen Antworten. */
const TIERS = [0.02, 0.006, 0] as const
const PARTS = ['Das Wichtigste', 'Weitere Antworten', 'Seltene Antworten'] as const
const BONUS_PART = 'Zusatz'
/** Dritte Züge unter diesem Anteil bekommen zusammen eine Stufe. */
const OWN_STAGE = 0.05

/** Neue Züge einer Lektion. */
export const newMoves = (lesson: Lesson): number => lesson.lines.reduce((sum, line) => sum + line.cards.length, 0)

interface Item {
  /** Züge bis zur Stellung, in der der Spieler dran ist. */
  path: string[]
  key: PosKey
  san: string
  reach: number
  /** Fortsetzungen, die häufigste zuerst. */
  children: Item[]
}

/**
 * Baum der eigenen Züge eines Kapitels, eine Wurzel pro dritter Antwort. Jede Stellung kommt nur einmal vor,
 * und zwar auf ihrem häufigsten Weg.
 */
function growTrees(nodes: Record<PosKey, CourseNode>, start: string[]): { reply: string; root: Item }[] {
  const seen = new Set<PosKey>()
  const trees: { reply: string; root: Item }[] = []
  const open: { path: string[]; reach: number; parent: Item | null }[] = []
  const follow = (path: string[], reach: number, parent: Item | null) => {
    for (const { san, share } of nodes[posKey(fenAfter(path))]?.replies ?? []) open.push({ path: [...path, san], reach: reach * share, parent })
  }
  follow(start, 1, null)
  while (open.length) {
    open.sort((a, b) => a.reach - b.reach)
    const { path, reach, parent } = open.pop()!
    const key = posKey(fenAfter(path))
    const move = nodes[key]?.move
    if (!move || seen.has(key)) continue
    seen.add(key)
    const item: Item = { path, key, san: move.san, reach, children: [] }
    if (parent) parent.children.push(item)
    else trees.push({ reply: path.at(-1)!, root: item })
    follow([...path, move.san], reach, item)
  }
  return trees
}

export function fenAfter(moves: readonly string[]): string {
  const chess = new Chess(START_FEN)
  for (const san of moves) chess.move(san)
  return chess.fen()
}

const tierOf = (item: Item) => TIERS.findIndex((min) => item.reach >= min)

/** Zerlegt einen Baum in Stücke von höchstens drei Zügen, die häufigste Fortsetzung zuerst. */
function cut(chapterId: string, root: Item, tier: number): LessonLine[] {
  const lines: LessonLine[] = []
  const visit = (item: Item) => {
    if (tierOf(item) !== tier) {
      for (const child of item.children) visit(child)
      return
    }
    const chain = [item]
    while (chain.length < MAX_NEW) {
      const next = chain.at(-1)!.children[0]
      if (!next || tierOf(next) !== tier) break
      chain.push(next)
    }
    const last = chain.at(-1)!
    lines.push({
      chapterId,
      moves: [...last.path, last.san],
      from: item.path.length,
      cards: chain.map((link) => `${chapterId}|${link.key}`),
    })
    for (const child of last.children) visit(child)
    for (const link of chain.slice(0, -1).reverse()) for (const child of link.children.slice(1)) visit(child)
  }
  visit(root)
  return lines
}

/** Legt kurze Stücke zusammen, damit eine Lektion mehr als einen neuen Zug bringt. */
function pack(lines: LessonLine[]): LessonLine[][] {
  const lessons: LessonLine[][] = []
  for (const line of lines) {
    const last = lessons.at(-1)
    const size = last?.reduce((sum, l) => sum + l.cards.length, 0) ?? 0
    if (last && size + line.cards.length <= MAX_NEW) last.push(line)
    else lessons.push([line])
  }
  return lessons
}

/** Aufgabe zu dem Kurszug `move` nach diesen Zügen. */
export function goalAfter(moves: readonly string[], move: CourseMove): string {
  const chess = new Chess(START_FEN)
  let last: { to: string; captured: boolean } | undefined
  for (const san of moves) {
    const played = chess.move(san)
    last = { to: played.to, captured: !!played.captured }
  }
  return goalOf(chess.fen(), move, last)
}

/** Baut den ganzen Lernweg: erst das Wichtigste gegen jede Antwort, dann die selteneren Züge. */
export function buildStages(course: Omit<Course, 'stages'>): Stage[] {
  const start = course.startMoves
  const me = sideName(course.side)
  const opponent = sideName(course.side === 'white' ? 'black' : 'white')

  /** Der letzte Zug des Gegners, bevor die neuen Züge beginnen. */
  const trigger = ({ moves, from }: LessonLine) => sayMove(fenAfter(moves.slice(0, from - 1)), moves[from - 1]!)
  const lessonOf = (lines: LessonLine[]): Lesson => {
    const { chapterId, moves, from } = lines[0]!
    const node = course.chapters.find((c) => c.id === chapterId)!.nodes[posKey(fenAfter(moves.slice(0, from)))]!
    const triggers = [...new Set(lines.map(trigger))]
    return {
      id: `${chapterId}:${moves.slice(start.length).join(' ')}`,
      title: lines.length === 1 ? goalAfter(moves.slice(0, from), node.move!) : `Wenn ${opponent} anders spielt`,
      detail: `${opponent}: ${triggers.join(' oder ')}`,
      lines,
    }
  }

  const startCards = Object.values(course.startNodes).filter((n) => n.move)
  const stages: Stage[] = [
    {
      id: 'anfang',
      part: PARTS[0],
      title: 'Der Anfang',
      lessons: [
        {
          id: 'anfang',
          title: `Deine ersten ${startCards.length === 3 ? 'drei ' : ''}Züge`,
          detail: `So beginnst du mit ${me}`,
          lines: [
            {
              chapterId: course.chapters[0]!.id,
              moves: start,
              from: course.side === 'white' ? 0 : 1,
              cards: startCards.map((n) => `${START_CHAPTER}|${n.key}`),
            },
          ],
        },
      ],
    },
  ]
  const add = (id: string, part: string, title: string, lines: LessonLine[]) => {
    if (lines.length) stages.push({ id, part, title, lessons: pack(lines).map(lessonOf) })
  }

  const chapters = course.chapters.map((chapter) => ({ chapter, trees: growTrees(chapter.nodes, start) }))
  const main = chapters
    .filter(({ chapter }) => !chapter.bonus)
    .flatMap(({ chapter, trees }) => trees.map((tree) => ({ id: chapter.id, ...tree })))
    .sort((a, b) => b.root.reach - a.root.reach)
  const rest = main.filter((t) => t.root.reach < OWN_STAGE)
  PARTS.forEach((part, tier) => {
    for (const { id, reply, root } of main.filter((t) => t.root.reach >= OWN_STAGE)) {
      add(`${id}-${reply}-${tier}`, part, `${opponent} spielt ${sayMove(fenAfter(start), reply)}`, cut(id, root, tier))
    }
    add(`rest-${tier}`, part, `${opponent} spielt etwas anderes`, rest.flatMap((t) => cut(t.id, t.root, tier)))
  })
  for (const { chapter, trees } of chapters.filter((c) => c.chapter.bonus)) {
    PARTS.forEach((part, tier) => {
      add(`${chapter.id}-${tier}`, BONUS_PART, tier ? `${chapter.title}: ${part.charAt(0).toLowerCase()}${part.slice(1)}` : chapter.title, trees.flatMap((t) => cut(chapter.id, t.root, tier)))
    })
  }
  return stages
}
