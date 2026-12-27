/**
 * M L L — Game Layer (XP, Streak, Levels, Unit Boss Tests)
 *
 * Rules:
 * - XP sirf accuracy aur daily review par milta hai — speed par kabhi nahi.
 * - Streak daily consistency track karta hai (local calendar date ke hisaab se).
 * - Unit Boss Test pass mark: 80%.
 */

import { getTodayKey, addDaysToDateKey } from './srs.js';

const GAME_STORAGE_KEY = 'mll_game_v1';
export const BOSS_PASS_MARK = 80;

function createInitialGameState() {
  return {
    xp: 0,
    streak: {
      current: 0,
      best: 0,
      lastActiveDate: null
    },
    unitBossPassed: {}
  };
}

function loadGameState() {
  try {
    const raw = localStorage.getItem(GAME_STORAGE_KEY);
    if (!raw) return createInitialGameState();
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return createInitialGameState();
    return {
      xp: Number(parsed.xp) || 0,
      streak: {
        current: Number(parsed.streak?.current) || 0,
        best: Number(parsed.streak?.best) || 0,
        lastActiveDate: parsed.streak?.lastActiveDate || null
      },
      unitBossPassed:
        parsed.unitBossPassed && typeof parsed.unitBossPassed === 'object'
          ? parsed.unitBossPassed
          : {}
    };
  } catch {
    return createInitialGameState();
  }
}

function saveGameState(state) {
  localStorage.setItem(GAME_STORAGE_KEY, JSON.stringify(state));
}

export function getLevelInfo(xp) {
  const safeXp = Math.max(0, Math.floor(xp || 0));
  const level = Math.floor(Math.sqrt(safeXp / 25)) + 1;
  const currentLevelMin = 25 * Math.pow(level - 1, 2);
  const nextLevelMin = 25 * Math.pow(level, 2);
  const span = Math.max(1, nextLevelMin - currentLevelMin);
  const progressPercent = Math.min(
    100,
    Math.round(((safeXp - currentLevelMin) / span) * 100)
  );

  return {
    level,
    xp: safeXp,
    currentLevelMin,
    nextLevelMin,
    xpIntoLevel: safeXp - currentLevelMin,
    xpNeededForNext: nextLevelMin - currentLevelMin,
    progressPercent
  };
}

export function getGameSnapshot(todayKey = getTodayKey()) {
  const state = loadGameState();
  const yesterdayKey = addDaysToDateKey(todayKey, -1);

  // Agar kal ya aaj active nahi the toh displayed current streak 0 dikhega
  let effectiveStreak = state.streak.current;
  if (
    state.streak.lastActiveDate &&
    state.streak.lastActiveDate !== todayKey &&
    state.streak.lastActiveDate !== yesterdayKey
  ) {
    effectiveStreak = 0;
  }

  return {
    xp: state.xp,
    levelInfo: getLevelInfo(state.xp),
    streak: {
      current: effectiveStreak,
      best: state.streak.best,
      lastActiveDate: state.streak.lastActiveDate,
      completedToday: state.streak.lastActiveDate === todayKey
    },
    unitBossPassed: state.unitBossPassed
  };
}

function updateStreakOnActivity(state, todayKey = getTodayKey()) {
  const yesterdayKey = addDaysToDateKey(todayKey, -1);
  const last = state.streak.lastActiveDate;

  if (last === todayKey) {
    return state.streak;
  }

  const nextCurrent = last === yesterdayKey ? state.streak.current + 1 : 1;
  state.streak = {
    current: nextCurrent,
    best: Math.max(state.streak.best, nextCurrent),
    lastActiveDate: todayKey
  };
  return state.streak;
}

export function calculateLessonXp(accuracy) {
  const acc = Math.max(0, Math.min(100, Math.round(accuracy)));
  if (acc >= 80) return Math.round(acc * 0.25) + 10;
  if (acc >= 50) return Math.round(acc * 0.2);
  return 5;
}

export function awardLessonXp(accuracy, todayKey = getTodayKey()) {
  const state = loadGameState();
  const earned = calculateLessonXp(accuracy);
  state.xp += earned;
  updateStreakOnActivity(state, todayKey);
  saveGameState(state);
  return { earnedXp: earned, totalXp: state.xp, levelInfo: getLevelInfo(state.xp) };
}

export function awardReviewCardXp(isCorrect, todayKey = getTodayKey()) {
  const state = loadGameState();
  const earned = isCorrect ? 4 : 0;
  state.xp += earned;
  updateStreakOnActivity(state, todayKey);
  saveGameState(state);
  return { earnedXp: earned, totalXp: state.xp };
}

export function isUnitBossPassed(langId, unitId) {
  const state = loadGameState();
  return Boolean(state.unitBossPassed[langId]?.[unitId]);
}

export function getUnitBossResult(langId, unitId) {
  const state = loadGameState();
  return state.unitBossPassed[langId]?.[unitId] || null;
}

export function recordUnitBossAttempt(
  langId,
  unitId,
  accuracy,
  todayKey = getTodayKey()
) {
  const state = loadGameState();
  const passed = accuracy >= BOSS_PASS_MARK;
  const earned = passed ? 40 + Math.round((accuracy - BOSS_PASS_MARK) * 0.5) : 5;

  state.xp += earned;
  updateStreakOnActivity(state, todayKey);

  if (passed) {
    if (!state.unitBossPassed[langId]) {
      state.unitBossPassed[langId] = {};
    }
    const prev = state.unitBossPassed[langId][unitId];
    state.unitBossPassed[langId][unitId] = {
      bestAccuracy: prev ? Math.max(prev.bestAccuracy, accuracy) : accuracy,
      passedAt: new Date().toISOString()
    };
  }

  saveGameState(state);
  return {
    passed,
    earnedXp: earned,
    totalXp: state.xp,
    required: BOSS_PASS_MARK
  };
}

export function awardMasteryTestXp(accuracy, passed, todayKey = getTodayKey()) {
  const state = loadGameState();
  const earned = passed ? 100 : 10;
  state.xp += earned;
  updateStreakOnActivity(state, todayKey);
  saveGameState(state);
  return { earnedXp: earned, totalXp: state.xp };
}

export function resetGameProgress() {
  localStorage.removeItem(GAME_STORAGE_KEY);
}
