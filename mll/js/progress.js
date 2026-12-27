/**
 * M L L — Lesson Progress Tracker
 * Har language ke completed lessons aur accuracy % localStorage mein save karta hai.
 */

const PROGRESS_STORAGE_KEY = 'mll_progress_v1';

function loadProgressMap() {
  try {
    const raw = localStorage.getItem(PROGRESS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveProgressMap(map) {
  localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(map));
}

export function getLessonResult(langId, lessonId) {
  const map = loadProgressMap();
  return map[langId]?.completedLessons?.[lessonId] || null;
}

export function isLessonCompleted(langId, lessonId) {
  return Boolean(getLessonResult(langId, lessonId));
}

export function saveLessonResult(langId, lessonId, accuracyPercent) {
  const map = loadProgressMap();
  if (!map[langId]) {
    map[langId] = { completedLessons: {} };
  }
  if (!map[langId].completedLessons) {
    map[langId].completedLessons = {};
  }

  const prev = map[langId].completedLessons[lessonId];
  const bestAccuracy = prev ? Math.max(prev.accuracy, accuracyPercent) : accuracyPercent;

  map[langId].completedLessons[lessonId] = {
    accuracy: accuracyPercent,
    bestAccuracy,
    attempts: (prev?.attempts || 0) + 1,
    completedAt: new Date().toISOString()
  };

  saveProgressMap(map);
  return map[langId].completedLessons[lessonId];
}

export function computeLanguageProgressPercent(langId, totalLessons) {
  if (!totalLessons || totalLessons <= 0) return 0;
  const map = loadProgressMap();
  const completedCount = Object.keys(map[langId]?.completedLessons || {}).length;
  return Math.min(100, Math.round((completedCount / totalLessons) * 100));
}

export function resetLessonProgress() {
  localStorage.removeItem(PROGRESS_STORAGE_KEY);
}
