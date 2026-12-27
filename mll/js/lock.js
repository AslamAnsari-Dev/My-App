/**
 * M L L — Language Lock System
 *
 * Rules:
 * 1. Sirf EK language ek waqt par ACTIVE hoti hai.
 * 2. States: LOCKED | ACTIVE | PAUSED | MASTERED
 * 3. First launch: pehli language (Marathi) ACTIVE, baaki sab LOCKED.
 * 4. Koi auto-unlock nahi (na time, na XP, na streak se).
 * 5. Sabhi access checks sirf ek function `canAccess(langId)` se guzarte hain.
 * 6. PAUSED aur MASTERED languages review ke liye open rehti hain.
 */

export const LOCK_STATES = Object.freeze({
  LOCKED: 'LOCKED',
  ACTIVE: 'ACTIVE',
  PAUSED: 'PAUSED',
  MASTERED: 'MASTERED'
});

const STORAGE_KEY = 'mll_lock_state_v1';
const SWITCH_WAIT_SECONDS = 10;

/**
 * Ek single state object jo poori lock state hold karta hai.
 * Structure:
 * {
 *   activeId: 'mr',
 *   pendingNextAfterMastery: null | 'ar',
 *   languages: {
 *     mr: { status: 'ACTIVE', progressPercent: 0, updatedAt: '...' },
 *     ar: { status: 'LOCKED', progressPercent: 0, updatedAt: null },
 *     ...
 *   }
 * }
 */
let lockState = null;
let languageOrder = [];
let languageMap = {};
let masteryPassMark = 80;

/**
 * Lock system initialize karta hai languages.json config ke saath.
 */
export function initLockSystem(config) {
  masteryPassMark = config.masteryPassMark || 80;
  languageOrder = config.languages
    .slice()
    .sort((a, b) => a.order - b.order)
    .map((l) => l.id);

  languageMap = {};
  for (const lang of config.languages) {
    languageMap[lang.id] = lang;
  }

  lockState = loadOrCreateState();
  return getSnapshot();
}

function createInitialState() {
  const languages = {};
  const now = new Date().toISOString();

  languageOrder.forEach((id, index) => {
    languages[id] = {
      status: index === 0 ? LOCK_STATES.ACTIVE : LOCK_STATES.LOCKED,
      progressPercent: 0,
      updatedAt: index === 0 ? now : null
    };
  });

  return {
    activeId: languageOrder[0] || null,
    pendingNextAfterMastery: null,
    languages
  };
}

function loadOrCreateState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const fresh = createInitialState();
      saveState(fresh);
      return fresh;
    }

    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !parsed.languages) {
      const fresh = createInitialState();
      saveState(fresh);
      return fresh;
    }

    // Ensure har configured language state mein maujood ho (future-proof agar nayi language add ho)
    for (const id of languageOrder) {
      if (!parsed.languages[id]) {
        parsed.languages[id] = {
          status: LOCK_STATES.LOCKED,
          progressPercent: 0,
          updatedAt: null
        };
      }
    }

    // Validate ki koi unknown state na ho aur ACTIVE valid ho
    const validStatuses = new Set(Object.values(LOCK_STATES));
    for (const id of languageOrder) {
      if (!validStatuses.has(parsed.languages[id].status)) {
        parsed.languages[id].status = LOCK_STATES.LOCKED;
      }
    }

    if (
      parsed.activeId &&
      parsed.languages[parsed.activeId]?.status !== LOCK_STATES.ACTIVE
    ) {
      // Agar mastery prompt pending nahi hai, toh fallback check
      if (!parsed.pendingNextAfterMastery) {
        const foundActive = languageOrder.find(
          (id) => parsed.languages[id].status === LOCK_STATES.ACTIVE
        );
        parsed.activeId = foundActive || null;
      }
    }

    return parsed;
  } catch {
    const fresh = createInitialState();
    saveState(fresh);
    return fresh;
  }
}

function saveState(stateToSave = lockState) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(stateToSave));
}

/**
 * SINGLE SOURCE OF TRUTH for access control.
 * Koi bhi language card, lesson, ya preview kholne se pehle sirf isi function ko call karo.
 *
 * @param {string} langId
 * @returns {boolean}
 */
export function canAccess(langId) {
  if (!lockState || !lockState.languages[langId]) {
    return false;
  }
  const status = lockState.languages[langId].status;
  return (
    status === LOCK_STATES.ACTIVE ||
    status === LOCK_STATES.PAUSED ||
    status === LOCK_STATES.MASTERED
  );
}

export function getStatus(langId) {
  return lockState?.languages[langId]?.status || LOCK_STATES.LOCKED;
}

export function getActiveLanguageId() {
  return lockState?.activeId || null;
}

export function getNextLanguageId(langId = getActiveLanguageId()) {
  if (!langId) return null;
  const idx = languageOrder.indexOf(langId);
  if (idx === -1 || idx + 1 >= languageOrder.length) {
    return null;
  }
  return languageOrder[idx + 1];
}

export function getExpectedPausePhrase(langId = getActiveLanguageId()) {
  const lang = languageMap[langId];
  if (!lang) return '';
  return `I want to pause ${lang.name}`;
}

export function getSwitchWaitSeconds() {
  return SWITCH_WAIT_SECONDS;
}

export function getSnapshot() {
  return JSON.parse(JSON.stringify(lockState));
}

/**
 * Voluntary Early Switch (Medium friction):
 * - Current ACTIVE language PAUSED ho jaati hai (progress saved).
 * - Sirf order mein turant NEXT language ACTIVE hoti hai.
 * - Koi random language unlock nahi ho sakti.
 */
export function switchToNextEarly(typedPhrase, waitCompleted) {
  const currentId = getActiveLanguageId();
  if (!currentId) {
    return { ok: false, error: 'Abhi koi active language nahi hai.' };
  }

  const nextId = getNextLanguageId(currentId);
  if (!nextId) {
    return { ok: false, error: 'Iske baad koi aur language nahi hai.' };
  }

  if (!waitCompleted) {
    return {
      ok: false,
      error: `Pehle ${SWITCH_WAIT_SECONDS} second ka wait timer poora hone do.`
    };
  }

  const expected = getExpectedPausePhrase(currentId);
  if (typedPhrase.trim().toLowerCase() !== expected.toLowerCase()) {
    return {
      ok: false,
      error: `Confirmation sentence match nahi hua. Bilkul yeh likho: "${expected}"`
    };
  }

  const now = new Date().toISOString();
  lockState.languages[currentId].status = LOCK_STATES.PAUSED;
  lockState.languages[currentId].updatedAt = now;

  // Agar next language already MASTERED thi, use ACTIVE mat karo, warna ACTIVE set karo
  if (lockState.languages[nextId].status === LOCK_STATES.MASTERED) {
    return {
      ok: false,
      error: `${languageMap[nextId].name} pehle se MASTERED hai.`
    };
  }

  lockState.languages[nextId].status = LOCK_STATES.ACTIVE;
  lockState.languages[nextId].updatedAt = now;
  lockState.activeId = nextId;
  lockState.pendingNextAfterMastery = null;

  saveState();
  return {
    ok: true,
    pausedId: currentId,
    activeId: nextId
  };
}

/**
 * Kisi PAUSED language ko dubara ACTIVE karne ke liye.
 * Current ACTIVE language PAUSED ho jaati hai (ek waqt par sirf ek ACTIVE).
 */
export function resumeLanguage(targetId) {
  if (!lockState.languages[targetId]) {
    return { ok: false, error: 'Language nahi mili.' };
  }

  const targetStatus = lockState.languages[targetId].status;
  if (targetStatus !== LOCK_STATES.PAUSED) {
    return {
      ok: false,
      error: 'Sirf PAUSED language ko hi resume kiya ja sakta hai.'
    };
  }

  const currentId = getActiveLanguageId();
  const now = new Date().toISOString();

  if (currentId && currentId !== targetId) {
    lockState.languages[currentId].status = LOCK_STATES.PAUSED;
    lockState.languages[currentId].updatedAt = now;
  }

  lockState.languages[targetId].status = LOCK_STATES.ACTIVE;
  lockState.languages[targetId].updatedAt = now;
  lockState.activeId = targetId;
  lockState.pendingNextAfterMastery = null;

  saveState();
  return { ok: true, activeId: targetId };
}

/**
 * Mastery Test evaluation (Milestone 4 mein UI test se connect hoga).
 * Pass mark >= 80%. Pass hone par next language khud start nahi hoti —
 * user ke tap ka wait karti hai (`startNextAfterMastery`).
 */
export function submitMasteryResult(langId, scorePercent) {
  if (langId !== getActiveLanguageId()) {
    return { ok: false, error: 'Mastery Test sirf ACTIVE language ka hota hai.' };
  }

  if (scorePercent < masteryPassMark) {
    return {
      ok: true,
      passed: false,
      required: masteryPassMark,
      score: scorePercent
    };
  }

  const now = new Date().toISOString();
  lockState.languages[langId].status = LOCK_STATES.MASTERED;
  lockState.languages[langId].progressPercent = 100;
  lockState.languages[langId].updatedAt = now;
  lockState.activeId = null;

  const nextId = getNextLanguageId(langId);
  lockState.pendingNextAfterMastery = nextId;
  saveState();

  return {
    ok: true,
    passed: true,
    masteredId: langId,
    nextId
  };
}

/**
 * User jab "Mastered! Start <next language>?" par tap kare tab call hoga.
 */
export function startNextAfterMastery() {
  const nextId = lockState.pendingNextAfterMastery;
  if (!nextId || !lockState.languages[nextId]) {
    return { ok: false, error: 'Start karne ke liye koi pending language nahi hai.' };
  }

  const now = new Date().toISOString();
  lockState.languages[nextId].status = LOCK_STATES.ACTIVE;
  lockState.languages[nextId].updatedAt = now;
  lockState.activeId = nextId;
  lockState.pendingNextAfterMastery = null;

  saveState();
  return { ok: true, activeId: nextId };
}

/**
 * Kisi accessible language ka progress percentage update karta hai (0-100).
 * Lock state ko change nahi karta.
 */
export function setLanguageProgress(langId, progressPercent) {
  if (!canAccess(langId) || !lockState.languages[langId]) {
    return;
  }
  const clamped = Math.max(0, Math.min(100, Math.round(progressPercent)));
  lockState.languages[langId].progressPercent = clamped;
  lockState.languages[langId].updatedAt = new Date().toISOString();
  saveState();
}

/**
 * Testing aur fresh start ke liye saari progress reset karta hai:
 * Marathi = ACTIVE, baaki sab = LOCKED.
 */
export function resetAllProgress() {
  lockState = createInitialState();
  saveState();
  return getSnapshot();
}
