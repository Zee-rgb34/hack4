import type { LessonPlan } from '../types/lesson.ts';

const STORAGE_KEY = 'visuallearn_saved_lessons_v1';

export function getSavedLessons(): LessonPlan[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((item) => ({
      ...item,
      learningLevel:
        item?.learningLevel === 'beginner' ||
        item?.learningLevel === 'intermediate' ||
        item?.learningLevel === 'advanced'
          ? item.learningLevel
          : 'intermediate',
    }));
  } catch {
    return [];
  }
}

export function saveLessonToHistory(lesson: LessonPlan): LessonPlan[] {
  const current = getSavedLessons();
  const filtered = current.filter((item) => item.id !== lesson.id);
  const updated = [lesson, ...filtered].slice(0, 24);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // ignore storage quota errors gracefully
  }
  return updated;
}

export function removeSavedLesson(id: string): LessonPlan[] {
  const current = getSavedLessons();
  const updated = current.filter((item) => item.id !== id);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // ignore
  }
  return updated;
}
