import { START_CHAPTER, type Course, type CourseIndex, type Lesson } from './course'
import type { LessonSnapshot } from './flow'

/** Ist diese Karte schon einmal selbst gespielt worden? */
type Rated = (cardId: string) => boolean

/** Eine Lektion ist geschafft, sobald jeder ihrer Züge einmal selbst gespielt wurde. */
export const lessonDone = (lesson: Lesson, rated: Rated): boolean => lesson.lines.every((line) => line.cards.every(rated))

/** Was auf dem Lernweg als Nächstes kommt: die angefangene Lektion, sonst die erste offene. */
export function nextLesson(index: CourseIndex, rated: Rated, started: LessonSnapshot | null): Lesson | null {
  const open = started && index.lesson(started.lessonId)
  return open ?? index.lessons.find((lesson) => !lessonDone(lesson, rated)) ?? null
}

/** Ab so vielen fälligen Stellungen erinnert die Startseite ans Wiederholen. */
export const REVIEW_FIRST = 5

/** Kapitel, aus denen schon ein Zug selbst gespielt wurde. Die gemeinsamen Anfangszüge zählen nicht. */
export function learnedChapters(course: Course, cards: Iterable<{ chapterId: string; memory: unknown }>): string[] {
  const learned = new Set<string>()
  for (const card of cards) if (card.memory && card.chapterId !== START_CHAPTER) learned.add(card.chapterId)
  return course.chapters.filter((c) => learned.has(c.id)).map((c) => c.id)
}
