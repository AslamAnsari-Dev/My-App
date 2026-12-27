/**
 * M L L — Spaced Repetition System (Leitner Boxes)
 *
 * Rules:
 * - 5 Leitner boxes with intervals:
 *   Box 1: 1 day (aur naye learned cards Box 1 mein due today se start hote hain)
 *   Box 2: 2 days
 *   Box 3: 4 days
 *   Box 4: 7 days
 *   Box 5: 14 days
 * - Sahi jawab -> agle box mein promote hota hai (max Box 5).
 * - Galat jawab -> wapas Box 1 mein aata hai (due today).
 * - Har language ka apna independent SRS deck hota hai.
 */

const SRS_STORAGE_KEY = 'mll_srs_v1';

export const BOX_INTERVAL_DAYS = Object.freeze({
  1: 1,
  2: 2,
  3: 4,
  4: 7,
  5: 14
});

export function getTodayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysToDateKey(dateKey, days) {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return getTodayKey(dt);
}

function loadSrsStore() {
  try {
    const raw = localStorage.getItem(SRS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveSrsStore(store) {
  localStorage.setItem(SRS_STORAGE_KEY, JSON.stringify(store));
}

/**
 * Lesson complete hone par uske reviewable exercises (recall, build, speak)
 * Box 1 mein add karta hai agar woh pehle se deck mein nahi hain.
 */
export function enrollLessonCards(langId, unitId, lesson, todayKey = getTodayKey()) {
  if (!langId || !lesson || !Array.isArray(lesson.exercises)) {
    return 0;
  }

  const store = loadSrsStore();
  if (!store[langId]) {
    store[langId] = { cards: {} };
  }
  if (!store[langId].cards) {
    store[langId].cards = {};
  }

  let addedCount = 0;
  for (const ex of lesson.exercises) {
    if (ex.type === 'listen_see') continue;
    if (!store[langId].cards[ex.id]) {
      store[langId].cards[ex.id] = {
        cardId: ex.id,
        unitId,
        lessonId: lesson.id,
        exerciseId: ex.id,
        box: 1,
        nextReviewDate: todayKey,
        lastReviewedAt: null,
        correctCount: 0,
        wrongCount: 0
      };
      addedCount += 1;
    }
  }

  if (addedCount > 0) {
    saveSrsStore(store);
  }
  return addedCount;
}

/**
 * Kisi card ka review result record karta hai (Leitner promotion/demotion).
 */
export function recordCardReview(langId, cardId, isCorrect, todayKey = getTodayKey()) {
  const store = loadSrsStore();
  const card = store[langId]?.cards?.[cardId];
  if (!card) {
    return null;
  }

  const oldBox = card.box;
  let newBox;
  let nextReviewDate;
  let intervalDays = 0;

  if (isCorrect) {
    newBox = Math.min(5, oldBox + 1);
    intervalDays = BOX_INTERVAL_DAYS[newBox];
    nextReviewDate = addDaysToDateKey(todayKey, intervalDays);
    card.correctCount += 1;
  } else {
    newBox = 1;
    intervalDays = 0;
    nextReviewDate = todayKey;
    card.wrongCount += 1;
  }

  card.box = newBox;
  card.nextReviewDate = nextReviewDate;
  card.lastReviewedAt = new Date().toISOString();

  saveSrsStore(store);
  return {
    cardId,
    oldBox,
    newBox,
    intervalDays,
    nextReviewDate
  };
}

export function getDueCards(langId, todayKey = getTodayKey()) {
  const store = loadSrsStore();
  const cardsObj = store[langId]?.cards || {};
  return Object.values(cardsObj)
    .filter((c) => c.nextReviewDate <= todayKey)
    .sort((a, b) => a.box - b.box || a.nextReviewDate.localeCompare(b.nextReviewDate));
}

export function getAllLearnedCards(langId) {
  const store = loadSrsStore();
  const cardsObj = store[langId]?.cards || {};
  return Object.values(cardsObj).sort((a, b) => a.box - b.box);
}

export function getBoxStats(langId, todayKey = getTodayKey()) {
  const cards = getAllLearnedCards(langId);
  const boxes = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let due = 0;

  for (const c of cards) {
    const b = Math.min(5, Math.max(1, c.box || 1));
    boxes[b] += 1;
    if (c.nextReviewDate <= todayKey) {
      due += 1;
    }
  }

  return {
    boxes,
    total: cards.length,
    due
  };
}

export function resetSrsProgress() {
  localStorage.removeItem(SRS_STORAGE_KEY);
}
