import type { Chapter, Course, CourseIndex, Unit } from './course'
import type { UnitSnapshot } from './flow'

export interface UnitProgress {
  id: string
  /** Zeitpunkt, an dem Teil B zum ersten Mal ohne Rot und ohne Hinweis klappte. */
  passedAt: number | null
  /** Angefangener Durchgang. */
  snapshot: UnitSnapshot | null
  updatedAt: number
}

export type UnitStatus = 'neu' | 'angefangen' | 'geschafft'

export function unitStatus(progress: UnitProgress | undefined): UnitStatus {
  if (progress?.passedAt) return 'geschafft'
  return progress ? 'angefangen' : 'neu'
}

/** Diese Kapitel müssen zu 80 % geschafft sein, damit sich die Zusatzkapitel öffnen. */
export const UNLOCK_CHAPTERS = ['fried-liver', 'ruhig']
export const UNLOCK_SHARE = 0.8

type ProgressMap = ReadonlyMap<string, UnitProgress>

export function passedCount(chapter: Chapter, progress: ProgressMap): number {
  return chapter.units.filter((u) => progress.get(u.id)?.passedAt).length
}

export function isUnlocked(
  course: Course,
  chapter: Chapter,
  progress: ProgressMap,
  openedByHand: readonly string[],
): boolean {
  if (!chapter.bonus || openedByHand.includes(chapter.id)) return true
  return course.chapters
    .filter((c) => UNLOCK_CHAPTERS.includes(c.id))
    .every((c) => passedCount(c, progress) >= c.units.length * UNLOCK_SHARE)
}

/** Nächste neue Einheit: häufigste zuerst, Hauptkapitel vor Zusatzkapiteln. */
export function nextUnit(
  course: Course,
  progress: ProgressMap,
  openedByHand: readonly string[],
  /** Diese Einheit überspringen, zum Beispiel die gerade gespielte. */
  except?: string,
): { chapter: Chapter; unit: Unit } | null {
  const open = course.chapters
    .filter((chapter) => isUnlocked(course, chapter, progress, openedByHand))
    .flatMap((chapter) => chapter.units.map((unit) => ({ chapter, unit })))
    .filter(({ unit }) => unit.id !== except && !progress.get(unit.id)?.passedAt)
    .sort((a, b) => Number(a.chapter.bonus) - Number(b.chapter.bonus) || b.unit.reach - a.unit.reach)
  return open[0] ?? null
}

/** Zuletzt angefangene Einheit mit gespeichertem Stand. */
export function startedUnit(index: CourseIndex, progress: ProgressMap): UnitProgress | null {
  return (
    [...progress.values()]
      .filter((p) => p.snapshot && index.unit(p.id))
      .sort((a, b) => b.updatedAt - a.updatedAt)[0] ?? null
  )
}

export type NextAction =
  | { type: 'resume'; unitId: string }
  | { type: 'review' }
  | { type: 'unit'; unitId: string }
  | { type: 'mixed' }

/** Ab so vielen fälligen Stellungen geht Wiederholen vor neuen Einheiten. */
export const REVIEW_FIRST = 5

/** Der Weiter-Knopf nimmt immer das Wichtigste (Bauplan 6.6). */
export function nextAction(state: {
  started: string | null
  due: number
  next: string | null
}): NextAction {
  if (state.started) return { type: 'resume', unitId: state.started }
  if (state.due >= REVIEW_FIRST) return { type: 'review' }
  if (state.next) return { type: 'unit', unitId: state.next }
  if (state.due > 0) return { type: 'review' }
  return { type: 'mixed' }
}

/** Kapitel mit mindestens einer geschafften Einheit gelten als gelernt. */
export function learnedChapters(course: Course, progress: ProgressMap): string[] {
  return course.chapters.filter((c) => passedCount(c, progress) > 0).map((c) => c.id)
}
