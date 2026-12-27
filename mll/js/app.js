import {
  LOCK_STATES,
  initLockSystem,
  canAccess,
  getStatus,
  getActiveLanguageId,
  getNextLanguageId,
  getExpectedPausePhrase,
  getSwitchWaitSeconds,
  getSnapshot,
  setLanguageProgress,
  switchToNextEarly,
  resumeLanguage,
  submitMasteryResult,
  startNextAfterMastery,
  resetAllProgress
} from './lock.js';
import { speakText, startLessonSession } from './lesson.js';
import {
  getLessonResult,
  saveLessonResult,
  computeLanguageProgressPercent,
  resetLessonProgress
} from './progress.js';
import {
  BOX_INTERVAL_DAYS,
  enrollLessonCards,
  recordCardReview,
  getDueCards,
  getAllLearnedCards,
  getBoxStats,
  resetSrsProgress
} from './srs.js';
import {
  BOSS_PASS_MARK,
  getGameSnapshot,
  awardLessonXp,
  awardReviewCardXp,
  isUnitBossPassed,
  getUnitBossResult,
  recordUnitBossAttempt,
  awardMasteryTestXp,
  resetGameProgress
} from './game.js';

let appConfig = null;
let languageById = {};
const metaCache = {};
const unitCache = {};

let toastTimer = null;
let switchTimerInterval = null;
let switchWaitRemaining = 0;
let switchFormStarted = false;

// DOM Elements
const viewError = document.getElementById('view-error');
const errorMessageEl = document.getElementById('error-message');
const viewHome = document.getElementById('view-home');
const viewLanguage = document.getElementById('view-language');
const viewLesson = document.getElementById('view-lesson');
const viewSettings = document.getElementById('view-settings');

const toastEl = document.getElementById('toast');
const homeStatsBarEl = document.getElementById('home-stats-bar');
const masteryPromptEl = document.getElementById('mastery-prompt');
const activeHeroEl = document.getElementById('active-hero');
const homeReviewCardEl = document.getElementById('home-review-card');
const languageListEl = document.getElementById('language-list');

const workspaceCardEl = document.getElementById('workspace-card');
const workspaceReviewEl = document.getElementById('workspace-review');
const workspaceUnitsEl = document.getElementById('workspace-units');
const workspaceMasteryEl = document.getElementById('workspace-mastery');
const workspaceStatusPillEl = document.getElementById('workspace-status-pill');
const switchPanelBodyEl = document.getElementById('switch-panel-body');

document.getElementById('btn-settings').addEventListener('click', openSettings);
document.getElementById('btn-back-home').addEventListener('click', showHome);
document.getElementById('btn-close-settings').addEventListener('click', showHome);
document.getElementById('btn-reset-app').addEventListener('click', handleResetApp);

async function init() {
  registerServiceWorker();
  try {
    const response = await fetch('content/languages.json');
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    appConfig = await response.json();
    for (const lang of appConfig.languages) {
      languageById[lang.id] = lang;
    }

    initLockSystem(appConfig);
    await syncExistingProgressToSrs();
    showHome();
  } catch (err) {
    showLoadError(err);
  }
}

function registerServiceWorker() {
  if (window.self !== window.top) return;
  if ('serviceWorker' in navigator && window.location.protocol !== 'file:') {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // Non-fatal if browser blocks SW on insecure local LAN HTTP
    });
  }
}

async function syncExistingProgressToSrs() {
  for (const lang of appConfig.languages) {
    if (!canAccess(lang.id)) continue;
    try {
      const meta = await loadLanguageMeta(lang);
      for (const uMeta of meta.units || []) {
        const unitData = await loadUnitFile(lang, uMeta);
        for (const lesson of unitData.lessons || []) {
          if (getLessonResult(lang.id, lesson.id)) {
            enrollLessonCards(lang.id, uMeta.id, lesson);
          }
        }
      }
    } catch {
      // Non-fatal during startup sync
    }
  }
}

function showLoadError(err) {
  hideAllViews();
  viewError.classList.remove('hidden');

  if (window.location.protocol === 'file:') {
    errorMessageEl.textContent =
      'Tumne index.html ko seedha file:// se khola hai, isliye browser JSON files load nahi karne de raha. Phone ya laptop par test karne ke liye local server (python -m http.server 8000) ya GitHub Pages use karo.';
  } else {
    errorMessageEl.textContent = `Config load karte waqt dikkat aayi: ${err.message}`;
  }
}

function hideAllViews() {
  viewError.classList.add('hidden');
  viewHome.classList.add('hidden');
  viewLanguage.classList.add('hidden');
  viewLesson.classList.add('hidden');
  viewSettings.classList.add('hidden');
  clearSwitchTimer();
}

function showToast(message) {
  toastEl.textContent = message;
  toastEl.classList.remove('hidden');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.classList.add('hidden');
  }, 3200);
}

function showHome() {
  hideAllViews();
  viewHome.classList.remove('hidden');
  renderHome();
}

function renderHome() {
  const snapshot = getSnapshot();
  const activeId = getActiveLanguageId();

  // 0. Game Stats Bar (Streak, Level, XP)
  renderHomeStatsBar();

  // 1. Mastery prompt (jab mastery pass ho aur user ke tap ka wait ho)
  if (snapshot.pendingNextAfterMastery && languageById[snapshot.pendingNextAfterMastery]) {
    const nextLang = languageById[snapshot.pendingNextAfterMastery];
    masteryPromptEl.classList.remove('hidden');
    masteryPromptEl.innerHTML = '';

    const heading = document.createElement('h2');
    heading.textContent = `Mastered! Start ${nextLang.name}?`;
    const desc = document.createElement('p');
    desc.className = 'helper-text';
    desc.textContent = 'Jab tum ready ho, tab neeche tap karke agla language start karo.';
    const btn = document.createElement('button');
    btn.className = 'btn btn-primary btn-full';
    btn.type = 'button';
    btn.textContent = `Start ${nextLang.name}`;
    btn.addEventListener('click', () => {
      const res = startNextAfterMastery();
      if (res.ok) {
        showToast(`${nextLang.name} ab ACTIVE hai!`);
        renderHome();
      }
    });

    masteryPromptEl.append(heading, desc, btn);
  } else {
    masteryPromptEl.classList.add('hidden');
  }

  // 2. Active Language Hero Card
  activeHeroEl.innerHTML = '';
  if (activeId && languageById[activeId]) {
    const activeLang = languageById[activeId];
    const progress = snapshot.languages[activeId]?.progressPercent ?? 0;

    const label = document.createElement('div');
    label.className = 'hero-label';
    label.textContent = 'Abhi Active Language';

    const title = document.createElement('h2');
    title.className = 'hero-title';
    title.textContent = activeLang.name;

    const native = document.createElement('div');
    native.className = 'hero-native';
    native.textContent = `${activeLang.nativeName} • Progress: ${progress}%`;

    const helper = document.createElement('p');
    helper.className = 'helper-text';
    helper.textContent = activeLang.tagline;

    const openBtn = document.createElement('button');
    openBtn.className = 'btn btn-hero btn-full';
    openBtn.type = 'button';
    openBtn.textContent = `${activeLang.name} Kholo →`;
    openBtn.addEventListener('click', () => openLanguage(activeLang.id));

    activeHeroEl.append(label, title, native, helper, openBtn);

    // 2b. Daily Review Card for Active Language
    const stats = getBoxStats(activeId);
    renderReviewSection(homeReviewCardEl, {
      lang: activeLang,
      stats,
      title: `Daily Review • ${activeLang.name}`,
      showBoxes: false,
      returnTo: 'home'
    });
    homeReviewCardEl.classList.remove('hidden');
  } else {
    const title = document.createElement('h2');
    title.className = 'hero-title';
    title.textContent = 'Koi Active Language Nahi';
    const helper = document.createElement('p');
    helper.className = 'helper-text';
    helper.textContent = 'Upar diye prompt se next language start karo ya koi PAUSED language resume karo.';
    activeHeroEl.append(title, helper);
    homeReviewCardEl.classList.add('hidden');
  }

  // 3. Language List (Ordered)
  languageListEl.innerHTML = '';
  const sorted = appConfig.languages.slice().sort((a, b) => a.order - b.order);

  for (const lang of sorted) {
    const status = getStatus(lang.id);
    const accessible = canAccess(lang.id);

    const cardBtn = document.createElement('button');
    cardBtn.type = 'button';
    cardBtn.className = `lang-card is-${status.toLowerCase()}`;
    cardBtn.setAttribute('aria-disabled', accessible ? 'false' : 'true');

    const left = document.createElement('div');
    left.className = 'lang-left';

    const orderBadge = document.createElement('div');
    orderBadge.className = 'lang-order';
    orderBadge.textContent = String(lang.order);

    const meta = document.createElement('div');
    meta.className = 'lang-meta';

    const nameRow = document.createElement('div');
    nameRow.className = 'lang-name-row';

    const nameEl = document.createElement('span');
    nameEl.className = 'lang-name';
    nameEl.textContent = lang.name;

    const nativeEl = document.createElement('span');
    nativeEl.className = 'lang-native';
    nativeEl.textContent = lang.nativeName;

    nameRow.append(nameEl, nativeEl);

    const taglineEl = document.createElement('div');
    taglineEl.className = 'lang-tagline';
    taglineEl.textContent = accessible ? lang.tagline : 'Locked — pehle pichhli language poori karo';

    meta.append(nameRow, taglineEl);
    left.append(orderBadge, meta);

    const right = document.createElement('div');
    right.className = 'lang-right';

    if (!accessible) {
      right.appendChild(createLockSvg());
    }

    const statusPill = document.createElement('span');
    statusPill.className = `pill pill-${status.toLowerCase()}`;
    statusPill.textContent = status;
    right.appendChild(statusPill);

    cardBtn.append(left, right);

    cardBtn.addEventListener('click', () => {
      // Single source of truth check
      if (!canAccess(lang.id)) {
        const currentActive = languageById[getActiveLanguageId()];
        const activeName = currentActive ? currentActive.name : 'current language';
        showToast(
          `${lang.name} LOCKED hai. Ise kholne ke liye pehle ${activeName} master karo ya Settings se early switch karo.`
        );
        return;
      }
      openLanguage(lang.id);
    });

    languageListEl.appendChild(cardBtn);
  }
}

function createLockSvg() {
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '18');
  svg.setAttribute('height', '18');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');

  const rect = document.createElementNS(svgNS, 'rect');
  rect.setAttribute('x', '3');
  rect.setAttribute('y', '11');
  rect.setAttribute('width', '18');
  rect.setAttribute('height', '11');
  rect.setAttribute('rx', '2');

  const path = document.createElementNS(svgNS, 'path');
  path.setAttribute('d', 'M7 11V7a5 5 0 0 1 10 0v4');

  svg.append(rect, path);
  return svg;
}

async function loadLanguageMeta(lang) {
  if (metaCache[lang.id]) {
    return metaCache[lang.id];
  }
  const res = await fetch(`${lang.folder}/meta.json`);
  if (!res.ok) {
    throw new Error(`${lang.name} meta.json load nahi hua (${res.status})`);
  }
  const data = await res.json();
  metaCache[lang.id] = data;
  return data;
}

async function openLanguage(langId) {
  // Guard: sirf canAccess() hi decide karega ki language khul sakti hai ya nahi
  if (!canAccess(langId)) {
    showToast('Access denied: yeh language LOCKED hai.');
    return;
  }

  const lang = languageById[langId];
  const status = getStatus(langId);

  hideAllViews();
  viewLanguage.classList.remove('hidden');

  workspaceStatusPillEl.className = `pill pill-${status.toLowerCase()}`;
  workspaceStatusPillEl.textContent = status;

  workspaceCardEl.innerHTML = '<p class="helper-text">Language folder load ho raha hai...</p>';
  workspaceReviewEl.innerHTML = '';
  workspaceReviewEl.classList.add('hidden');
  workspaceUnitsEl.innerHTML = '';
  workspaceMasteryEl.innerHTML = '';
  workspaceMasteryEl.classList.add('hidden');

  try {
    const meta = await loadLanguageMeta(lang);
    await renderLanguageWorkspace(lang, meta, status);
  } catch (err) {
    workspaceCardEl.innerHTML = '';
    const p = document.createElement('p');
    p.className = 'helper-text';
    p.textContent = `Error: ${err.message}`;
    workspaceCardEl.appendChild(p);
  }
}

async function loadUnitFile(lang, unitMeta) {
  const cacheKey = `${lang.id}:${unitMeta.id}`;
  if (unitCache[cacheKey]) {
    return unitCache[cacheKey];
  }
  const res = await fetch(`${lang.folder}/${unitMeta.file}`);
  if (!res.ok) {
    throw new Error(`Unit load nahi hua (${res.status})`);
  }
  const data = await res.json();
  unitCache[cacheKey] = data;
  return data;
}

async function renderLanguageWorkspace(lang, meta, status) {
  workspaceCardEl.innerHTML = '';
  workspaceReviewEl.innerHTML = '';
  workspaceUnitsEl.innerHTML = '';
  workspaceMasteryEl.innerHTML = '';
  workspaceMasteryEl.classList.add('hidden');

  const title = document.createElement('h2');
  title.textContent = `${lang.name} (${lang.nativeName})`;

  const info = document.createElement('p');
  info.className = 'helper-text';
  info.textContent = `Script: ${meta.script} • Direction: ${meta.rtl ? 'RTL (Right-to-Left)' : 'LTR (Left-to-Right)'}`;

  workspaceCardEl.append(title, info);

  if (status === LOCK_STATES.PAUSED) {
    const pausedNote = document.createElement('div');
    pausedNote.className = 'info-box';
    pausedNote.textContent =
      'Yeh language abhi PAUSED hai — tum review ke liye dekh sakte ho, ya dubara ACTIVE kar sakte ho.';

    const resumeBtn = document.createElement('button');
    resumeBtn.type = 'button';
    resumeBtn.className = 'btn btn-primary btn-full';
    resumeBtn.textContent = `Resume ${lang.name} (ACTIVE banao)`;
    resumeBtn.addEventListener('click', () => {
      const res = resumeLanguage(lang.id);
      if (res.ok) {
        showToast(`${lang.name} ab dubara ACTIVE hai!`);
        openLanguage(lang.id);
      } else {
        showToast(res.error);
      }
    });

    workspaceCardEl.append(pausedNote, resumeBtn);
  } else if (status === LOCK_STATES.MASTERED) {
    const masteredNote = document.createElement('div');
    masteredNote.className = 'info-box';
    masteredNote.textContent = 'Yeh language MASTERED hai — review ke liye open hai.';
    workspaceCardEl.appendChild(masteredNote);
  }

  // Day-one RTL & TTS sample box
  const rtlBox = document.createElement('div');
  rtlBox.className = 'rtl-box';
  rtlBox.setAttribute('dir', meta.rtl ? 'rtl' : 'ltr');

  const rtlLabel = document.createElement('div');
  rtlLabel.className = 'helper-text';
  rtlLabel.setAttribute('dir', 'ltr');
  rtlLabel.textContent = `Sample text (${meta.rtl ? 'RTL active' : 'LTR active'}):`;

  const sampleText = document.createElement('div');
  sampleText.className = 'rtl-sample-text';
  sampleText.textContent = meta.sampleDirectionTest;

  const ttsBtn = document.createElement('button');
  ttsBtn.type = 'button';
  ttsBtn.className = 'btn btn-secondary mt-12';
  ttsBtn.setAttribute('dir', 'ltr');
  ttsBtn.textContent = `🔊 Phone Voice Test (${meta.ttsLang})`;
  ttsBtn.addEventListener('click', () =>
    speakText(meta.sampleDirectionTest, meta.ttsLang, showToast)
  );

  rtlBox.append(rtlLabel, sampleText, ttsBtn);
  workspaceCardEl.appendChild(rtlBox);

  if (meta.notes) {
    const notesEl = document.createElement('p');
    notesEl.className = 'helper-text mt-12';
    notesEl.textContent = meta.notes;
    workspaceCardEl.appendChild(notesEl);
  }

  if (Array.isArray(meta.tracks) && meta.tracks.length > 0) {
    const tracksWrap = document.createElement('div');
    tracksWrap.className = 'track-list';
    for (const track of meta.tracks) {
      const item = document.createElement('div');
      item.className = 'track-item';
      const strong = document.createElement('strong');
      strong.textContent = track.name;
      const desc = document.createElement('span');
      desc.className = 'helper-text';
      desc.textContent = track.description;
      item.append(strong, desc);
      tracksWrap.appendChild(item);
    }
    workspaceCardEl.appendChild(tracksWrap);
  }

  // Units & Lessons Section
  const unitsMeta = Array.isArray(meta.units) ? meta.units : [];
  if (unitsMeta.length === 0) {
    const emptyCard = document.createElement('div');
    emptyCard.className = 'card';
    emptyCard.textContent =
      'Is language ke lessons abhi add nahi hue hain. Pehle Marathi units complete karo!';
    workspaceUnitsEl.appendChild(emptyCard);
    return;
  }

  const head = document.createElement('div');
  head.className = 'section-head';
  const headTitle = document.createElement('h2');
  headTitle.textContent = 'Units & Lessons';
  head.appendChild(headTitle);
  workspaceUnitsEl.appendChild(head);

  let loadedUnits = [];
  let totalLessonsCount = 0;

  for (const uMeta of unitsMeta) {
    try {
      const unitData = await loadUnitFile(lang, uMeta);
      loadedUnits.push({ uMeta, unitData });
      totalLessonsCount += (unitData.lessons || []).length;
      for (const lesson of unitData.lessons || []) {
        if (getLessonResult(lang.id, lesson.id)) {
          enrollLessonCards(lang.id, uMeta.id, lesson);
        }
      }
    } catch (err) {
      const errCard = document.createElement('div');
      errCard.className = 'card card-warning';
      errCard.textContent = `${uMeta.title} load nahi hua: ${err.message}`;
      workspaceUnitsEl.appendChild(errCard);
    }
  }

  // Review Queue Card for this accessible language (ACTIVE / PAUSED / MASTERED)
  const srsStats = getBoxStats(lang.id);
  workspaceReviewEl.className = 'card';
  renderReviewSection(workspaceReviewEl, {
    lang,
    stats: srsStats,
    title: `Review Queue (Leitner Boxes)`,
    showBoxes: true,
    returnTo: 'workspace'
  });

  const isReviewMode = status === LOCK_STATES.PAUSED || status === LOCK_STATES.MASTERED;

  for (let uIdx = 0; uIdx < loadedUnits.length; uIdx += 1) {
    const { uMeta, unitData } = loadedUnits[uIdx];
    const prevUnit = uIdx > 0 ? loadedUnits[uIdx - 1] : null;
    const isUnitUnlocked =
      uIdx === 0 || isUnitBossPassed(lang.id, prevUnit.uMeta.id);

    const unitCard = document.createElement('section');
    unitCard.className = `card unit-card ${isUnitUnlocked ? '' : 'is-unit-locked'}`;

    const unitHeader = document.createElement('div');
    unitHeader.className = 'unit-header';

    const unitTitle = document.createElement('h3');
    unitTitle.textContent = unitData.title || uMeta.title;
    unitHeader.appendChild(unitTitle);

    if (!isUnitUnlocked) {
      const lockBadge = document.createElement('span');
      lockBadge.className = 'pill pill-locked';
      lockBadge.textContent = 'Boss Locked';
      unitHeader.appendChild(lockBadge);
    } else if (unitData.needsReview || uMeta.needsReview) {
      const revBadge = document.createElement('span');
      revBadge.className = 'pill pill-paused';
      revBadge.textContent = 'Needs Review';
      unitHeader.appendChild(revBadge);
    }

    const unitDesc = document.createElement('p');
    unitDesc.className = 'helper-text';
    unitDesc.textContent = uMeta.description || '';

    unitCard.append(unitHeader, unitDesc);

    if (!isUnitUnlocked) {
      const gateNote = document.createElement('div');
      gateNote.className = 'info-box';
      gateNote.textContent = `Agla unit kholne ke liye pehle "${prevUnit.unitData.title}" ka Boss Test (${BOSS_PASS_MARK}%) pass karo.`;
      unitCard.appendChild(gateNote);
      workspaceUnitsEl.appendChild(unitCard);
      continue;
    }

    const lessonList = document.createElement('div');
    lessonList.className = 'lesson-list';

    const lessons = unitData.lessons || [];
    let completedInUnit = 0;

    for (const lesson of lessons) {
      const result = getLessonResult(lang.id, lesson.id);
      if (result) completedInUnit += 1;

      const itemBtn = document.createElement('button');
      itemBtn.type = 'button';
      itemBtn.className = `lesson-item ${result ? 'is-done' : ''}`;

      const left = document.createElement('div');
      const lTitle = document.createElement('div');
      lTitle.className = 'lesson-item-title';
      lTitle.textContent = lesson.title;

      const lSub = document.createElement('div');
      lSub.className = 'lesson-item-sub';
      lSub.textContent = result
        ? `Done • Best Accuracy: ${result.bestAccuracy}%`
        : lesson.description || `${lesson.exercises.length} steps`;

      left.append(lTitle, lSub);

      const actionPill = document.createElement('span');
      actionPill.className = `pill ${result ? 'pill-active' : 'pill-muted'}`;
      actionPill.textContent = result ? 'Practice' : 'Start →';

      itemBtn.append(left, actionPill);
      itemBtn.addEventListener('click', () => {
        if (!canAccess(lang.id)) {
          showToast('Access denied: yeh language LOCKED hai.');
          return;
        }
        launchLesson(lang, meta, uMeta.id, lesson, isReviewMode, totalLessonsCount);
      });

      lessonList.appendChild(itemBtn);
    }

    unitCard.appendChild(lessonList);

    // Unit Boss Test Section
    const bossRow = document.createElement('div');
    bossRow.className = 'boss-row';
    const bossResult = getUnitBossResult(lang.id, uMeta.id);
    const allLessonsDone = lessons.length > 0 && completedInUnit === lessons.length;

    const bossBtn = document.createElement('button');
    bossBtn.type = 'button';
    bossBtn.className = `btn btn-full ${bossResult ? 'btn-secondary' : 'btn-primary'}`;
    bossBtn.disabled = !allLessonsDone;

    if (bossResult) {
      bossBtn.textContent = `Boss Passed (${bossResult.bestAccuracy}%) • Dubara Do`;
    } else if (allLessonsDone) {
      bossBtn.textContent = `⚔️ Unit Boss Test (${BOSS_PASS_MARK}% Pass)`;
    } else {
      bossBtn.textContent = `⚔️ Boss Test Locked (${completedInUnit}/${lessons.length} lessons done)`;
    }

    bossBtn.addEventListener('click', () => {
      if (!canAccess(lang.id) || !allLessonsDone) return;
      launchUnitBossTest(lang, meta, uMeta.id, unitData);
    });

    bossRow.appendChild(bossBtn);
    unitCard.appendChild(bossRow);
    workspaceUnitsEl.appendChild(unitCard);
  }

  // Final Language Mastery Test Card (sirf ACTIVE language ke liye)
  if (status === LOCK_STATES.ACTIVE && loadedUnits.length > 0) {
    const passedUnits = loadedUnits.filter(({ uMeta }) =>
      isUnitBossPassed(lang.id, uMeta.id)
    ).length;
    const allUnitsBossPassed = passedUnits === loadedUnits.length;

    workspaceMasteryEl.className = 'card mastery-card';
    const mTitle = document.createElement('h3');
    mTitle.textContent = `🏆 ${lang.name} Mastery Test (${appConfig.masteryPassMark || 80}% Pass)`;

    const mDesc = document.createElement('p');
    mDesc.className = 'helper-text';
    mDesc.textContent = allUnitsBossPassed
      ? `Sabhi ${loadedUnits.length} units ke Boss Tests clear ho chuke hain! Ab Mastery Test dekar ${lang.name} ko MASTERED mark kar sakte ho.`
      : `Mastery Test kholne ke liye sabhi units ke Boss Tests pass karo (${passedUnits}/${loadedUnits.length} clear).`;

    const mBtn = document.createElement('button');
    mBtn.type = 'button';
    mBtn.className = 'btn btn-primary btn-full';
    mBtn.disabled = !allUnitsBossPassed;
    mBtn.textContent = allUnitsBossPassed
      ? `Start ${lang.name} Mastery Test`
      : `Mastery Test Locked (${passedUnits}/${loadedUnits.length} Boss Tests)`;
    mBtn.addEventListener('click', () => {
      if (!canAccess(lang.id) || !allUnitsBossPassed) return;
      launchMasteryTest(lang, meta, loadedUnits);
    });

    workspaceMasteryEl.append(mTitle, mDesc, mBtn);
  }
}

function renderHomeStatsBar() {
  const game = getGameSnapshot();
  homeStatsBarEl.innerHTML = '';

  const streakTile = document.createElement('div');
  streakTile.className = 'stat-tile';
  const sVal = document.createElement('div');
  sVal.className = 'stat-value';
  sVal.textContent = `🔥 ${game.streak.current}d`;
  const sLab = document.createElement('div');
  sLab.className = 'stat-label';
  sLab.textContent = `Streak (Best ${game.streak.best}d)`;
  streakTile.append(sVal, sLab);

  const levelTile = document.createElement('div');
  levelTile.className = 'stat-tile';
  const lVal = document.createElement('div');
  lVal.className = 'stat-value';
  lVal.textContent = `⭐ Lvl ${game.levelInfo.level}`;
  const lLab = document.createElement('div');
  lLab.className = 'stat-label';
  lLab.textContent = `${game.levelInfo.xpIntoLevel}/${game.levelInfo.xpNeededForNext} XP`;
  const track = document.createElement('div');
  track.className = 'level-mini-track';
  const fill = document.createElement('div');
  fill.className = 'level-mini-fill';
  fill.style.width = `${game.levelInfo.progressPercent}%`;
  track.appendChild(fill);
  levelTile.append(lVal, lLab, track);

  const xpTile = document.createElement('div');
  xpTile.className = 'stat-tile';
  const xVal = document.createElement('div');
  xVal.className = 'stat-value';
  xVal.textContent = `⚡ ${game.xp}`;
  const xLab = document.createElement('div');
  xLab.className = 'stat-label';
  xLab.textContent = 'Accuracy XP';
  xpTile.append(xVal, xLab);

  homeStatsBarEl.append(streakTile, levelTile, xpTile);
}

function collectAssessmentExercises(unitsList, maxItems = 10) {
  const pool = [];
  for (const unitData of unitsList) {
    for (const lesson of unitData.lessons || []) {
      for (const ex of lesson.exercises || []) {
        if (ex.type !== 'listen_see') {
          pool.push({ ...ex });
        }
      }
    }
  }
  // Fisher-Yates shuffle
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, Math.min(maxItems, pool.length));
}

function launchUnitBossTest(lang, meta, unitId, unitData) {
  const exercises = collectAssessmentExercises([unitData], 8);
  if (exercises.length === 0) {
    showToast('Boss test ke liye exercises nahi mili.');
    return;
  }

  hideAllViews();
  viewLesson.classList.remove('hidden');

  startLessonSession({
    container: viewLesson,
    lang,
    meta,
    lesson: {
      id: `boss-${unitId}`,
      title: `${unitData.title} — Boss Test`,
      needsReview: unitData.needsReview,
      exercises
    },
    isReviewMode: false,
    sessionBadge: `⚔️ Boss Test (${BOSS_PASS_MARK}% Pass)`,
    summaryTitle: 'Boss Test Result',
    exitLabel: 'Workspace Par Wapas Jaao',
    onExit: () => openLanguage(lang.id),
    onComplete: ({ accuracy }) => {
      const res = recordUnitBossAttempt(lang.id, unitId, accuracy);
      showToast(
        res.passed
          ? `Boss Test Pass (${accuracy}%)! +${res.earnedXp} XP`
          : `Score ${accuracy}% raha (${res.required}% chahiye). +${res.earnedXp} XP`
      );
    }
  });
}

function launchMasteryTest(lang, meta, loadedUnits) {
  const exercises = collectAssessmentExercises(
    loadedUnits.map((u) => u.unitData),
    12
  );
  if (exercises.length === 0) {
    showToast('Mastery test ke liye exercises nahi mili.');
    return;
  }

  hideAllViews();
  viewLesson.classList.remove('hidden');

  startLessonSession({
    container: viewLesson,
    lang,
    meta,
    lesson: {
      id: `mastery-${lang.id}`,
      title: `${lang.name} Mastery Test`,
      needsReview: false,
      exercises
    },
    isReviewMode: false,
    sessionBadge: `🏆 Mastery Test (${appConfig.masteryPassMark || 80}% Pass)`,
    summaryTitle: `${lang.name} Mastery Test Result`,
    exitLabel: 'Home Par Jaao',
    onExit: () => showHome(),
    onComplete: ({ accuracy }) => {
      const res = submitMasteryResult(lang.id, accuracy);
      const passed = Boolean(res.ok && res.passed);
      const xpRes = awardMasteryTestXp(accuracy, passed);
      showToast(
        passed
          ? `Mubarak! ${lang.name} MASTERED (${accuracy}%)! +${xpRes.earnedXp} XP`
          : `Score ${accuracy}% raha — Mastery ke liye ${appConfig.masteryPassMark || 80}% chahiye.`
      );
    }
  });
}

function renderReviewSection(container, { lang, stats, title, showBoxes, returnTo }) {
  container.innerHTML = '';

  const head = document.createElement('div');
  head.className = 'review-card-head';

  const heading = document.createElement(showBoxes ? 'h3' : 'h2');
  heading.textContent = title;

  const duePill = document.createElement('span');
  duePill.className = `pill ${stats.due > 0 ? 'pill-paused' : 'pill-active'}`;
  duePill.textContent = `${stats.due} Due Today`;

  head.append(heading, duePill);
  container.appendChild(head);

  if (stats.total === 0) {
    const empty = document.createElement('p');
    empty.className = 'helper-text';
    empty.textContent =
      'Abhi review deck khaali hai. Pehle koi 1 lesson complete karo, uske words/akshar apne aap Box 1 mein aa jaayenge.';
    container.appendChild(empty);
    return;
  }

  const summary = document.createElement('p');
  summary.className = 'helper-text';
  summary.textContent =
    stats.due > 0
      ? `${stats.total} learned items mein se ${stats.due} aaj review ke liye ready hain.`
      : `Aaj ke sabhi due items complete ho chuke hain! (${stats.total} learned items)`;
  container.appendChild(summary);

  if (showBoxes) {
    const grid = document.createElement('div');
    grid.className = 'leitner-grid';
    for (let boxNum = 1; boxNum <= 5; boxNum += 1) {
      const cell = document.createElement('div');
      cell.className = 'leitner-box';

      const bLabel = document.createElement('div');
      bLabel.className = 'leitner-box-num';
      bLabel.textContent = `Box ${boxNum}`;

      const bCount = document.createElement('div');
      bCount.className = 'leitner-box-count';
      bCount.textContent = String(stats.boxes[boxNum] || 0);

      const bDays = document.createElement('div');
      bDays.className = 'leitner-box-days';
      bDays.textContent = `${BOX_INTERVAL_DAYS[boxNum]}d`;

      cell.append(bLabel, bCount, bDays);
      grid.appendChild(cell);
    }
    container.appendChild(grid);
  }

  if (stats.due > 0) {
    const startDueBtn = document.createElement('button');
    startDueBtn.type = 'button';
    startDueBtn.className = 'btn btn-primary btn-full';
    startDueBtn.textContent = `Start Daily Review (${stats.due} cards)`;
    startDueBtn.addEventListener('click', () =>
      launchSrsReview(lang, { practiceAll: false, returnTo })
    );
    container.appendChild(startDueBtn);
  } else {
    const practiceAllBtn = document.createElement('button');
    practiceAllBtn.type = 'button';
    practiceAllBtn.className = 'btn btn-secondary btn-full';
    practiceAllBtn.textContent = `Extra Practice (${stats.total} cards)`;
    practiceAllBtn.addEventListener('click', () =>
      launchSrsReview(lang, { practiceAll: true, returnTo })
    );
    container.appendChild(practiceAllBtn);
  }
}

async function launchSrsReview(lang, { practiceAll, returnTo }) {
  if (!canAccess(lang.id)) {
    showToast('Access denied: yeh language LOCKED hai.');
    return;
  }

  const cards = practiceAll ? getAllLearnedCards(lang.id) : getDueCards(lang.id);
  if (cards.length === 0) {
    showToast('Review ke liye koi card nahi mila.');
    return;
  }

  try {
    const meta = await loadLanguageMeta(lang);
    const exerciseById = {};

    for (const uMeta of meta.units || []) {
      const unitData = await loadUnitFile(lang, uMeta);
      for (const lesson of unitData.lessons || []) {
        for (const ex of lesson.exercises || []) {
          exerciseById[ex.id] = ex;
        }
      }
    }

    const reviewExercises = [];
    for (const card of cards) {
      const ex = exerciseById[card.exerciseId];
      if (ex) {
        reviewExercises.push({
          ...ex,
          _boxLabel: `Leitner Box ${card.box}`
        });
      }
    }

    if (reviewExercises.length === 0) {
      showToast('Matching review exercises load nahi ho paaye.');
      return;
    }

    hideAllViews();
    viewLesson.classList.remove('hidden');

    startLessonSession({
      container: viewLesson,
      lang,
      meta,
      lesson: {
        id: `srs-${lang.id}`,
        title: `${lang.name} Review`,
        needsReview: false,
        exercises: reviewExercises
      },
      isReviewMode: false,
      sessionBadge: practiceAll ? 'Extra Practice' : 'Daily Review',
      summaryTitle: practiceAll ? 'Extra Practice Complete!' : 'Daily Review Complete!',
      exitLabel: returnTo === 'home' ? 'Home Par Wapas Jaao' : 'Workspace Par Wapas Jaao',
      onExerciseResult: ({ exercise, isCorrect }) => {
        if (practiceAll) {
          // Extra practice boxes nahi chhedti jab tak card actually due na ho,
          // lekin agar galat hua toh Box 1 par laa deti hai taaki kamzor card yaad rahe
          if (!isCorrect) {
            recordCardReview(lang.id, exercise.id, false);
            return { note: 'Box 1 mein wapas gaya' };
          }
          return { note: 'Extra practice (due date unchanged)' };
        }

        const res = recordCardReview(lang.id, exercise.id, isCorrect);
        const xpRes = awardReviewCardXp(isCorrect);
        if (!res) return null;
        return {
          note: isCorrect
            ? `Box ${res.oldBox} → Box ${res.newBox} (${res.intervalDays}d) • +${xpRes.earnedXp} XP`
            : `Wapas Box 1 (aaj dubara practice)`
        };
      },
      onExit: () => (returnTo === 'home' ? showHome() : openLanguage(lang.id)),
      onComplete: () => {
        // SRS & XP har card par update ho chuke hain
      }
    });
  } catch (err) {
    showToast(`Review start nahi hua: ${err.message}`);
  }
}

function launchLesson(lang, meta, unitId, lesson, isReviewMode, totalLessonsCount) {
  hideAllViews();
  viewLesson.classList.remove('hidden');

  startLessonSession({
    container: viewLesson,
    lang,
    meta,
    lesson,
    isReviewMode,
    onExit: () => openLanguage(lang.id),
    onComplete: ({ lessonId, accuracy }) => {
      saveLessonResult(lang.id, lessonId, accuracy);
      enrollLessonCards(lang.id, unitId, lesson);
      const xpRes = awardLessonXp(accuracy);
      const pct = computeLanguageProgressPercent(lang.id, totalLessonsCount);
      setLanguageProgress(lang.id, pct);
      showToast(`Lesson complete! Accuracy: ${accuracy}% • +${xpRes.earnedXp} XP`);
    }
  });
}

function openSettings() {
  hideAllViews();
  viewSettings.classList.remove('hidden');
  switchFormStarted = false;
  switchWaitRemaining = getSwitchWaitSeconds();
  renderSettingsSwitchPanel();
}

function clearSwitchTimer() {
  if (switchTimerInterval) {
    clearInterval(switchTimerInterval);
    switchTimerInterval = null;
  }
}

function renderSettingsSwitchPanel() {
  clearSwitchTimer();
  switchPanelBodyEl.innerHTML = '';

  const snapshot = getSnapshot();
  const activeId = getActiveLanguageId();

  if (!activeId || !languageById[activeId]) {
    const p = document.createElement('p');
    p.className = 'helper-text';
    p.textContent = 'Abhi koi ACTIVE language nahi hai.';
    switchPanelBodyEl.appendChild(p);
    return;
  }

  const activeLang = languageById[activeId];
  const nextId = getNextLanguageId(activeId);
  const progress = snapshot.languages[activeId]?.progressPercent ?? 0;

  if (!nextId || !languageById[nextId]) {
    const p = document.createElement('p');
    p.className = 'helper-text';
    p.textContent = `${activeLang.name} order ki aakhri language hai. Iske baad koi aur language nahi hai.`;
    switchPanelBodyEl.appendChild(p);
    return;
  }

  const nextLang = languageById[nextId];

  const info = document.createElement('div');
  info.className = 'info-box';
  info.innerHTML = '';
  const line1 = document.createElement('div');
  line1.textContent = `Current Active: ${activeLang.name} (${progress}% complete)`;
  const line2 = document.createElement('div');
  line2.textContent = `Next in Order: ${nextLang.name}`;
  info.append(line1, line2);
  switchPanelBodyEl.appendChild(info);

  if (!switchFormStarted) {
    const startBtn = document.createElement('button');
    startBtn.type = 'button';
    startBtn.className = 'btn btn-secondary btn-full';
    startBtn.textContent = `Switch to ${nextLang.name} early...`;
    startBtn.addEventListener('click', () => {
      switchFormStarted = true;
      switchWaitRemaining = getSwitchWaitSeconds();
      renderSettingsSwitchPanel();
      startSwitchCountdown();
    });
    switchPanelBodyEl.appendChild(startBtn);
    return;
  }

  const expectedPhrase = getExpectedPausePhrase(activeId);

  const instr = document.createElement('p');
  instr.className = 'helper-text';
  instr.textContent = `Confirm karne ke liye neeche diya sentence likho aur ${getSwitchWaitSeconds()} second ruko:`;

  const phraseBox = document.createElement('code');
  phraseBox.className = 'phrase-box';
  phraseBox.textContent = expectedPhrase;

  const timerBadge = document.createElement('div');
  timerBadge.id = 'switch-timer-badge';
  timerBadge.className = 'timer-badge';
  timerBadge.textContent = `Wait timer: ${switchWaitRemaining}s baaki`;

  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'text-input';
  input.placeholder = expectedPhrase;
  input.autocomplete = 'off';
  input.autocapitalize = 'off';

  const confirmBtn = document.createElement('button');
  confirmBtn.id = 'btn-confirm-switch';
  confirmBtn.type = 'button';
  confirmBtn.className = 'btn btn-primary btn-full';
  confirmBtn.textContent = `Confirm Switch -> ${nextLang.name}`;
  confirmBtn.disabled = true;

  const updateConfirmState = () => {
    const matches = input.value.trim().toLowerCase() === expectedPhrase.toLowerCase();
    confirmBtn.disabled = !(matches && switchWaitRemaining === 0);
  };

  input.addEventListener('input', updateConfirmState);

  confirmBtn.addEventListener('click', () => {
    const res = switchToNextEarly(input.value, switchWaitRemaining === 0);
    if (res.ok) {
      showToast(`${activeLang.name} PAUSED ho gayi. ${nextLang.name} ab ACTIVE hai.`);
      showHome();
    } else {
      showToast(res.error);
    }
  });

  switchPanelBodyEl.append(instr, phraseBox, timerBadge, input, confirmBtn);
}

function startSwitchCountdown() {
  clearSwitchTimer();
  switchTimerInterval = setInterval(() => {
    if (switchWaitRemaining > 0) {
      switchWaitRemaining -= 1;
    }

    const badge = document.getElementById('switch-timer-badge');
    const confirmBtn = document.getElementById('btn-confirm-switch');
    const input = switchPanelBodyEl.querySelector('input');

    if (badge) {
      badge.textContent =
        switchWaitRemaining > 0
          ? `Wait timer: ${switchWaitRemaining}s baaki`
          : 'Wait timer poora hua!';
    }

    if (confirmBtn && input) {
      const expectedPhrase = getExpectedPausePhrase(getActiveLanguageId());
      const matches = input.value.trim().toLowerCase() === expectedPhrase.toLowerCase();
      confirmBtn.disabled = !(matches && switchWaitRemaining === 0);
    }

    if (switchWaitRemaining <= 0) {
      clearSwitchTimer();
    }
  }, 1000);
}

function handleResetApp() {
  const confirmed = window.confirm(
    'Kya tum sach mein saari progress reset karna chahte ho? Marathi dubara ACTIVE hogi aur baaki sab LOCKED.'
  );
  if (!confirmed) return;

  resetAllProgress();
  resetLessonProgress();
  resetSrsProgress();
  resetGameProgress();
  showToast('Progress reset ho gayi: Marathi ACTIVE, baaki sab LOCKED.');
  showHome();
}

init();
