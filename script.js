const WEEK = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const boxes = document.querySelectorAll('input[type="checkbox"]');
const sections = document.querySelectorAll('.day-section');

const now = new Date();
const todayDate = now.toDateString();
const todayName = WEEK[now.getDay()];

function localDateKey(d = new Date()) {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return d.getFullYear() + '-' + m + '-' + day;
}
const todayKey = localDateKey(now);

// Header date & weekday pill
document.getElementById('header-date').textContent = now.toLocaleDateString('en-IN', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});
document.getElementById('header-day-pill').textContent = todayName;

// ---------- Checkboxes & Day Tabs (if schedule exists) ----------
const tabsBox = document.getElementById('day-tabs');
if (tabsBox && sections.length) {
  function sectionOf(name) {
    return Array.from(sections).find(
      (s) => s.querySelector('h2').textContent.trim() === name
    );
  }
  const todaySection = sectionOf(todayName);

  const data = JSON.parse(localStorage.getItem('checks'));
  let saved = [];
  if (data && data.date === todayDate) {
    saved = data.state;
  }
  boxes.forEach((box, i) => {
    box.checked = saved[i] || false;
    box.disabled = !todaySection || !todaySection.contains(box);
  });

  boxes.forEach((box) => {
    box.addEventListener('change', () => {
      const state = Array.from(boxes).map((b) => b.checked);
      localStorage.setItem('checks', JSON.stringify({ date: todayDate, state }));
    });
  });

  function showDay(name) {
    sections.forEach((s) => {
      const sName = s.querySelector('h2').textContent.trim();
      s.style.display = sName === name ? 'block' : 'none';
    });
    tabsBox.querySelectorAll('button').forEach((b) => {
      b.classList.toggle('active', b.dataset.day === name);
    });
  }

  const weekOrder = WEEK.slice(1).concat(WEEK[0]); // Monday to Sunday
  weekOrder.forEach((name) => {
    const btn = document.createElement('button');
    btn.textContent = name.slice(0, 3);
    btn.dataset.day = name;
    if (name === todayName) btn.classList.add('today');
    btn.addEventListener('click', () => showDay(name));
    tabsBox.appendChild(btn);
  });
  showDay(todayName);
}

// ---------- Sahih al-Bukhari Sequential Daily Loop ----------
const BUKHARI_STORAGE_KEY = 'bukhariProgress';
const BUKHARI_PREVIEW_LIMIT = 360;

const hadithTextEl = document.getElementById('hadith-text');
const hadithRefEl = document.getElementById('hadith-ref');
const hadithBookEl = document.getElementById('hadith-book');
const hadithToggleBtn = document.getElementById('hadith-toggle');
const hadithPrevBtn = document.getElementById('hadith-prev');
const hadithNextBtn = document.getElementById('hadith-next');
const hadithTodayBtn = document.getElementById('hadith-today');

let bukhariList = [];
let todayBukhariIndex = 0;
let viewingIndex = 0;
let isExpanded = false;

function loadBukhariProgress(total) {
  let state = null;
  try {
    state = JSON.parse(localStorage.getItem(BUKHARI_STORAGE_KEY));
  } catch {
    state = null;
  }

  if (!state || typeof state.index !== 'number') {
    state = { index: 0, lastDate: todayKey };
    localStorage.setItem(BUKHARI_STORAGE_KEY, JSON.stringify(state));
    return 0;
  }

  let idx = ((state.index % total) + total) % total;
  if (state.lastDate !== todayKey) {
    // Advance exactly +1 sequential hadith per new calendar day, looping back to #1 after the end.
    idx = (idx + 1) % total;
    state = { index: idx, lastDate: todayKey };
    localStorage.setItem(BUKHARI_STORAGE_KEY, JSON.stringify(state));
  }
  return idx;
}

function renderBukhari() {
  if (!bukhariList.length) return;
  const item = bukhariList[viewingIndex];
  const total = bukhariList.length;
  const labelNum = item.n || (viewingIndex + 1);

  hadithRefEl.textContent = `#${labelNum} • ${viewingIndex + 1}/${total}`;
  if (item.b) {
    hadithBookEl.textContent = item.b;
    hadithBookEl.hidden = false;
  } else {
    hadithBookEl.hidden = true;
  }

  const fullText = item.t || '';
  const needsTruncate = fullText.length > BUKHARI_PREVIEW_LIMIT;
  if (needsTruncate && !isExpanded) {
    hadithTextEl.textContent = fullText.slice(0, BUKHARI_PREVIEW_LIMIT).trimEnd() + '…';
    hadithToggleBtn.textContent = 'Read full hadith';
    hadithToggleBtn.hidden = false;
  } else {
    hadithTextEl.textContent = fullText;
    if (needsTruncate) {
      hadithToggleBtn.textContent = 'Show less';
      hadithToggleBtn.hidden = false;
    } else {
      hadithToggleBtn.hidden = true;
    }
  }

  hadithTodayBtn.hidden = viewingIndex === todayBukhariIndex;
}

hadithToggleBtn.addEventListener('click', () => {
  isExpanded = !isExpanded;
  renderBukhari();
});

hadithPrevBtn.addEventListener('click', () => {
  if (!bukhariList.length) return;
  viewingIndex = (viewingIndex - 1 + bukhariList.length) % bukhariList.length;
  isExpanded = false;
  renderBukhari();
});

hadithNextBtn.addEventListener('click', () => {
  if (!bukhariList.length) return;
  viewingIndex = (viewingIndex + 1) % bukhariList.length;
  isExpanded = false;
  renderBukhari();
});

hadithTodayBtn.addEventListener('click', () => {
  viewingIndex = todayBukhariIndex;
  isExpanded = false;
  renderBukhari();
});

async function initBukhari() {
  try {
    const res = await fetch('./data/bukhari.json');
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const list = await res.json();
    if (!Array.isArray(list) || !list.length) throw new Error('Empty dataset');
    bukhariList = list;
    todayBukhariIndex = loadBukhariProgress(bukhariList.length);
    viewingIndex = todayBukhariIndex;
    renderBukhari();
  } catch {
    hadithRefEl.textContent = 'Offline';
    hadithTextEl.textContent =
      'Sahih al-Bukhari could not load yet. Connect to the internet once and refresh to save it offline.';
  }
}
initBukhari();

// ---------- Service Worker ----------
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js');
}

// ---------- Food & Groom Modal ----------
const FG = {
  "Fruits": ["Pineapple", "Apple", "Orange", "Papaya", "Guava", "Pomegranate", "Watermelon"],
  "Vegetables": ["Spinach", "Cauliflower", "Laukey", "Mushroom", "Kaddoo", "Cabbage", "Bhindi"],
  "Protein Foods": ["Chicken breast", "Eggs", "Paneer", "Dal", "Chana", "Curd"],
  "Healthy Drinks": ["Warm water", "Green tea", "Nimbu pani", "Coconut water"],
  "Chicken Salad Recipe": [
    "Ingredients: 150-200g boiled chicken, capsicum, cucumber, tomato, onion, lemon & salt",
    "1. Boil or pan-cook the chicken with salt and chilli",
    "2. Once cooled, cut it into small pieces",
    "3. Finely chop the vegetables",
    "4. Mix everything in a bowl and squeeze lemon juice on top"
  ],
  "Sprout Salad Recipe": [
    "Ingredients: 100-150g boiled moong sprouts, cucumber, tomato, onion, lemon & salt",
    "1. Add the chopped veggies to the boiled moong sprouts",
    "2. Add chaat masala",
    "3. Mix everything in a bowl and squeeze lemon juice on top"
  ],
  "Besan Chilla": [
    "Ingredients: Onion, tomato, chilli, besan",
    "1. Finely chop the onion, tomato, and chilli",
    "2. Make a thin paste of besan with water",
    "3. Mix the chopped ingredients into the besan paste",
    "4. Cook the chilla on a hot tawa"
  ],
  "Soya-chunk Salad Recipe": [
    "Ingredients: 50g curd, 50g soya chunks, cucumber, tomato, onion, capsicum, lemon & salt",
    "1. Add the chopped veggies to the boiled soya chunks",
    "2. Add curd",
    "3. Mix everything in a bowl and squeeze lemon juice on top"
  ],
  "Hair Care": [
    "Pumpkin seed oil — helps block DHT and is a silent performer",
    "Rosemary essential oil — mix it with coconut/almond oil before applying",
    "Bhringraj oil — an Ayurvedic OG for hair, known for supporting hair density",
    "Saw palmetto oil — a natural DHT blocker that not many people know about",
    "Kalonji oil — helps with scalp inflammation and dandruff-causing fungus"
  ],
  "Tooth Care": [
    "Ingredients:, 50g Fitkari, 10g Desi Mishri, 20g Haldi, 40g Laung, 80g Sendha namak",
    "1. make powder and cook on tawa till it become Ashes",
    "2. Add Mishri",
    "3. Add Haldi",
    "4. Add Roasted Laung",
    "5. Add Namak",
    "6. Make a Fine Powder",
    "7. Add Sarso ka tel for best results"
  ],
  "Eye care": [
    "Ingredient: 100g Chhoti ilaichi, 100g Sounf, 100g Badam, 50g kali Mirich, 50g misri",
    "1. make a fine Powder",
    "2. 1 TBSP in Morning, 1TBSP After Dinner",
    "3. Use Eyeglases while using Devices & dont stare screen continuosly"
  ],
  "Health Care": [
    "1. Foods for Muscle:",
    "Almonds, Chickpeas, Salmon, Spinach, Quinoa, Kidney Beans",
    "2. Foods for Brain:",
    "Walnut, Blueberry, Pumpkin Seeds, Fatty Fish, Dark Chocolate",
    "3. Foods for Skin:",
    "Paneer, Curd, Almonds, Sesame Seeds, Sardines, Fatty Fish, Orange, Tomato",
    "4. Foods for Testicles:",
    "Cranberries, Brazil Nuts, Salmon, Pumpkin Seeds, Almonds",
    "5. Foods for Heart:",
    "Olive oil, Salmon, Avocado, Garlic, Beets, Pomegranate, Blueberries, Chia Seeds",
    "6. Foods for Eyes:",
    "Spinach, Almonds, Carrot, Makhana, Moong Sprouts, Haldi, Sweet Potatao",
    "7. Foods for Lungs:",
    "Apple, Beetroot, Garlic, Red grapes, haldi, Ginger, Tulsi, Kale",
    "8. Foods for Stomach:",
    "Banana, Curd, Fennel Seeds, Papaya, Ajwain, Moong Dal, Lauki, Coriander seeds, Ginger, Jeera"
  ],
  "Healthy Munching": [
    "100g Pumpkin Seeds",
    "100g Chia Seeds",
    "100g Flax Seeds",
    "100g Sesame Seeds",
    "100g Watermelon Seeds",
    "100g Sunflower Seeds",
    "mix it well"
  ],
  "Laddoo recipe": [
    "Ingredients: Makhana 100g, Dates 250g, Jaggery 200g, Almonds 100g, Cashews 100g, Dry coconut 100g, Ghee 100g, Fenugreek seeds (methi dana) 50g, Edible gum (gond) 50g, Flax seeds 50g, Cardamom 5g, Nutmeg 1",
    "1. Dry roast the makhana until crispy",
    "2. Roast the almonds, cashews, dry coconut, and flax seeds separately on medium flame",
    "3. Lightly roast the fenugreek seeds and grind them (use only 1-2 tsp)",
    "4. Roast the gond in ghee until it puffs up, then crush it once cooled",
    "5. Remove the seeds from the dates and blend into a paste",
    "6. Melt the jaggery with 2-3 tsp of ghee until slightly thick",
    "7. Mix everything together and shape into laddoos",
    "8. Store in an airtight container"
  ]
};

const fgModal = document.getElementById('fg-modal');
const fgMenu = document.getElementById('fg-menu');
const fgList = document.getElementById('fg-list');
const fgTitle = document.getElementById('fg-title');
const fgBack = document.getElementById('fg-back');

function fgShowMenu() {
  fgTitle.textContent = 'Food & Groom';
  fgMenu.hidden = false;
  fgList.hidden = true;
  fgBack.hidden = true;
}

function fgShowList(name) {
  fgList.innerHTML = '';
  FG[name].forEach((item) => {
    const li = document.createElement('li');
    li.textContent = item;
    fgList.appendChild(li);
  });
  fgTitle.textContent = name;
  fgMenu.hidden = true;
  fgList.hidden = false;
  fgBack.hidden = false;
}

Object.keys(FG).forEach((name) => {
  const btn = document.createElement('button');
  btn.textContent = name;
  btn.addEventListener('click', () => fgShowList(name));
  fgMenu.appendChild(btn);
});

document.getElementById('fg-open').addEventListener('click', () => {
  fgModal.hidden = false;
  document.body.style.overflow = 'hidden';
  fgShowMenu();
});
function closeFg() {
  fgModal.hidden = true;
  document.body.style.overflow = '';
}
document.getElementById('fg-close').addEventListener('click', closeFg);
fgBack.addEventListener('click', fgShowMenu);
fgModal.addEventListener('click', (e) => {
  if (e.target === fgModal) closeFg();
});

// ---------- Diet Calculator Modal ----------
const calcModal = document.getElementById('calc-modal');
document.getElementById('calc-open').addEventListener('click', () => {
  calcModal.hidden = false;
  document.body.style.overflow = 'hidden';
});
function closeCalc() {
  calcModal.hidden = true;
  document.body.style.overflow = '';
}
document.getElementById('calc-close').addEventListener('click', closeCalc);
calcModal.addEventListener('click', (e) => {
  if (e.target === calcModal) closeCalc();
});

const CALC_IDS = ['height', 'weight', 'target', 'age', 'gender', 'activity'];
const cEl = (id) => document.getElementById('c-' + id);

const cSaved = JSON.parse(localStorage.getItem('calc')) || {};
CALC_IDS.forEach((id) => {
  if (cSaved[id] !== undefined) cEl(id).value = cSaved[id];
});

function calcDiet() {
  const h = parseFloat(cEl('height').value);
  const w = parseFloat(cEl('weight').value);
  const t = parseFloat(cEl('target').value);
  const age = parseFloat(cEl('age').value);
  const gender = cEl('gender').value;
  const act = parseFloat(cEl('activity').value);
  const out = document.getElementById('c-result');
  out.hidden = false;

  if (!(h > 0 && w > 0 && t > 0 && age > 0)) {
    out.innerHTML = '<p class="c-warn">Please enter valid height, weight, target weight, and age.</p>';
    return;
  }

  const vals = {};
  CALC_IDS.forEach((id) => (vals[id] = cEl(id).value));
  localStorage.setItem('calc', JSON.stringify(vals));

  const bmr = 10 * w + 6.25 * h - 5 * age + (gender === 'male' ? 5 : -161);
  const tdee = bmr * act;

  let goal = 'Maintain';
  let adj = 0;
  if (t < w - 0.5) { goal = 'Weight loss'; adj = -500; }
  else if (t > w + 0.5) { goal = 'Weight gain'; adj = 300; }

  const floor = Math.max(bmr, gender === 'male' ? 1500 : 1200);
  const cal = Math.round(Math.max(tdee + adj, floor) / 10) * 10;

  const refW = goal === 'Weight loss' ? t : w;
  const protein = Math.round(1.8 * refW);
  const fat = Math.round((cal * 0.25) / 9);
  const carbs = Math.max(0, Math.round((cal - protein * 4 - fat * 9) / 4));
  const fiber = Math.max(25, Math.round((cal / 1000) * 14));
  const water = (0.035 * w).toFixed(1);

  const weekly = ((cal - tdee) * 7) / 7700;
  let timeLine = '';
  if (goal !== 'Maintain' && Math.abs(weekly) > 0.05) {
    const weeks = Math.ceil(Math.abs(t - w) / Math.abs(weekly));
    timeLine = 'Estimate: ~' + Math.abs(weekly).toFixed(2) + ' kg/week, ~' + weeks + ' weeks to target.';
  }

  const bmiTarget = t / ((h / 100) * (h / 100));
  const warn = bmiTarget < 18.5
    ? '<p class="c-warn">Target weight BMI is ' + bmiTarget.toFixed(1) + ', which is underweight. Please review your target or consult a doctor/dietitian.</p>'
    : '';

  out.innerHTML =
    '<div class="c-cards">' +
      '<div class="c-card"><b>' + cal + '</b><span>Calories / day</span></div>' +
      '<div class="c-card"><b>' + protein + ' g</b><span>Protein</span></div>' +
      '<div class="c-card"><b>' + carbs + ' g</b><span>Carbs</span></div>' +
      '<div class="c-card"><b>' + fat + ' g</b><span>Fats</span></div>' +
      '<div class="c-card"><b>' + fiber + ' g</b><span>Fiber</span></div>' +
      '<div class="c-card"><b>' + water + ' L</b><span>Water</span></div>' +
    '</div>' +
    '<p class="c-note">Goal: ' + goal + ' | BMR: ' + Math.round(bmr) + ' | Maintenance: ' + Math.round(tdee) + ' kcal<br>' + timeLine + '</p>' +
    warn +
    '<p class="c-note">This is an estimate (Mifflin-St Jeor formula). Track for 2-3 weeks and adjust calories slightly if your weight does not change.</p>';
}

document.getElementById('c-go').addEventListener('click', calcDiet);
document.getElementById('c-reset').addEventListener('click', () => {
  ['height', 'weight', 'target', 'age'].forEach((id) => (cEl(id).value = ''));
  cEl('gender').value = 'male';
  cEl('activity').value = '1.55';
  localStorage.removeItem('calc');
  const out = document.getElementById('c-result');
  out.hidden = true;
  out.innerHTML = '';
});

// ---------- MLL & Gym Overlays ----------
const mllOverlay = document.getElementById('mll-overlay');
const mllFrame = document.getElementById('mll-frame');
function openMll() {
  if (!mllFrame.getAttribute('src')) {
    mllFrame.setAttribute('src', mllFrame.dataset.src);
  }
  mllOverlay.hidden = false;
  document.body.style.overflow = 'hidden';
}
function closeMll() {
  mllOverlay.hidden = true;
  document.body.style.overflow = '';
}
document.getElementById('mll-open').addEventListener('click', openMll);
document.getElementById('mll-close').addEventListener('click', closeMll);

const gymOverlay = document.getElementById('gym-overlay');
const gymFrame = document.getElementById('gym-frame');
function openGym() {
  if (!gymFrame.getAttribute('src')) {
    gymFrame.setAttribute('src', gymFrame.dataset.src);
  }
  gymOverlay.hidden = false;
  document.body.style.overflow = 'hidden';
}
function closeGym() {
  gymOverlay.hidden = true;
  document.body.style.overflow = '';
}
document.getElementById('gym-open').addEventListener('click', openGym);
document.getElementById('gym-close').addEventListener('click', closeGym);

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (!gymOverlay.hidden) closeGym();
    if (!mllOverlay.hidden) closeMll();
    if (!calcModal.hidden) closeCalc();
    if (!fgModal.hidden) closeFg();
  }
});
