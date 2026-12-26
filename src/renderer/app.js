const THEME_PRESETS = [
  {
    id: 'bridge',
    nameEn: "Captain’s Bridge",
    nameKa: 'კაპიტნის ხიდური',
    bg: '#040e19',
    surfaceRgb: '11, 30, 47',
    surface2Rgb: '20, 46, 65',
    primary: '#19c7c2',
    aura1: '#095472',
    aura2: '#183564',
    aura3: '#07706f',
  },
  {
    id: 'midnight',
    nameEn: 'Midnight Aurora',
    nameKa: 'შუაღამის ავრორა',
    bg: '#080c14',
    surfaceRgb: '17, 24, 39',
    surface2Rgb: '26, 35, 54',
    primary: '#3b82f6',
    aura1: '#1d4ed8',
    aura2: '#6d28d9',
    aura3: '#047857',
  },
  {
    id: 'ocean',
    nameEn: 'Deep Ocean',
    nameKa: 'ღრმა ოკეანე',
    bg: '#041019',
    surfaceRgb: '9, 25, 38',
    surface2Rgb: '14, 37, 56',
    primary: '#06b6d4',
    aura1: '#0284c7',
    aura2: '#0d9488',
    aura3: '#1e40af',
  },
  {
    id: 'cyber',
    nameEn: 'Cyber Nebula',
    nameKa: 'კიბერ ნებულა',
    bg: '#0d0718',
    surfaceRgb: '24, 15, 42',
    surface2Rgb: '36, 22, 62',
    primary: '#a855f7',
    aura1: '#9333ea',
    aura2: '#ec4899',
    aura3: '#3b82f6',
  },
  {
    id: 'emerald',
    nameEn: 'Emerald Matrix',
    nameKa: 'ზურმუხტის მატრიცა',
    bg: '#06120e',
    surfaceRgb: '11, 29, 23',
    surface2Rgb: '17, 42, 34',
    primary: '#10b981',
    aura1: '#059669',
    aura2: '#0284c7',
    aura3: '#15803d',
  },
  {
    id: 'sunset',
    nameEn: 'Sunset Horizon',
    nameKa: 'მზის ჩასვლა',
    bg: '#160b12',
    surfaceRgb: '32, 17, 26',
    surface2Rgb: '48, 25, 38',
    primary: '#f43f5e',
    aura1: '#e11d48',
    aura2: '#f59e0b',
    aura3: '#7c3aed',
  },
  {
    id: 'obsidian',
    nameEn: 'Minimal Obsidian',
    nameKa: 'მინიმალისტური შავი',
    bg: '#09090b',
    surfaceRgb: '20, 20, 24',
    surface2Rgb: '30, 30, 36',
    primary: '#6366f1',
    aura1: '#27272a',
    aura2: '#18181b',
    aura3: '#3f3f46',
  },
  {
    id: 'arctic',
    nameEn: 'Arctic Horizon',
    nameKa: 'არქტიკული ჰორიზონტი',
    bg: '#07131e',
    surfaceRgb: '14, 29, 44',
    surface2Rgb: '22, 43, 64',
    primary: '#38bdf8',
    aura1: '#0284c7',
    aura2: '#6366f1',
    aura3: '#0ea5e9',
  },
  {
    id: 'bioluminescent',
    nameEn: 'Bioluminescent Sea',
    nameKa: 'ბიოლუმინესცენტური ზღვა',
    bg: '#031214',
    surfaceRgb: '8, 28, 32',
    surface2Rgb: '13, 42, 48',
    primary: '#14b8a6',
    aura1: '#0d9488',
    aura2: '#2563eb',
    aura3: '#06b6d4',
  },
];

const ACCENT_SWATCHES = ['#19c7c2', '#3b82f6', '#06b6d4', '#10b981', '#8b5cf6', '#f43f5e', '#f59e0b'];

const GOAL_GRADES = [
  { letter: 'A', min: 91 },
  { letter: 'B', min: 81 },
  { letter: 'C', min: 71 },
  { letter: 'D', min: 61 },
  { letter: 'E', min: 51 },
];

function getGoalsStorageKey(username) {
  const clean = String(username || '').trim();
  return clean ? `bsma_goals_${clean}` : 'bsma_goals';
}

function loadSavedGoals(username = '') {
  try {
    const key = getGoalsStorageKey(username);
    let raw = localStorage.getItem(key);
    if (!raw && username && localStorage.getItem('bsma_goals_migrated') !== '1') {
      const legacy = localStorage.getItem('bsma_goals');
      if (legacy) {
        localStorage.setItem(key, legacy);
        localStorage.setItem('bsma_goals_migrated', '1');
        raw = legacy;
      }
    }
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

const defaultTheme = {
  presetId: 'bridge',
  primary: '#19c7c2',
  wallpaper: '',
  blur: 16,
  dim: 45,
  cardOpacity: 78,
  animations: true,
  auraEnabled: true,
  particlesEnabled: true,
};

function debounce(fn, waitMs = 150) {
  let timer = null;
  const wrapped = (...args) => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      fn(...args);
    }, waitMs);
  };
  wrapped.cancel = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  };
  return wrapped;
}

function loadSavedTheme() {
  try {
    const raw = localStorage.getItem('bsma_theme');
    return raw ? { ...defaultTheme, ...JSON.parse(raw) } : { ...defaultTheme };
  } catch {
    return { ...defaultTheme };
  }
}

const state = {
  lang: localStorage.getItem('bsma_lang') || 'en',
  theme: loadSavedTheme(),
  goals: {},
  username: '',
  savedAccounts: [],
  sessionEpoch: 0,
  data: null,
  analyzedCache: new Map(),
  dirtyTabs: new Set(['overview', 'marks', 'analytics', 'study', 'tests', 'attendance', 'goals', 'program', 'exams', 'customize', 'schedule', 'lms', 'inbox', 'services', 'library']),
  previousScores: {},
  selectedSemester: null,
  programSemester: 'ALL',
  programSearch: '',
  testsFilter: 'UPCOMING',
  selectedWeek: 'AUTO',
  detectedWeek: 7,
  syllabusesByBookId: {},
  scanningSyllabuses: false,
  activeTab: 'overview',
  syncTimer: null,
  activeSyllabusBook: null,
  appVersion: '',
  updateInfo: null,
  updateDismissed: false,
  updateDownloading: false,
  updateProgressPct: 0,
  licenseStatus: null,
  portalCache: {},
  prevUnreadCounts: null,
  examType: 3,
};

// DOM refs
const loginView = document.getElementById('login-view');
const appView = document.getElementById('app-view');
const loginCard3d = document.getElementById('login-card-3d');
const loginForm = document.getElementById('login-form');
const loginBtn = document.getElementById('login-btn');
const loginError = document.getElementById('login-error');
const loginStatus = document.getElementById('login-status');
const savedAccountsSection = document.getElementById('saved-accounts-section');
const savedAccountsList = document.getElementById('saved-accounts-list');
const usernameInput = document.getElementById('username');
const passwordInput = document.getElementById('password');
const savedPassHint = document.getElementById('saved-pass-hint');
const togglePasswordBtn = document.getElementById('toggle-password-btn');
const loginLicensePill = document.getElementById('login-license-pill');
const sidebarLicensePill = document.getElementById('sidebar-license-pill');
const licenseModal = document.getElementById('license-modal');
const licenseModalTitle = document.getElementById('license-modal-title');
const licenseStatusBadge = document.getElementById('license-status-badge');
const licenseModalClose = document.getElementById('license-modal-close');
const licenseModalDesc = document.getElementById('license-modal-desc');
const licenseDeviceHint = document.getElementById('license-device-hint');
const licenseExpiryInfo = document.getElementById('license-expiry-info');
const licenseForm = document.getElementById('license-form');
const licenseKeyInput = document.getElementById('license-key-input');
const licensePasteBtn = document.getElementById('license-paste-btn');
const licenseRolePreview = document.getElementById('license-role-preview');
const licenseError = document.getElementById('license-error');
const licenseActivateBtn = document.getElementById('license-activate-btn');
const licenseSignoutBtn = document.getElementById('license-signout-btn');
const licenseClearBtn = document.getElementById('license-clear-btn');
const licenseWelcomeModal = document.getElementById('license-welcome-modal');
const welcomeCelebrationCard = document.getElementById('welcome-celebration-card');
const welcomeRoleIcon = document.getElementById('welcome-role-icon');
const welcomeRoleBadge = document.getElementById('welcome-role-badge');
const welcomeHeadline = document.getElementById('welcome-headline');
const welcomeSubtext = document.getElementById('welcome-subtext');
const welcomePlanVal = document.getElementById('welcome-plan-val');
const welcomeSerialVal = document.getElementById('welcome-serial-val');
const welcomeDeviceVal = document.getElementById('welcome-device-val');
const welcomeReplayConfettiBtn = document.getElementById('welcome-replay-confetti-btn');
const welcomeEnterBtn = document.getElementById('welcome-enter-btn');
const confettiCanvas = document.getElementById('confetti-canvas');
const smsField = document.getElementById('sms-field');
const cancelSmsBtn = document.getElementById('cancel-sms-btn');
const syncBtn = document.getElementById('sync-btn');
const syncError = document.getElementById('sync-error');
const toastBanner = document.getElementById('toast-banner');
const semesterSelect = document.getElementById('semester-select');
const autoSyncCheckbox = document.getElementById('auto-sync');
const switchAccountBtn = document.getElementById('switch-account-btn');
const logoutBtn = document.getElementById('logout-btn');
const subjectModal = document.getElementById('subject-modal');
const modalClose = document.getElementById('modal-close');
const syllabusModal = document.getElementById('syllabus-modal');
const sylModalClose = document.getElementById('syl-modal-close');
const sylDownloadBtn = document.getElementById('syl-download-btn');
const sylOpenBtn = document.getElementById('syl-open-btn');
const programSearchInput = document.getElementById('program-search');
const weekSelectStudy = document.getElementById('week-select-study');
const scanBtn = document.getElementById('scan-syllabuses-btn');
const loginVersionPill = document.getElementById('login-version-pill');
const loginUpdateSlot = document.getElementById('login-update-slot');
const appVersionLabel = document.getElementById('app-version-label');
const checkUpdateBtn = document.getElementById('check-update-btn');
const updateStatusMsg = document.getElementById('update-status-msg');
const updateBanner = document.getElementById('update-banner');
const updateBannerTitle = document.getElementById('update-banner-title');
const updateBannerVersions = document.getElementById('update-banner-versions');
const updateBannerNotes = document.getElementById('update-banner-notes');
const updateProgressWrap = document.getElementById('update-progress-wrap');
const updateProgressFill = document.getElementById('update-progress-fill');
const updateProgressText = document.getElementById('update-progress-text');
const updateNowBtn = document.getElementById('update-now-btn');
const updateNotesBtn = document.getElementById('update-notes-btn');
const updateLaterBtn = document.getElementById('update-later-btn');

function t(key, vars = {}) {
  const dict = window.I18N[state.lang] || window.I18N.en;
  let str = dict[key] ?? window.I18N.en[key] ?? key;
  for (const [k, v] of Object.entries(vars)) {
    str = str.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
  }
  return str;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

let toastTimer = null;
function showToast(msg) {
  toastBanner.textContent = msg;
  toastBanner.classList.remove('hidden');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastTimer = null;
    toastBanner.classList.add('hidden');
  }, 4000);
}

const saveThemeDebounced = debounce((th) => {
  try {
    localStorage.setItem('bsma_theme', JSON.stringify(th));
  } catch {
    // Ignore quota errors if huge wallpaper
  }
}, 250);

function applyTheme() {
  const th = state.theme;
  const preset = THEME_PRESETS.find((p) => p.id === th.presetId) || THEME_PRESETS[0];
  const root = document.documentElement.style;

  root.setProperty('--bg', preset.bg);
  root.setProperty('--surface-rgb', preset.surfaceRgb);
  root.setProperty('--surface-2-rgb', preset.surface2Rgb);
  root.setProperty('--primary', th.primary || preset.primary);
  root.setProperty('--aura-1', preset.aura1);
  root.setProperty('--aura-2', preset.aura2);
  root.setProperty('--aura-3', preset.aura3);
  root.setProperty('--glass-blur', `${th.blur}px`);
  root.setProperty('--bg-dim', (th.dim / 100).toFixed(2));
  root.setProperty('--card-alpha', (th.cardOpacity / 100).toFixed(2));

  const wp = document.getElementById('bg-wallpaper');
  if (th.wallpaper) {
    wp.style.backgroundImage = `url("${th.wallpaper}")`;
    wp.style.opacity = '1';
  } else {
    wp.style.backgroundImage = 'none';
    wp.style.opacity = '0';
  }

  const aura = document.getElementById('bg-aura');
  aura.classList.toggle('hidden', !th.auraEnabled);
  const bgCanvas = document.getElementById('bg-canvas');
  if (bgCanvas) {
    bgCanvas.classList.toggle('hidden', !(th.particlesEnabled && th.animations));
  }
  document.body.classList.toggle('anim-enabled', Boolean(th.animations));
  if (typeof window.__bsmaUpdateVfx === 'function') {
    window.__bsmaUpdateVfx();
  }

  saveThemeDebounced(th);
}

function getComponentDisplayName(comp) {
  const kaName = (comp?.name || '').trim();
  if (state.lang === 'ka') {
    return kaName || comp?.altName || 'კომპონენტი';
  }
  if (window.COMPONENT_NAME_EN && window.COMPONENT_NAME_EN[kaName]) {
    return window.COMPONENT_NAME_EN[kaName];
  }
  return comp?.altName || kaName || 'Component';
}

const ROMAN_WEEK_PAIRS = [
  ['XV', 15], ['XIV', 14], ['XIII', 13], ['XII', 12], ['XI', 11],
  ['X', 10], ['IX', 9], ['VIII', 8], ['VII', 7], ['VI', 6],
  ['V', 5], ['IV', 4], ['III', 3], ['II', 2], ['I', 1],
];

function parseWeekNumber(str) {
  if (!str) return null;
  const s = String(str).trim();
  const arabic =
    s.match(/(?:მე-?\s*)?(\d{1,2})\s*კვირ/i) ||
    s.match(/კვირ[ა-ჰ]*\s*(?:№|#)?\s*(\d{1,2})\b/i) ||
    s.match(/კვ\.?\s*(\d{1,2})\b/i) ||
    s.match(/\b(?:week|wk)\s*(?:#|no\.?)?\s*(\d{1,2})\b/i);
  if (arabic) {
    const n = Number(arabic[1]);
    if (n >= 1 && n <= 15) return n;
  }
  for (const [rom, num] of ROMAN_WEEK_PAIRS) {
    const romRe = new RegExp(`(?:^|\\b)${rom}(?:\\s*[-.)]*\\s*(?:კვირ|week)|\\s+კვ\\.?)`, 'i');
    const romAfter = new RegExp(`(?:კვირ[ა-ჰ]*|week)\\s*${rom}(?:\\b|$)`, 'i');
    if (romRe.test(s) || romAfter.test(s)) return num;
  }
  return null;
}

/**
 * Splits a component into its exact syllabus sub-items (by week/task)
 * so e.g. a 20-pt Case Study held in Week 5 (10 pts) and Week 11 (10 pts)
 * shows Week 5 = 10/10 (100%) and Week 11 = —/10 (Upcoming) instead of 10/20!
 */
function roundScore(val) {
  return Math.round((Number(val) || 0) * 100) / 100;
}

function getEffectiveBookScore(book, analyzed = null) {
  const an = analyzed || analyzeSubjectMarks(book);
  const rawBookScore = Number(book?.score);
  const bookScore = Number.isFinite(rawBookScore) ? rawBookScore : 0;
  const earned = Number(an?.earnedSoFar || 0);
  const summaryScore = Number(an?.summaryTotalScore || 0);
  return roundScore(Math.max(bookScore, earned, summaryScore));
}

function splitComponentBySyllabus(comp) {
  const subDefs = Array.isArray(comp?.data?.items) ? comp.data.items : [];
  const gradeEntries = Array.isArray(comp?.items) ? comp.items : [];
  const totalMax = Number(comp?.data?.maxScore || comp?.data?.weight || 0);
  const compCode = comp?.data?.component?.code || '';

  const usedEntryIndices = new Set();
  const matchedEntries = new Array(subDefs.length).fill(null);

  const hasDefKeys = subDefs.some((d) => d && (d.id !== undefined && d.id !== null || d.key !== undefined && d.key !== null));
  const numericKeys = gradeEntries
    .map((it) => (it && it.key !== undefined && it.key !== null && it.key !== '' ? Number(it.key) : NaN))
    .filter((n) => Number.isFinite(n));
  const usesOneBasedIndexKeys =
    !hasDefKeys &&
    subDefs.length > 1 &&
    numericKeys.length > 0 &&
    numericKeys.includes(subDefs.length) &&
    numericKeys.every((n) => Number.isInteger(n) && n >= 1 && n <= subDefs.length) &&
    !numericKeys.includes(0);

  // Pass 1: Exact key/ID/week/name match (never steals another task's grade by array position)
  subDefs.forEach((def, idx) => {
    if (!def) return;
    const defWeek = Number.isFinite(Number(def.week)) ? Number(def.week) : parseWeekNumber(def.name);
    const defNameNorm = String(def.name || '').trim().toLowerCase();

    for (let eIdx = 0; eIdx < gradeEntries.length; eIdx++) {
      if (usedEntryIndices.has(eIdx)) continue;
      const it = gradeEntries[eIdx];
      if (!it) continue;

      const idMatch =
        (def.id !== undefined && def.id !== null && (
          String(it.itemId) === String(def.id) ||
          String(it.componentItemId) === String(def.id) ||
          String(it.id) === String(def.id) ||
          String(it.key) === String(def.id)
        )) ||
        (def.key !== undefined && def.key !== null && it.key !== undefined && it.key !== null && String(it.key) === String(def.key));

      const itWeek = Number.isFinite(Number(it.week)) ? Number(it.week) : parseWeekNumber(it.name || it.label);
      const weekMatch = Boolean(defWeek && itWeek && defWeek === itWeek);
      const itNameNorm = String(it.name || it.label || '').trim().toLowerCase();
      const nameMatch = Boolean(defNameNorm && itNameNorm && defNameNorm === itNameNorm);

      if (idMatch || weekMatch || nameMatch) {
        matchedEntries[idx] = it;
        usedEntryIndices.add(eIdx);
        break;
      }
    }
  });

  // Pass 2: Explicit index key match (0-based by default, or 1-based if detected)
  subDefs.forEach((def, idx) => {
    if (matchedEntries[idx]) return;
    for (let eIdx = 0; eIdx < gradeEntries.length; eIdx++) {
      if (usedEntryIndices.has(eIdx)) continue;
      const it = gradeEntries[eIdx];
      if (!it || it.key === undefined || it.key === null || it.key === '') continue;
      const numKey = Number(it.key);
      if (!Number.isFinite(numKey)) continue;
      const targetIdx = usesOneBasedIndexKeys ? numKey - 1 : numKey;
      if (targetIdx === idx) {
        matchedEntries[idx] = it;
        usedEntryIndices.add(eIdx);
        break;
      }
    }
  });

  // Pass 3: Strictly keyless entries at matching index (or sole sub-item + sole entry)
  subDefs.forEach((def, idx) => {
    if (matchedEntries[idx]) return;
    if (subDefs.length === 1 && gradeEntries.length === 1 && !usedEntryIndices.has(0)) {
      matchedEntries[idx] = gradeEntries[0];
      usedEntryIndices.add(0);
      return;
    }
    const candidate = gradeEntries[idx];
    if (
      candidate &&
      !usedEntryIndices.has(idx) &&
      (candidate.key === undefined || candidate.key === null || candidate.key === '') &&
      !candidate.itemId &&
      !candidate.componentItemId
    ) {
      matchedEntries[idx] = candidate;
      usedEntryIndices.add(idx);
    }
  });

  const subItems = [];

  if (subDefs.length > 0) {
    subDefs.forEach((def, idx) => {
      const maxVal = Number(def.maxValue ?? def.weight ?? totalMax ?? 0);
      const weekNum = Number.isFinite(Number(def.week)) && Number(def.week) >= 1 && Number(def.week) <= 15
        ? Number(def.week)
        : parseWeekNumber(def.name);
      const entry = matchedEntries[idx] || undefined;
      let hasGrade = entry !== undefined && entry.value !== '' && entry.value !== null && entry.value !== undefined && Number.isFinite(Number(entry.value));
      let scoreVal = hasGrade ? Number(entry.value) : null;

      // Fallback if only 1 subDef and score is stored on comp.result
      if (!hasGrade && subDefs.length === 1 && comp.result !== '' && comp.result !== null && comp.result !== undefined && Number.isFinite(Number(comp.result))) {
        hasGrade = true;
        scoreVal = Number(comp.result);
      }

      let label = def.name || '';
      if (weekNum) {
        label = t('weekLabel', { w: weekNum });
      } else if (!label) {
        label = getComponentDisplayName(comp);
      }

      subItems.push({
        index: idx,
        weekNum,
        rawName: def.name || '',
        label,
        maxValue: maxVal,
        minLimit: Number(def.minLimit || 0),
        graded: hasGrade,
        score: scoreVal,
      });
    });
  } else if (totalMax > 0) {
    const hasGrade = comp.result !== '' && comp.result !== null && comp.result !== undefined && Number.isFinite(Number(comp.result));
    subItems.push({
      index: 0,
      weekNum: null,
      rawName: '',
      label: getComponentDisplayName(comp),
      maxValue: totalMax,
      minLimit: Number(comp?.data?.minLimit || 0),
      graded: hasGrade,
      score: hasGrade ? Number(comp.result) : null,
    });
  }

  const effectiveTotalMax = totalMax > 0
    ? totalMax
    : subItems.reduce((s, it) => s + Number(it.maxValue || 0), 0);
  const earnedSum = roundScore(subItems.reduce((s, it) => s + (it.graded ? Number(it.score || 0) : 0), 0));
  const gradedMaxSum = roundScore(subItems.reduce((s, it) => s + (it.graded ? Number(it.maxValue || 0) : 0), 0));

  return {
    title: getComponentDisplayName(comp),
    code: compCode,
    totalMax: effectiveTotalMax,
    earnedSum,
    gradedMaxSum,
    subItems,
  };
}

function isSummaryComponent(comp) {
  const code = comp?.data?.component?.code || '';
  return [
    'total',
    'total_before_the_final_exam_retake',
    'final_assessment',
    'result2',
    'final_exam_retake',
  ].includes(code);
}

function isAttendanceComponent(comp) {
  return comp?.componentType === 5 || comp?.altName === 'Attendance' || comp?.name === 'დასწრება';
}

function analyzeSubjectMarks(book) {
  const cacheKey = `${book.id}:${state.lang}`;
  if (state.analyzedCache.has(cacheKey)) {
    return state.analyzedCache.get(cacheKey);
  }

  const comps = state.data?.detailsByBookId?.[book.id] || [];
  const ratingComps = [];
  let midtermComp = null;
  let finalComp = null;

  let earnedSoFar = 0;
  let gradedMaxSoFar = 0;
  let summaryTotalScore = 0;
  const allSubTasks = [];

  for (const comp of comps) {
    if (isAttendanceComponent(comp)) continue;
    if (isSummaryComponent(comp)) {
      const resVal = Number(comp?.result);
      if (Number.isFinite(resVal) && resVal > summaryTotalScore) {
        summaryTotalScore = resVal;
      }
      continue;
    }
    const split = splitComponentBySyllabus(comp);
    if (split.totalMax <= 0) continue;

    earnedSoFar = roundScore(earnedSoFar + split.earnedSum);
    gradedMaxSoFar = roundScore(gradedMaxSoFar + split.gradedMaxSum);

    for (const sub of split.subItems) {
      allSubTasks.push({
        ...sub,
        bookId: book.id,
        subjectName: book.name,
        componentTitle: split.title,
        code: split.code,
      });
    }

    if (split.code === 'midterm' || comp.name === 'შუალედური გამოცდა') {
      midtermComp = split;
    } else if (split.code === 'final_examination' || comp.name === 'დასკვნითი გამოცდა') {
      finalComp = split;
    } else {
      ratingComps.push(split);
    }
  }

  // Fallback if details aren't loaded yet for older semester courses
  if (comps.length === 0 && Number(book.score || 0) > 0) {
    earnedSoFar = Number(book.score);
    gradedMaxSoFar = 100;
  }

  const accuracyPct = gradedMaxSoFar > 0 ? Math.round((earnedSoFar / gradedMaxSoFar) * 100) : null;
  const upcomingSubTasks = allSubTasks
    .filter((x) => !x.graded && x.weekNum !== null)
    .sort((a, b) => a.weekNum - b.weekNum);

  const result = {
    earnedSoFar,
    gradedMaxSoFar,
    summaryTotalScore,
    accuracyPct,
    ratingComps,
    midtermComp,
    finalComp,
    allSubTasks,
    nextTask: upcomingSubTasks[0] || null,
  };
  state.analyzedCache.set(cacheKey, result);
  return result;
}

function applyTranslations() {
  document.documentElement.lang = state.lang;
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    el.textContent = t(el.dataset.i18n);
  });
  document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
    el.placeholder = t(el.dataset.i18nPlaceholder);
  });
  document.querySelectorAll('[data-label]').forEach(el => {
    el.title = t(el.dataset.label);
    el.setAttribute('aria-label', el.title);
  });
  if (syncBtn.disabled) syncBtn.textContent = t('syncing');
  const langLabel = state.lang === 'en' ? 'EN  /  ქარ' : 'ქარ  /  EN';
  document.getElementById('login-lang-btn').textContent = langLabel;
  document.getElementById('app-lang-btn').textContent = langLabel;

  if (togglePasswordBtn) {
    togglePasswordBtn.title = t('togglePasswordLabel');
    togglePasswordBtn.setAttribute('aria-label', t('togglePasswordLabel'));
  }

  const activeNav = document.querySelector(`.nav-item[data-tab="${state.activeTab}"]`);
  if (activeNav) {
    const labelSpan = activeNav.querySelector('[data-i18n]');
    document.getElementById('page-title').textContent = labelSpan ? labelSpan.textContent.trim() : activeNav.textContent.trim();
  }
}

function toggleLanguage() {
  state.lang = state.lang === 'en' ? 'ka' : 'en';
  localStorage.setItem('bsma_lang', state.lang);
  state.analyzedCache.clear();
  applyTranslations();
  renderSavedAccounts();
  renderUpdateUI();
  renderLicenseUI();
  if (state.data) {
    renderAll();
  }
}

function getFilteredBooks() {
  const books = state.data?.card?.books || [];
  if (state.selectedSemester === 'ALL' || state.selectedSemester === null) return books;
  return books.filter((b) => String(b.semester) === String(state.selectedSemester));
}

function getCurrentSemesterBooks() {
  const books = state.data?.card?.books || [];
  if (state.data?.latestSemester !== null && state.data?.latestSemester !== undefined) {
    return books.filter((b) => b.semester === state.data.latestSemester);
  }
  return books;
}

function getGradeBadgeClass(result) {
  if (result === 'A' || result === 'B') return 'badge-green';
  if (result === 'C' || result === 'D') return 'badge-blue';
  if (result === 'E') return 'badge-amber';
  return 'badge-red';
}

const WEEK_ANCHOR_KEY = 'bsma_week_anchor_v1';
const DEFAULT_SEMESTER_MONDAY_ISO = '2026-10-05'; // Mon Oct 5, 2026 => Mon Nov 16, 2026 is Week 7

function getMondayStartMs(dateObj = new Date()) {
  const d = new Date(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate());
  const day = d.getDay(); // 0=Sun..6=Sat
  const diffToMon = (day + 6) % 7;
  d.setDate(d.getDate() - diffToMon);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function parseLocalMondayMs(isoStr) {
  const [y, m, d] = String(isoStr || '').split('-').map(Number);
  if (!y || !m || !d) return getMondayStartMs(new Date(2026, 9, 5));
  return new Date(y, m - 1, d, 0, 0, 0, 0).getTime();
}

function loadWeekAnchor() {
  try {
    const raw = localStorage.getItem(WEEK_ANCHOR_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Number.isFinite(parsed?.startMondayMs)) {
        return { startMondayMs: parsed.startMondayMs, manual: Boolean(parsed.manual) };
      }
    }
  } catch {
    // ignore
  }
  return { startMondayMs: parseLocalMondayMs(DEFAULT_SEMESTER_MONDAY_ISO), manual: false };
}

function computeCalendarWeek(anchor = loadWeekAnchor()) {
  const currentMonMs = getMondayStartMs(new Date());
  const diffWeeks = Math.floor((currentMonMs - anchor.startMondayMs) / (7 * 24 * 60 * 60 * 1000));
  return Math.min(15, Math.max(1, diffWeeks + 1));
}

function setManualWeek(targetWeek) {
  const w = Math.min(15, Math.max(1, Number(targetWeek) || 1));
  const currentMonMs = getMondayStartMs(new Date());
  const startMondayMs = currentMonMs - (w - 1) * 7 * 24 * 60 * 60 * 1000;
  localStorage.setItem(WEEK_ANCHOR_KEY, JSON.stringify({ startMondayMs, manual: true }));
  state.detectedWeek = w;
  populateWeekSelectors();
  markTabsDirty(['overview', 'study', 'tests', 'goals']);
  renderActiveTab();
}

function resetWeekAnchor() {
  localStorage.removeItem(WEEK_ANCHOR_KEY);
  const books = getCurrentSemesterBooks();
  const { week } = computeDetectedWeek(books);
  state.detectedWeek = week;
  populateWeekSelectors();
  markTabsDirty(['overview', 'study', 'tests', 'goals']);
  renderActiveTab();
}

function computeDetectedWeek(books = []) {
  let heldSum = 0;
  let plannedSum = 0;

  for (const book of books) {
    for (const k of book?.attendance?.kinds || []) {
      const held = Number(k.held || 0);
      const remaining = Number(k.remaining || 0);
      const planned = Number(k.planned || (held + remaining) || 0);
      if (planned > 0) {
        heldSum += held;
        plannedSum += planned;
      }
    }
  }

  const pct = plannedSum > 0 ? Math.round((heldSum / plannedSum) * 100) : 0;
  // Use ceiling so any progress past week N immediately registers week N+1 instead of rounding down
  const attendanceCeilWeek = plannedSum > 0
    ? Math.min(15, Math.max(1, Math.ceil((heldSum / plannedSum) * 15)))
    : 1;

  const anchor = loadWeekAnchor();
  const calendarWeek = computeCalendarWeek(anchor);
  // Ignore maxGradedWeek outliers (e.g. continuous attendance or early week-15 rows)
  // so auto-detect stays aligned with the real semester calendar & classes held.
  const week = anchor.manual
    ? calendarWeek
    : (plannedSum > 0 ? Math.min(15, Math.max(calendarWeek, attendanceCeilWeek)) : calendarWeek);

  return { week, pct, isManual: anchor.manual };
}

function getActiveCheckWeek() {
  if (state.selectedWeek === 'AUTO') return state.detectedWeek;
  return Number(state.selectedWeek) || state.detectedWeek;
}

function populateWeekSelectors() {
  const options = [
    `<option value="AUTO" ${state.selectedWeek === 'AUTO' ? 'selected' : ''}>${escapeHtml(t('useDetectedWeek', { w: state.detectedWeek }))}</option>`,
  ];
  for (let w = 1; w <= 15; w++) {
    options.push(
      `<option value="${w}" ${String(state.selectedWeek) === String(w) ? 'selected' : ''}>${escapeHtml(t('weekLabel', { w }))}</option>`
    );
  }
  weekSelectStudy.innerHTML = options.join('');
}

function populateSemesters() {
  const card = state.data?.card;
  if (!card) return;

  const semesters = card.semesters || [];
  const years = card.year || [];
  const options = [];

  semesters.forEach((sem, idx) => {
    const yearLabel = state.lang === 'en'
      ? (years[idx]?.nameEng || years[idx]?.name || `${t('semesterPrefix')} ${sem}`)
      : (years[idx]?.name || years[idx]?.nameEng || `${t('semesterPrefix')} ${sem}`);
    options.push({ value: String(sem), label: yearLabel });
  });
  options.push({ value: 'ALL', label: t('allSemesters') });

  if (state.selectedSemester === null) {
    state.selectedSemester = state.data.latestSemester !== null
      ? String(state.data.latestSemester)
      : 'ALL';
  }

  semesterSelect.innerHTML = options
    .map((o) => `<option value="${escapeHtml(o.value)}" ${o.value === String(state.selectedSemester) ? 'selected' : ''}>${escapeHtml(o.label)}</option>`)
    .join('');
}

function getNameInitials(fullName, fallback = 'S') {
  const parts = String(fullName || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return String(fallback || 'S').slice(0, 2).toUpperCase();
}

function renderSidebarStudent() {
  const student = state.data?.student?.student;
  const program = state.data?.student?.program;
  const edu = state.data?.card?.view || state.data?.card?.edu;
  const photoUrl = student?.photo_code || state.data?.dashboardInfo?.student?.photo_code || '';

  const fullName = student
    ? `${student.firstName || student.name || ''} ${student.lastName || ''}`.trim()
    : '';
  const displayName = fullName || (student?.id ? `${t('roleStudent')} #${student.id}` : (state.username || t('roleStudent')));
  const initials = getNameInitials(fullName, student?.id || state.username);

  const avatarEl = document.getElementById('student-avatar');
  if (avatarEl) {
    if (photoUrl && /^https?:\/\//i.test(photoUrl)) {
      avatarEl.textContent = '';
      const img = document.createElement('img');
      img.className = 'student-avatar-img';
      img.src = photoUrl;
      img.alt = displayName;
      img.onerror = () => {
        avatarEl.textContent = initials;
      };
      avatarEl.appendChild(img);
    } else {
      avatarEl.textContent = initials;
    }
  }

  document.getElementById('student-name').textContent = displayName;
  document.getElementById('student-id-label').textContent = `ID: ${student?.id || state.username || '—'}`;
  document.getElementById('student-program').textContent =
    (state.lang === 'en' ? (edu?.altSchoolName || edu?.altSpecialName) : null) || edu?.programName || edu?.specialName || program?.name || 'BSMA';
}

// ============================================================================
// TAB 1: OVERVIEW (Focused Executive Summary)
// ============================================================================
function renderOverview() {
  const books = getFilteredBooks();
  let totalEarned = 0;
  let totalGradedMax = 0;
  let minCanMiss = null;
  let atRiskCount = 0;

  const analyzedByBook = new Map();
  for (const book of books) {
    const an = analyzeSubjectMarks(book);
    analyzedByBook.set(book.id, an);
    totalEarned += an.earnedSoFar;
    totalGradedMax += an.gradedMaxSoFar;

    for (const k of book?.attendance?.kinds || []) {
      const isMet = k.status === 'done' || Number(k.needMore || 0) <= 0 || Number(k.attended || 0) >= Number(k.required || 0);
      const safeSkips = isMet ? Number(k.remaining || 0) : Math.max(0, Number(k.remaining || 0) - Number(k.needMore || 0));
      if (!isMet && Number(k.needMore || 0) > Number(k.remaining || 0)) {
        atRiskCount++;
      }
      if (!isMet) {
        minCanMiss = minCanMiss === null ? safeSkips : Math.min(minCanMiss, safeSkips);
      }
    }
  }

  const overallAccuracy = totalGradedMax > 0 ? Math.round((totalEarned / totalGradedMax) * 100) : 0;
  const avgScore = books.length
    ? (books.reduce((sum, b) => sum + getEffectiveBookScore(b, analyzedByBook.get(b.id)), 0) / books.length).toFixed(1)
    : '0.0';
  const { week: approxWeek, pct: weekPct, isManual: weekManual } = computeDetectedWeek(books.length ? books : getCurrentSemesterBooks());

  const officialGpa =
    state.data?.dashboardInfo?.view?.gpa ??
    state.data?.card?.view?.gpa ??
    state.data?.dashboardInfo?.programView?.gpa ??
    null;

  document.getElementById('kpi-grid').innerHTML = `
    <div class="kpi-card" style="--signal:var(--${!totalGradedMax ? 'aqua' : overallAccuracy >= 80 ? 'green' : overallAccuracy >= 51 ? 'amber' : 'red'})">
      <div class="kpi-label">${escapeHtml(t('kpiGradedAccuracy'))}</div>
      <div class="kpi-value" style="color:var(--signal);">${overallAccuracy}%</div>
      <div class="kpi-sub">${escapeHtml(t('kpiGradedSub', { earned: totalEarned, max: totalGradedMax }))}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">${escapeHtml(t('kpiAvgScore'))}</div>
      <div class="kpi-value">${avgScore} <span class="muted small">/ 100</span></div>
      <div class="kpi-sub">${escapeHtml(t('kpiAcrossSubjects', { n: books.length }))}${officialGpa !== null && officialGpa !== undefined ? ` • ${escapeHtml(t('officialGpaValue', { gpa: Number(officialGpa).toFixed(2) }))}` : ''}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">${escapeHtml(t('kpiCurrentWeek'))}</div>
      <div class="kpi-value">${escapeHtml(t('kpiWeekNumber', { w: approxWeek }))}</div>
      <div class="kpi-sub">${escapeHtml(t('kpiClassesHeld', { p: weekPct }))} • ${escapeHtml(weekManual ? t('weekManualNote') : t('weekCalibratedNote'))}</div>
      <div class="week-adjust-row">
        <button id="week-dec-btn" type="button" class="week-adj-btn" title="${escapeHtml(t('weekAdjustDown'))}">−</button>
        <button id="week-inc-btn" type="button" class="week-adj-btn" title="${escapeHtml(t('weekAdjustUp'))}">+</button>
        ${weekManual ? `<button id="week-auto-btn" type="button" class="week-adj-btn">${escapeHtml(t('weekAutoBtn'))}</button>` : ''}
      </div>
    </div>
    <div class="kpi-card" style="--signal:var(--${atRiskCount ? 'red' : minCanMiss !== null && minCanMiss <= 2 ? 'amber' : 'green'})">
      <div class="kpi-label">${escapeHtml(t('kpiAttendanceMargin'))}</div>
      <div class="kpi-value">${minCanMiss !== null ? escapeHtml(t('kpiLeft', { n: minCanMiss })) : '—'}</div>
      <div class="kpi-sub">${escapeHtml(atRiskCount === 0 ? t('kpiAllOnTrack') : t('kpiWarnings', { n: atRiskCount }))}</div>
    </div>
  `;

  bridge.countUp(document.getElementById('kpi-grid'));
  document.getElementById('week-dec-btn')?.addEventListener('click', () => setManualWeek(approxWeek - 1));
  document.getElementById('week-inc-btn')?.addEventListener('click', () => setManualWeek(approxWeek + 1));
  document.getElementById('week-auto-btn')?.addEventListener('click', resetWeekAnchor);

  const grid = document.getElementById('overview-subjects-grid');
  if (books.length === 0) {
    grid.innerHTML = `<div class="muted">${escapeHtml(t('noSubjectsInSem'))}</div>`;
    return;
  }

  grid.innerHTML = books.map((book) => {
    const an = analyzedByBook.get(book.id);
    const acc = an.accuracyPct !== null ? `${an.accuracyPct}%` : '—';
    const accBarColor = (an.accuracyPct ?? 0) >= 80 ? 'green' : (an.accuracyPct ?? 0) >= 51 ? 'amber' : 'red';
    const nextHint = an.nextTask
      ? t('upcomingInSubject', { w: an.nextTask.weekNum, pts: an.nextTask.maxValue })
      : t('allTasksDone');

    return `
      <div class="subject-card" tabindex="0" role="button" data-book-id="${book.id}">
        <div class="subject-top">
          <div>
            <div class="subject-name">${escapeHtml(book.name)}</div>
            <div class="row-sub">${escapeHtml(book.altProf || book.prof || t('lecturerTba'))} • ${book.credit} ${escapeHtml(t('ects'))}</div>
          </div>
          <span class="badge ${an.accuracyPct >= 80 ? 'badge-green' : getGradeBadgeClass(book.result)}">
            ${an.gradedMaxSoFar > 0 ? `${an.earnedSoFar}/${an.gradedMaxSoFar}` : escapeHtml(book.result)}
          </span>
        </div>

        <div class="dual-metric-row">
          <div class="metric-box">
            <div class="m-label">${escapeHtml(t('gradedSoFar'))}</div>
            <div class="m-val" style="color:var(--${an.accuracyPct === null ? 'muted' : accBarColor});">${acc}</div>
            <div class="progress-track">
              <div class="progress-fill ${accBarColor}" style="width:${Math.min(100, an.accuracyPct || 0)}%"></div>
            </div>
          </div>
          <div class="metric-box">
            <div class="m-label">${escapeHtml(t('semesterTotal'))}</div>
            <div class="m-val">${getEffectiveBookScore(book, an)} / 100</div>
            <div class="progress-track">
              <div class="progress-fill" style="width:${Math.min(100, getEffectiveBookScore(book, an))}%"></div>
            </div>
          </div>
        </div>

        <div class="row-sub" style="margin-top:10px;display:flex;justify-content:space-between;align-items:center;">
          <span>${escapeHtml(nextHint)}</span>
          <span class="badge badge-purple">${escapeHtml(t('navGoals'))} · ${escapeHtml(getSubjectGoalLetter(book.id))}</span>
        </div>
      </div>
    `;
  }).join('');

  grid.querySelectorAll('[data-book-id]').forEach((el) => {
    el.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        el.click();
      }
    });
    el.addEventListener('click', () => openSubjectModal(Number(el.dataset.bookId)));
  });

  window.bsmaPortalModules?.renderOverviewExtras?.();
}

// ============================================================================
// TAB 2: MARKS BY SYLLABUS (Divided per Weekly Task — e.g. Week 5: 10/10!)
// ============================================================================
function renderComponentBoxHtml(compSplit) {
  const activeWeek = getActiveCheckWeek();
  const pillsHtml = compSplit.subItems.map((sub) => {
    const tip = sub.rawName && sub.rawName !== sub.label ? `${sub.rawName} (${sub.label})` : sub.label;
    if (sub.graded) {
      const isFull = sub.score >= sub.maxValue && sub.maxValue > 0;
      const isZero = sub.score === 0;
      const cls = isFull ? 'graded-full' : isZero ? 'graded-zero' : 'graded-partial';
      return `
        <div class="subitem-pill ${cls} ${sub.weekNum === activeWeek ? 'current-waypoint' : ''}" title="${escapeHtml(tip)}">
          <span>${escapeHtml(sub.label)}:</span>
          <strong>${sub.score} / ${sub.maxValue}</strong>
          ${isFull ? `<span>★</span>` : ''}
        </div>
      `;
    }
    return `
      <div class="subitem-pill upcoming ${sub.weekNum === activeWeek ? 'current-waypoint' : ''}" title="${escapeHtml(tip)}">
        <span>${escapeHtml(sub.label)}:</span>
        <span>— / ${sub.maxValue}</span>
      </div>
    `;
  }).join('');

  const statusBadge = compSplit.gradedMaxSum > 0
    ? `<span class="badge ${compSplit.earnedSum === compSplit.gradedMaxSum ? 'badge-green' : 'badge-blue'}">${compSplit.earnedSum} / ${compSplit.gradedMaxSum} ${escapeHtml(t('gradedBadge'))}</span>`
    : `<span class="badge badge-muted">0 / ${compSplit.totalMax}</span>`;

  return `
    <div class="comp-box">
      <div class="comp-box-head">
        <div class="row-title">${escapeHtml(compSplit.title)}</div>
        ${statusBadge}
      </div>
      <div class="subitems-list">${pillsHtml}</div>
    </div>
  `;
}

function renderMarksBySyllabus() {
  const books = getFilteredBooks();
  const container = document.getElementById('marks-syllabus-container');

  if (books.length === 0) {
    container.innerHTML = `<div class="muted">${escapeHtml(t('noSubjectsInSem'))}</div>`;
    return;
  }

  container.innerHTML = books.map((book) => {
    const an = analyzeSubjectMarks(book);
    const allSplits = [
      ...an.ratingComps,
      ...(an.midtermComp ? [an.midtermComp] : []),
      ...(an.finalComp ? [an.finalComp] : []),
    ];

    const legs = [
      ['ongoingShort', an.ratingComps], ['midShort', [an.midtermComp]], ['finalShort', [an.finalComp]]
    ].map(([label, parts]) => {
      const sum = key => roundScore(parts.reduce((total, part) => total + (part?.[key] || 0), 0));
      const earned = sum('earnedSum');
      const max = sum('totalMax');
      if (!max) return '';
      return `<div><div class="bar-row-label"><span>${escapeHtml(t(label))}</span><strong>${earned} / ${max}</strong></div>
        <div class="progress-track"><div class="progress-fill" style="width:${Math.min(100, 100 * earned / max)}%"></div></div></div>`;
    }).join('');
    const currentScore = getEffectiveBookScore(book, an);
    const targets = [
      { grade: t('gradeE'), min: 51 },
      { grade: t('gradeC'), min: 71 },
      { grade: t('gradeB'), min: 81 },
      { grade: t('gradeA'), min: 91 },
    ];

    const targetsHtml = targets.map((tg) => {
      const need = Math.max(0, tg.min - currentScore);
      return `<span class="badge badge-muted">${escapeHtml(tg.grade)}: <strong>${need === 0 ? escapeHtml(t('reached')) : `+${need}`}</strong></span>`;
    }).join(' ');

    return `
      <div class="marks-subject-card">
        <div class="marks-subject-header">
          <div>
            <div class="subject-name" style="font-size:16px;">${escapeHtml(book.name)}</div>
            <div class="row-sub">${escapeHtml(book.altProf || book.prof || t('lecturerTba'))} • ${book.credit} ${escapeHtml(t('ects'))}</div>
          </div>
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            <span class="badge badge-green" style="font-size:12.5px;padding:5px 12px;">
              ${escapeHtml(t('gradedSoFar'))}: ${an.earnedSoFar} / ${an.gradedMaxSoFar || 0} (${an.accuracyPct ?? 0}%)
            </span>
            <span class="badge badge-blue" style="font-size:12.5px;padding:5px 12px;">
              ${escapeHtml(t('semesterTotal'))}: ${currentScore} / 100
            </span>
          </div>
        </div>

        ${allSplits.length > 0 ? `
          <div class="marks-legs">${legs}</div>
          <div class="syllabus-components-grid">
            ${allSplits.map(renderComponentBoxHtml).join('')}
          </div>
        ` : `<div class="muted small sonar">${escapeHtml(t('loadingDetails'))}</div>`}

        <div style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
          <span class="muted small">${escapeHtml(t('pointsNeededTitle'))}:</span>
          ${targetsHtml}
        </div>
      </div>
    `;
  }).join('');
}

// ============================================================================
// TAB 3: CHARTS & ANALYTICS (Animated SVG Diagrams)
// ============================================================================
function buildSvgDonut(segments, totalLabel, subLabel) {
  const total = segments.reduce((s, seg) => s + seg.value, 0) || 1;
  const radius = 64;
  const circum = 2 * Math.PI * radius;
  let offset = 0;

  const paints = segments.map((seg, i) => `
    <linearGradient id="sector-${i}" x2=".8" y2="1">
      <stop stop-color="${seg.color}"/><stop offset="1" stop-color="${seg.color}" stop-opacity=".62"/>
    </linearGradient>`).join('');
  const circles = segments.map((seg, i) => {
    const frac = seg.value / total;
    const len = frac * circum;
    const dashArray = `${len.toFixed(2)} ${(circum - len).toFixed(2)}`;
    const dashOffset = (-offset).toFixed(2);
    offset += len;
    return `<circle cx="85" cy="85" r="${radius}" fill="transparent" stroke="url(#sector-${i})" stroke-width="18" stroke-dasharray="${dashArray}" stroke-dashoffset="${dashOffset}" transform="rotate(-90 85 85)" />`;
  }).join('');

  return `
    <svg class="donut-svg" width="170" height="170" viewBox="0 0 170 170">
      <circle cx="85" cy="85" r="${radius}" fill="transparent" stroke="rgba(148,163,184,0.12)" stroke-width="18" />
      <defs>${paints}</defs>
      <circle cx="85" cy="85" r="79" stroke="var(--brass)" opacity=".7" stroke-width="3" stroke-dasharray="1 7.27" fill="none"/>
      ${circles}
      <text x="85" y="82" text-anchor="middle" fill="#fff" font-size="22" font-weight="700">${escapeHtml(totalLabel)}</text>
      <text x="85" y="102" text-anchor="middle" fill="#94a3b8" font-size="11">${escapeHtml(subLabel)}</text>
    </svg>
  `;
}

function renderAnalytics() {
  window.bsmaPortalModules?.renderOfficialGpaSection?.();
  const container = document.getElementById('analytics-container');
  const currentBooks = getCurrentSemesterBooks();
  if (!currentBooks.length) {
    container.innerHTML = `<div class="muted">${escapeHtml(t('noSubjectsInSem'))}</div>`;
    return;
  }

  let totalEarned = 0;
  let totalGradedMax = 0;
  let totalRemainingRating = 0;
  let totalMidterm = 0;
  let totalFinal = 0;
  const weekLoad = Array(16).fill(0);

  const subjectRowsHtml = currentBooks.map((book) => {
    const an = analyzeSubjectMarks(book);
    totalEarned += an.earnedSoFar;
    totalGradedMax += an.gradedMaxSoFar;

    for (const task of an.allSubTasks) {
      if (task.weekNum && task.weekNum >= 1 && task.weekNum <= 15) {
        weekLoad[task.weekNum] += task.maxValue;
      }
      if (!task.graded) {
        if (task.code === 'midterm') totalMidterm += task.maxValue;
        else if (task.code === 'final_examination') totalFinal += task.maxValue;
        else totalRemainingRating += task.maxValue;
      }
    }

    const acc = an.accuracyPct ?? 0;
    const effectiveScore = getEffectiveBookScore(book, an);
    return `
      <div>
        <div class="bar-row-label">
          <strong>${escapeHtml(book.name)}</strong>
          <span><span style="color:var(--green);font-weight:700;">${an.earnedSoFar}/${an.gradedMaxSoFar} (${acc}%)</span> • <span style="color:var(--foam);">${effectiveScore}/100</span></span>
        </div>
        <div class="dual-bars">
          <div class="progress-track" style="margin-top:0;height:8px;">
            <div class="progress-fill green" style="width:${Math.min(100, acc)}%"></div>
          </div>
          <div class="progress-track" style="margin-top:0;height:6px;">
            <div class="progress-fill" style="width:${Math.min(100, effectiveScore)}%"></div>
          </div>
        </div>
      </div>
    `;
  }).join('');

  const subjCount = currentBooks.length;
  const totalSemesterPts = subjCount * 100;
  const totalLost = Math.max(0, totalGradedMax - totalEarned);
  const segments = [
    { label: t('donutEarned'), value: totalEarned, color: 'var(--green)' },
    { label: t('donutLost'), value: totalLost, color: 'var(--red)' },
    { label: t('donutRemainingRating'), value: totalRemainingRating, color: 'var(--primary)' },
    { label: t('donutMidterm', { n: subjCount }), value: totalMidterm, color: 'var(--brass)' },
    { label: t('donutFinal', { n: subjCount }), value: totalFinal, color: 'var(--purple)' },
  ];

  const donutSvg = buildSvgDonut(segments, `${totalEarned}`, `/ ${totalSemesterPts} ${t('unitPts')}`);
  const legendHtml = segments.map((s) => `
    <div class="legend-item">
      <div><span class="legend-dot" style="background:${s.color}"></span>${escapeHtml(s.label)}</div>
      <strong>${s.value} ${t('unitPts')}</strong>
    </div>
  `).join('');

  // Weekly load bar chart (Weeks 1..15)
  const maxWeekPts = Math.max(10, ...weekLoad.slice(1));
  const activeWeek = getActiveCheckWeek();
  const weekColsHtml = [];
  for (let w = 1; w <= 15; w++) {
    const pts = weekLoad[w];
    const hPct = Math.max(6, Math.round((pts / maxWeekPts) * 100));
    const isNow = w === activeWeek;
    weekColsHtml.push(`
      <div class="week-col" style="--step:${Math.min(350, w * 30)}ms" title="${escapeHtml(t('weekLabel', { w }))}: ${pts} ${t('unitPts')}">
        <div class="muted small" style="font-size:10px;">${pts || ''}</div>
        <div class="bar-scale"><div class="week-bar ${isNow ? 'is-now' : ''}" style="height:${hPct}%"></div></div>
        <div class="small" style="font-size:11px;font-weight:${isNow ? '700' : '400'};color:${isNow ? 'var(--amber)' : 'var(--muted)'};">${t('weekShort')}${w}</div>
      </div>
    `);
  }

  // Academic History across all semesters available for this student
  const allBooks = state.data?.card?.books || [];
  const rawSems = [
    ...(state.data?.card?.semesters || []),
    ...allBooks.map((b) => b.semester),
  ].filter((s) => typeof s === 'number' && !Number.isNaN(s));
  const semNums = Array.from(new Set(rawSems)).sort((a, b) => a - b);
  const historyPoints = [];
  const semHistoryHtml = semNums.map((s) => {
    const sBooks = allBooks.filter((b) => b.semester === s);
    const avg = sBooks.length
      ? (sBooks.reduce((sum, b) => sum + Number(b.score || 0), 0) / sBooks.length).toFixed(1)
      : '0.0';
    if (sBooks.length && Number.isFinite(Number(avg))) historyPoints.push(Number(avg));
    const passedCredits = sBooks.filter((b) => b.result !== 'F').reduce((sum, b) => sum + Number(b.credit || 0), 0);
    const totalCredits = sBooks.reduce((sum, b) => sum + Number(b.credit || 0), 0);
    return `
      <div class="list-row">
        <div>
          <div class="row-title">${escapeHtml(t('semesterPrefix'))} ${s} ${s === state.data?.latestSemester ? `(${escapeHtml(t('currentBadge'))})` : ''}</div>
          <div class="row-sub">${sBooks.length} ${t('unitCourses')} • ${passedCredits}/${totalCredits} ${escapeHtml(t('ects'))}</div>
        </div>
        <div style="text-align:right;">
          <strong style="font-size:16px;">${avg}</strong> <span class="muted small">${t('unitAvg')}</span>
        </div>
      </div>
    `;
  }).join('');

  const trend = historyPoints.map((avg, i) => {
    const x = 6 + 388 * i / Math.max(1, historyPoints.length - 1);
    return [x.toFixed(2), (86 - Math.max(0, Math.min(avg, 100)) * .8).toFixed(2)];
  });
  const historyChart = trend.length < 2 ? '' : `
    <svg class="history-chart" viewBox="0 0 400 92" aria-hidden="true">
      <defs><linearGradient id="history-ink">
        <stop stop-color="var(--aqua)"/><stop offset="1" stop-color="var(--brass)"/>
      </linearGradient></defs>
      <path d="M6 6H394M6 46H394M6 86H394" stroke="var(--border)" stroke-dasharray="3 4"/>
      <polyline points="${trend.join(' ')}" pathLength="1" stroke="url(#history-ink)" stroke-width="2.2" fill="none"/>
      ${trend.map(([x,y]) => `<circle cx="${x}" cy="${y}" r="3" stroke="var(--foam)" fill="var(--deep)"/>`).join('')}
    </svg>`;

  container.innerHTML = `
    <div class="chart-card">
      <h3>${escapeHtml(t('chartAccuracyTitle'))}</h3>
      <div class="muted small">${escapeHtml(t('chartAccuracySub'))}</div>
      <div class="bar-chart-stack">${subjectRowsHtml}</div>
    </div>

    <div class="chart-card">
      <h3>${escapeHtml(t('chartDonutTitle', { total: totalSemesterPts }))}</h3>
      <div class="muted small">${escapeHtml(t('chartDonutSub', { n: subjCount }))}</div>
      <div class="donut-wrap">
        ${donutSvg}
        <div class="donut-legend">${legendHtml}</div>
      </div>
    </div>

    <div class="chart-card">
      <h3>${escapeHtml(t('chartWeeklyLoadTitle'))}</h3>
      <div class="muted small">${escapeHtml(t('chartWeeklyLoadSub'))}</div>
      <div class="weekly-bars-grid">${weekColsHtml.join('')}</div>
    </div>

    <div class="chart-card">
      <h3>${escapeHtml(t('chartSemHistoryTitle'))}</h3>
      <div class="muted small">${escapeHtml(t('chartSemHistorySub'))}</div>
      ${historyChart}
      <div class="list-stack" style="margin-top:14px;">${semHistoryHtml}</div>
    </div>
  `;
}

// ============================================================================
// TAB 4: WEEKLY STUDY MATERIAL (Dedicated to Topics & Literature)
// ============================================================================
function renderStudyMaterial() {
  const w = getActiveCheckWeek();
  const wNext = Math.min(15, w + 1);
  document.getElementById('study-tab-sub').textContent = t('studyTabSub', { w, wNext });

  const container = document.getElementById('study-materials-grid');
  const currentBooks = getCurrentSemesterBooks();
  const anyScanned = currentBooks.some((b) => b.catalogBookId && state.syllabusesByBookId[b.catalogBookId]);

  if (!anyScanned) {
    container.innerHTML = `<div class="muted sonar">${escapeHtml(t('noWeekInsights'))}</div>`;
    return;
  }

  container.innerHTML = currentBooks.map((book) => {
    const cId = book.catalogBookId;
    const syl = cId ? state.syllabusesByBookId[cId] : null;
    if (!syl) return '';

    const currW = (syl.weeks || []).find((x) => x.week === w);
    const nextW = (syl.weeks || []).find((x) => x.week === wNext);
    const mainLit = syl.mainLiterature || [];
    const extraLit = syl.extraLiterature || [];

    return `
      <div class="insight-card">
        <div class="subject-top">
          <div>
            <div class="row-title">${escapeHtml(book.name)}</div>
            <div class="row-sub">${escapeHtml(book.altProf || book.prof || '')}</div>
          </div>
          <span class="badge badge-blue">${escapeHtml(t('weekLabel', { w }))}</span>
        </div>

        <div class="week-topic-box">
          <strong>${escapeHtml(t('weekLabel', { w }))} (${currW?.roman || w}):</strong><br/>
          ${currW ? escapeHtml(currW.content) : escapeHtml(t('noSyllabusText'))}
        </div>

        ${nextW && w !== wNext ? `
          <div class="row-sub" style="background:rgba(8,12,20,0.4);padding:9px;border-radius:8px;">
            <strong>${escapeHtml(t('weekLabel', { w: wNext }))} (${nextW.roman || wNext}):</strong>
            ${escapeHtml(nextW.content || t('noSyllabusText'))}
          </div>
        ` : ''}

        ${mainLit.length ? `
          <div class="lit-box" style="padding:10px 12px;">
            <div class="row-title" style="font-size:12px;">📚 ${escapeHtml(t('literatureLabel'))}</div>
            <ul style="font-size:12px;margin-top:4px;">
              ${mainLit.map((l) => `<li>${escapeHtml(l)}</li>`).join('')}
            </ul>
            ${extraLit.length ? `<div class="muted small" style="margin-top:4px;">${escapeHtml(t('extraLitCount', { n: extraLit.length }))}</div>` : ''}
          </div>
        ` : ''}

        <div class="program-book-actions">
          <button class="btn-primary btn-sm" data-open-syl="${cId}" data-syl-title="${escapeHtml(book.name)}">${escapeHtml(t('viewSyllabus'))}</button>
          <button class="btn-ghost btn-sm" data-dl-syl="${cId}" data-syl-title="${escapeHtml(book.name)}">${escapeHtml(t('downloadSyllabus'))}</button>
          <button class="btn-ghost btn-sm" data-pdf-syl="${cId}">${escapeHtml(t('openPdfExternal'))}</button>
        </div>
      </div>
    `;
  }).filter(Boolean).join('');

  bindSyllabusActionButtons(container);
}

// ============================================================================
// TAB 5: INCOMING TESTS (Dedicated Timeline by Week & Exact Points)
// ============================================================================
function renderIncomingTests() {
  const activeWeek = getActiveCheckWeek();
  const nextWeek = Math.min(15, activeWeek + 1);
  const pillsEl = document.getElementById('tests-filter-pills');
  const container = document.getElementById('incoming-tests-container');

  const filters = [
    { id: 'SOON', label: t('filterThisAndNext', { w: activeWeek, wNext: nextWeek }) },
    { id: 'UPCOMING', label: t('filterAllWeeks') },
    { id: 'GRADED', label: t('filterCompleted') },
  ];

  pillsEl.innerHTML = filters.map((f) => `
    <button class="sem-pill ${state.testsFilter === f.id ? 'active' : ''}" data-test-filter="${f.id}">
      ${escapeHtml(f.label)}
    </button>
  `).join('');

  pillsEl.querySelectorAll('[data-test-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.testsFilter = btn.dataset.testFilter;
      renderIncomingTests();
    });
  });

  const currentBooks = getCurrentSemesterBooks();
  const allItems = [];
  for (const book of currentBooks) {
    const an = analyzeSubjectMarks(book);
    for (const task of an.allSubTasks) {
      allItems.push(task);
    }
  }

  const filtered = allItems.filter((item) => {
    if (state.testsFilter === 'GRADED') return item.graded;
    if (item.graded) return false;
    if (state.testsFilter === 'SOON') {
      return item.weekNum !== null && item.weekNum >= activeWeek && item.weekNum <= activeWeek + 2;
    }
    return true;
  });

  if (filtered.length === 0) {
    container.innerHTML = `<div class="card"><div class="muted">${escapeHtml(t('noPending'))}</div></div>`;
    return;
  }

  // Group by weekNum (or 'EXAMS' for midterm/final without weekNum)
  const groups = new Map();
  for (const it of filtered) {
    const key = it.weekNum ? `W:${it.weekNum}` : `EXAM:${it.code || 'other'}`;
    if (!groups.has(key)) {
      groups.set(key, {
        weekNum: it.weekNum,
        title: it.weekNum ? t('weekLabel', { w: it.weekNum }) : it.componentTitle,
        items: [],
      });
    }
    groups.get(key).items.push(it);
  }

  const sortedGroups = Array.from(groups.values()).sort((a, b) => {
    if (a.weekNum && b.weekNum) return a.weekNum - b.weekNum;
    if (a.weekNum) return -1;
    if (b.weekNum) return 1;
    return 0;
  });

  container.innerHTML = sortedGroups.map((grp) => {
    const isNow = grp.weekNum === activeWeek;
    const isNext = grp.weekNum === nextWeek;
    const totalPts = grp.items.reduce((s, x) => s + x.maxValue, 0);

    let timeBadge = '';
    if (grp.weekNum) {
      if (isNow) timeBadge = `<span class="badge badge-red">${escapeHtml(t('testStatusNow'))}</span>`;
      else if (isNext) timeBadge = `<span class="badge badge-amber">${escapeHtml(t('testStatusNext'))}</span>`;
      else if (grp.weekNum > activeWeek) timeBadge = `<span class="badge badge-blue">${escapeHtml(t('testStatusSoon', { d: grp.weekNum - activeWeek }))}</span>`;
    }

    const cardsHtml = grp.items.map((it) => {
      const scoreBadge = it.graded
        ? `<span class="badge ${it.score >= it.maxValue ? 'badge-green' : 'badge-blue'}">${escapeHtml(t('testStatusGraded', { s: it.score, m: it.maxValue }))}</span>`
        : `<span class="badge badge-purple">${escapeHtml(t('testCardPts', { n: it.maxValue }))}</span>`;

      return `
        <div class="test-item-card ${it.graded || (grp.weekNum && grp.weekNum < activeWeek) ? 'elapsed' : isNow ? 'imminent' : isNext ? 'approaching' : ''}">
          <div class="subject-top">
            <div class="row-title">${escapeHtml(it.componentTitle)}</div>
            ${scoreBadge}
          </div>
          <div class="row-sub">${escapeHtml(it.subjectName)}</div>
        </div>
      `;
    }).join('');

    return `
      <div class="tests-week-group ${isNow ? 'is-current-week' : ''}">
        <div class="subject-top">
          <div style="display:flex;align-items:center;gap:10px;">
            <h3>${escapeHtml(grp.title)}</h3>
            ${timeBadge}
          </div>
          <span class="muted small">${grp.items.length} ${t('unitItems')} • ${totalPts} ${t('unitPts')}</span>
        </div>
        <div class="tests-cards-grid">${cardsHtml}</div>
      </div>
    `;
  }).join('');
}

// ============================================================================
// TAB 6: ATTENDANCE (Fixed Threshold, Met Status & Miss Budget)
// ============================================================================
function renderAttendance() {
  const books = getFilteredBooks();
  const summaryEl = document.getElementById('attendance-summary');
  const grid = document.getElementById('attendance-grid');

  const withAtt = books.filter((b) => (b?.attendance?.kinds || []).length > 0);
  if (withAtt.length === 0) {
    summaryEl.innerHTML = '';
    grid.innerHTML = `<div class="muted">${escapeHtml(t('noAttendance'))}</div>`;
    return;
  }

  let totalKinds = 0;
  let metCount = 0;
  let totalAttended = 0;
  let totalHeld = 0;
  let minLecSkips = null;
  let minSemSkips = null;

  for (const book of withAtt) {
    for (const k of book.attendance.kinds) {
      totalKinds++;
      const planned = Number(k.planned || 0);
      const held = Number(k.held || 0);
      const attended = Number(k.attended || 0);
      const remaining = Number(k.remaining ?? Math.max(0, planned - held));
      const required = Number(k.required || 0);
      const needMore = Math.max(0, required - attended);
      const isMet = k.status === 'done' || needMore === 0;
      const safeSkips = isMet ? remaining : Math.max(0, remaining - needMore);

      totalAttended += attended;
      totalHeld += held;
      if (isMet) metCount++;

      if (!isMet) {
        if (k.kind === 'lecture') {
          minLecSkips = minLecSkips === null ? safeSkips : Math.min(minLecSkips, safeSkips);
        } else {
          minSemSkips = minSemSkips === null ? safeSkips : Math.min(minSemSkips, safeSkips);
        }
      }
    }
  }

  const avgRate = totalHeld > 0 ? Math.round((totalAttended / totalHeld) * 100) : 100;

  summaryEl.innerHTML = `
    <div class="kpi-card">
      <div class="kpi-label">${escapeHtml(t('attended'))}</div>
      <div class="kpi-value" style="color:var(--green);">${avgRate}%</div>
      <div class="kpi-sub">${totalAttended} / ${totalHeld} ${escapeHtml(t('held'))}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">${escapeHtml(t('attSummaryDone'))}</div>
      <div class="kpi-value">${metCount} / ${totalKinds}</div>
      <div class="kpi-sub">${escapeHtml(t('kpiAllOnTrack'))}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">${escapeHtml(t('attSummaryLecturesSafe'))}</div>
      <div class="kpi-value">${minLecSkips !== null ? minLecSkips : '∞'}</div>
      <div class="kpi-sub">${minLecSkips !== null ? escapeHtml(t('canMiss', { n: minLecSkips })) : escapeHtml(t('attMetBadge'))}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">${escapeHtml(t('attSummarySeminarsSafe'))}</div>
      <div class="kpi-value">${minSemSkips !== null ? minSemSkips : '∞'}</div>
      <div class="kpi-sub">${minSemSkips !== null ? escapeHtml(t('canMiss', { n: minSemSkips })) : escapeHtml(t('attMetBadge'))}</div>
    </div>
  `;

  grid.innerHTML = withAtt.map((book) => {
    const kindsHtml = book.attendance.kinds.map((k) => {
      const planned = Number(k.planned || 0);
      const held = Number(k.held || 0);
      const attended = Number(k.attended || 0);
      const missed = Number(k.missed || 0);
      const remaining = Number(k.remaining ?? Math.max(0, planned - held));
      const required = Number(k.required || 0);
      const minPct = Number(k.minPercent || (k.kind === 'lecture' ? 50 : 70));
      const needMore = Math.max(0, required - attended);
      const maxMissTotal = Math.max(0, planned - required);
      const isMet = k.status === 'done' || needMore === 0;
      const isImpossible = !isMet && needMore > remaining;
      const safeSkips = isMet ? remaining : Math.max(0, remaining - needMore);

      const pctAttendedOfPlanned = planned > 0 ? Math.min(100, Math.round((attended / planned) * 100)) : 0;
      const reqLinePct = planned > 0 ? Math.min(100, Math.round((required / planned) * 100)) : minPct;
      const heldRate = held > 0 ? Math.round((attended / held) * 100) : 100;

      const label = k.kind === 'lecture'
        ? t('lectures')
        : k.kind === 'seminar'
          ? t('seminars')
          : k.kind === 'laboratory'
            ? t('labs')
            : k.name;

      let badgeHtml;
      let fillClass = '';
      if (isMet) {
        badgeHtml = `<span class="badge badge-green">${escapeHtml(t('attMetBadge'))} (${attended}/${required})</span>`;
        fillClass = 'green';
      } else if (isImpossible) {
        badgeHtml = `<span class="badge badge-red">${escapeHtml(t('attFailedBadge'))}</span>`;
        fillClass = 'red';
      } else {
        const cls = safeSkips <= 1 ? 'badge-red' : safeSkips <= 3 ? 'badge-amber' : 'badge-green';
        badgeHtml = `<span class="badge ${cls}">${escapeHtml(t('canMiss', { n: safeSkips }))}</span>`;
        fillClass = safeSkips <= 1 ? 'red' : safeSkips <= 3 ? 'amber' : '';
      }

      return `
        <div class="att-kind">
          <div class="att-kind-top">
            <span>${escapeHtml(label)} • ${attended}/${planned} <span class="muted small">(${held} ${escapeHtml(t('held'))})</span></span>
            ${badgeHtml}
          </div>
          <div class="att-track-wrap">
            <div class="progress-track" style="margin-top:0;height:9px;">
              <div class="progress-fill ${fillClass}" style="width:${pctAttendedOfPlanned}%"></div>
            </div>
            <div class="att-threshold-marker" data-min="${minPct}%" style="left:${reqLinePct}%;" title="${escapeHtml(t('attRequiredLabel', { req: required, plan: planned, m: minPct }))}"></div>
          </div>
          <div class="att-stats">
            <span>${escapeHtml(t('attRateLabel', { rate: heldRate }))} • ${escapeHtml(t('attMissBudget', { missed, maxMiss: maxMissTotal }))}</span>
            <span>${isMet ? `${escapeHtml(t('remaining'))}: ${remaining}` : escapeHtml(t('needMore', { n: needMore, r: remaining, m: minPct }))}</span>
          </div>
        </div>
      `;
    }).join('');

    return `
      <div class="card">
        <div class="row-title">${escapeHtml(book.name)}</div>
        <div class="row-sub">${escapeHtml(book.altProf || book.prof || '')}</div>
        ${kindsHtml}
      </div>
    `;
  }).join('');
}

// ============================================================================
// TAB 7: GRADE GOALS (Target A / B / C Planner)
// ============================================================================
function getSubjectGoalLetter(bookId) {
  return state.goals[String(bookId)] || 'A';
}

function setSubjectGoal(bookId, letter) {
  state.goals[String(bookId)] = letter;
  localStorage.setItem(getGoalsStorageKey(state.username), JSON.stringify(state.goals));
}

function computeGoalSuccessRate({ currentScore, earnedSoFar, gradedMaxSoFar, totalOpen, needed, reachable }) {
  if (needed <= 0) {
    return { pacePct: 100, successRate: 100 };
  }
  if (!reachable || totalOpen <= 0) {
    const pacePct = gradedMaxSoFar > 0 ? Math.round((earnedSoFar / gradedMaxSoFar) * 100) : Math.round(currentScore);
    return { pacePct, successRate: 0 };
  }

  // Historical performance pace from gained marks vs graded potential so far
  const paceRate = gradedMaxSoFar > 0
    ? Math.max(0, Math.min(1, earnedSoFar / gradedMaxSoFar))
    : (currentScore > 0 ? Math.max(0.4, Math.min(1, currentScore / 100)) : 0.75);
  const pacePct = Math.round(paceRate * 100);

  // Required scoring rate on remaining open potential
  const reqRate = Math.max(0, Math.min(1.5, needed / totalOpen));
  const margin = paceRate - reqRate;

  // Confidence/steepness increases as more of the 100-point semester is already graded
  const gradedShare = Math.max(0, Math.min(1, gradedMaxSoFar / 100));
  const steepness = 7 + gradedShare * 6;
  const logisticProb = 1 / (1 + Math.exp(-steepness * margin));

  const successRate = Math.max(1, Math.min(99, Math.round(logisticProb * 100)));
  return { pacePct, successRate };
}

function computeSubjectGoalPlan(book, goalLetter) {
  const an = analyzeSubjectMarks(book);
  const currentScore = getEffectiveBookScore(book, an);
  const goalObj = GOAL_GRADES.find((g) => g.letter === goalLetter) || GOAL_GRADES[0];

  let openRating = 0;
  let openMidterm = 0;
  let openFinal = 0;
  let preFinalEarned = 0;

  for (const task of an.allSubTasks) {
    const isMid = task.code === 'midterm';
    const isFin = task.code === 'final_examination';
    if (task.graded) {
      if (!isFin) preFinalEarned += Number(task.score || 0);
    } else {
      if (isFin) openFinal += task.maxValue;
      else if (isMid) openMidterm += task.maxValue;
      else openRating += task.maxValue;
    }
  }

  if (an.allSubTasks.length === 0 && currentScore > 0) {
    preFinalEarned = currentScore;
  }

  openRating = roundScore(openRating);
  openMidterm = roundScore(openMidterm);
  openFinal = roundScore(openFinal);
  preFinalEarned = roundScore(preFinalEarned);

  const totalOpen = roundScore(openRating + openMidterm + openFinal);
  const maxPossible = roundScore(currentScore + totalOpen);
  const maxPreFinal = roundScore(preFinalEarned + openRating + openMidterm);
  const needed = Math.max(0, roundScore(goalObj.min - currentScore));
  const reqPct = totalOpen > 0 ? Math.round((needed / totalOpen) * 100) : 0;

  const reachable = maxPossible >= goalObj.min && (an.allSubTasks.length === 0 || maxPreFinal >= 31);
  const bestReachable = GOAL_GRADES.find((g) => maxPossible >= g.min)?.letter || 'F';

  // Pre-final 31+ admission rule check
  const needForPreFinal = Math.max(0, roundScore(31 - preFinalEarned));
  const openPreFinal = roundScore(openRating + openMidterm);

  // Smart proportional split across remaining buckets (keeping final >= 20 if final is open & needed >= 20)
  let planRating = 0;
  let planMidterm = 0;
  let planFinal = 0;
  if (needed > 0 && totalOpen > 0 && reachable) {
    const ratio = Math.min(1, needed / totalOpen);
    planFinal = openFinal > 0 ? Math.min(openFinal, Math.max(Math.min(20, openFinal), Math.round(openFinal * ratio))) : 0;
    const remAfterFinal = Math.max(0, needed - planFinal);
    if (openPreFinal > 0) {
      const preRatio = Math.min(1, remAfterFinal / openPreFinal);
      planMidterm = Math.min(openMidterm, Math.round(openMidterm * preRatio));
      planRating = Math.min(openRating, Math.max(0, remAfterFinal - planMidterm));
      // Adjust rounding drift
      const diff = needed - (planRating + planMidterm + planFinal);
      if (diff > 0) {
        const addR = Math.min(diff, openRating - planRating);
        planRating += addR;
        const left = diff - addR;
        const addM = Math.min(left, openMidterm - planMidterm);
        planMidterm += addM;
        planFinal += Math.min(left - addM, openFinal - planFinal);
      }
    }
  }

  const { pacePct, successRate } = computeGoalSuccessRate({
    currentScore,
    earnedSoFar: an.earnedSoFar,
    gradedMaxSoFar: an.gradedMaxSoFar,
    totalOpen,
    needed,
    reachable,
  });

  return {
    goalObj,
    currentScore,
    openRating,
    openMidterm,
    openFinal,
    totalOpen,
    maxPossible,
    maxPreFinal,
    preFinalEarned,
    needForPreFinal,
    openPreFinal,
    needed,
    reqPct,
    pacePct,
    successRate,
    reachable,
    bestReachable,
    planRating,
    planMidterm,
    planFinal,
  };
}

function renderGoals() {
  const books = getCurrentSemesterBooks();
  const summaryEl = document.getElementById('goals-summary');
  const grid = document.getElementById('goals-grid');

  if (!books.length) {
    summaryEl.innerHTML = '';
    grid.innerHTML = `<div class="muted">${escapeHtml(t('noSubjectsInSem'))}</div>`;
    return;
  }

  const plans = books.map((b) => ({ book: b, letter: getSubjectGoalLetter(b.id), plan: computeSubjectGoalPlan(b, getSubjectGoalLetter(b.id)) }));
  const targetAvg = (plans.reduce((s, p) => s + p.plan.goalObj.min, 0) / plans.length).toFixed(1);
  const reachableCount = plans.filter((p) => p.plan.reachable).length;
  const totalNeeded = plans.reduce((s, p) => s + p.plan.needed, 0);
  const totalOpen = plans.reduce((s, p) => s + p.plan.totalOpen, 0);
  const overallReqPct = totalOpen > 0 ? Math.round((totalNeeded / totalOpen) * 100) : 0;
  const avgSuccessRate = Math.round(plans.reduce((s, p) => s + p.plan.successRate, 0) / plans.length);
  const jointSuccessRate = Math.round(plans.reduce((prod, p) => prod * (p.plan.successRate / 100), 1) * 100);
  const overallSuccessColor = avgSuccessRate >= 75 ? 'var(--green)' : avgSuccessRate >= 50 ? 'var(--primary)' : avgSuccessRate >= 25 ? 'var(--amber)' : 'var(--red)';

  summaryEl.innerHTML = `
    <div class="kpi-card">
      <div class="kpi-label">${escapeHtml(t('targetAvgLabel'))}</div>
      <div class="kpi-value" style="color:var(--purple);">${targetAvg}+</div>
      <div class="kpi-sub">${escapeHtml(t('kpiAcrossSubjects', { n: books.length }))}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">${escapeHtml(t('achievableCountLabel'))}</div>
      <div class="kpi-value" style="color:var(--green);">${reachableCount} / ${books.length}</div>
      <div class="kpi-sub">${escapeHtml(t('kpiAllOnTrack'))}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">${escapeHtml(t('goalSuccessRateLabel'))}</div>
      <div class="kpi-value" style="color:${overallSuccessColor};">${avgSuccessRate}%</div>
      <div class="kpi-sub">${escapeHtml(t('goalJointChance', { n: books.length, pct: jointSuccessRate }))}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">${escapeHtml(t('goalLabel'))}</div>
      <div class="kpi-value">${overallReqPct}%</div>
      <div class="kpi-sub">+${totalNeeded} / ${totalOpen} ${t('unitPts')}</div>
    </div>
  `;

  grid.innerHTML = plans.map(({ book, letter, plan }) => {
    const pillsHtml = GOAL_GRADES.map((g) => `
      <button class="goal-grade-btn ${letter === g.letter ? 'active' : ''}" data-goal-book="${book.id}" data-goal-letter="${g.letter}">
        ${g.letter} (${g.min}+)
      </button>
    `).join('');

    let statusBadge;
    let barColor = '';
    if (plan.needed === 0) {
      statusBadge = `<span class="badge badge-green">${escapeHtml(t('goalReached'))}</span>`;
      barColor = 'green';
    } else if (!plan.reachable) {
      statusBadge = `<span class="badge badge-red">${escapeHtml(t('goalStatusBlocked'))}</span>`;
      barColor = 'red';
    } else if (plan.reqPct <= 70) {
      statusBadge = `<span class="badge badge-green">${escapeHtml(t('goalStatusEasy'))} (${plan.reqPct}%)</span>`;
      barColor = 'green';
    } else if (plan.reqPct <= 88) {
      statusBadge = `<span class="badge badge-blue">${escapeHtml(t('goalStatusMedium'))} (${plan.reqPct}%)</span>`;
    } else {
      statusBadge = `<span class="badge badge-amber">${escapeHtml(t('goalStatusHard'))} (${plan.reqPct}%)</span>`;
      barColor = 'amber';
    }

    const progressPct = Math.min(100, Math.round((plan.currentScore / plan.goalObj.min) * 100));
    const sr = plan.successRate;
    const srBadgeClass = sr >= 75 ? 'badge-green' : sr >= 50 ? 'badge-blue' : sr >= 25 ? 'badge-amber' : 'badge-red';

    let preFinalMsg = '';
    if (plan.maxPreFinal < 31) {
      preFinalMsg = `<div style="color:#fca5a5;">⚠ ${escapeHtml(t('goalPreFinalRisk', { max: plan.maxPreFinal }))}</div>`;
    } else if (plan.needForPreFinal === 0) {
      preFinalMsg = `<div style="color:#6ee7b7;">✓ ${escapeHtml(t('goalPreFinalMet'))}</div>`;
    } else {
      preFinalMsg = `<div class="muted">${escapeHtml(t('goalPreFinalSafe', { n: plan.needForPreFinal, open: plan.openPreFinal }))}</div>`;
    }

    return `
      <div class="goal-card">
        <div class="subject-top">
          <div>
            <div class="row-title">${escapeHtml(book.name)}</div>
            <div class="row-sub">${plan.currentScore} / 100 • ${escapeHtml(t('goalMaxPossible', { max: plan.maxPossible }))}</div>
          </div>
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;justify-content:flex-end;">
            <span class="badge ${srBadgeClass}">${escapeHtml(t('goalSuccessChance', { pct: sr }))}</span>
            ${statusBadge}
          </div>
        </div>

        <div class="goal-pill-group">${pillsHtml}</div>
        <div class="goal-course" aria-hidden="true" style="--position:${Math.max(0, Math.min(100, plan.currentScore))}%;--port:${plan.goalObj.min}%">
          ${[51,61,71,81,91].map(n => `<span style="left:${n}%" class="${n === plan.goalObj.min ? 'destination' : ''}">${n}</span>`).join('')}
          <i></i>
        </div>

        <div>
          <div style="display:flex;justify-content:space-between;font-size:12px;">
            <span>${plan.needed === 0 ? escapeHtml(t('goalReached')) : escapeHtml(t('goalNeedPts', { n: plan.needed, rem: plan.totalOpen, pct: plan.reqPct }))}</span>
            <strong>${plan.currentScore} / ${plan.goalObj.min}</strong>
          </div>
          <div class="muted" style="font-size:11px;margin-top:2px;">${escapeHtml(t('goalPaceSummary', { pace: plan.pacePct, req: plan.reqPct }))}</div>
          <div class="progress-track">
            <div class="progress-fill ${barColor}" style="width:${progressPct}%"></div>
          </div>
        </div>

        <div class="goal-plan-box">
          ${!plan.reachable
            ? `<div style="color:#fca5a5;">${escapeHtml(t('goalImpossible', { max: plan.maxPossible, best: plan.bestReachable }))}</div>`
            : plan.needed > 0
              ? `
                <div class="row-title" style="font-size:12px;">${escapeHtml(t('goalPlanTitle', { grade: letter, min: plan.goalObj.min }))}</div>
                <div class="goal-split-pills">
                  ${plan.openRating > 0 ? `<span class="badge badge-blue">${escapeHtml(t('goalPlanRating', { need: plan.planRating, avail: plan.openRating }))}</span>` : ''}
                  ${plan.openMidterm > 0 ? `<span class="badge badge-amber">${escapeHtml(t('goalPlanMidterm', { need: plan.planMidterm, avail: plan.openMidterm }))}</span>` : ''}
                  ${plan.openFinal > 0 ? `<span class="badge badge-purple">${escapeHtml(t('goalPlanFinal', { need: plan.planFinal, avail: plan.openFinal }))}</span>` : ''}
                </div>
              `
              : `<div style="color:#6ee7b7;">${escapeHtml(t('goalReached'))}</div>`
          }
          ${preFinalMsg}
        </div>
      </div>
    `;
  }).join('');

  grid.querySelectorAll('[data-goal-book]').forEach((btn) => {
    btn.addEventListener('click', () => {
      setSubjectGoal(btn.dataset.goalBook, btn.dataset.goalLetter);
      markTabsDirty(['goals', 'overview']);
      renderActiveTab();
    });
  });

  renderWhatIfSimulator(books);
}

function scoreToGpaPoints(score) {
  const s = Number(score) || 0;
  if (s >= 91) return { letter: 'A', gpa: 4.0, cls: 'badge-green' };
  if (s >= 81) return { letter: 'B', gpa: 3.0, cls: 'badge-blue' };
  if (s >= 71) return { letter: 'C', gpa: 2.0, cls: 'badge-blue' };
  if (s >= 61) return { letter: 'D', gpa: 1.0, cls: 'badge-amber' };
  if (s >= 51) return { letter: 'E', gpa: 0.5, cls: 'badge-amber' };
  if (s >= 41) return { letter: 'FX', gpa: 0.0, cls: 'badge-red' };
  return { letter: 'F', gpa: 0.0, cls: 'badge-red' };
}

function renderWhatIfSimulator(books) {
  const card = document.getElementById('goals-whatif-card');
  if (!card) return;
  if (!Array.isArray(books) || books.length === 0) {
    card.classList.add('hidden');
    return;
  }

  let selectedId = state.whatIfBookId;
  if (!books.some((b) => String(b.id) === String(selectedId))) {
    selectedId = books[0].id;
    state.whatIfBookId = selectedId;
  }

  const targetBook = books.find((b) => String(b.id) === String(selectedId)) || books[0];
  const plan = calculateGoalPlan(targetBook, getSubjectGoalLetter(targetBook.id));

  const maxRating = Math.max(0, Math.round(plan.openRating || 0));
  const maxMid = Math.max(0, Math.round(plan.openMidterm || 0));
  const maxFinal = Math.max(0, Math.round(plan.openFinal || 0));
  const fallbackOpen = maxRating + maxMid + maxFinal === 0 ? Math.max(0, Math.round(100 - plan.currentScore)) : 0;

  const savedSim = state.whatIfValues?.[targetBook.id] || {
    rating: Math.round(maxRating * 0.8),
    mid: Math.round(maxMid * 0.8),
    fin: Math.round(maxFinal * 0.8),
    extra: Math.round(fallbackOpen * 0.8),
  };

  const computeSemesterGpa = (overrideBookId, overrideScore) => {
    let weighted = 0;
    let totalCredits = 0;
    for (const b of books) {
      const cr = Math.max(1, Number(b.credit) || 5);
      const sc = String(b.id) === String(overrideBookId) ? overrideScore : (Number(b.score) || 0);
      weighted += scoreToGpaPoints(sc).gpa * cr;
      totalCredits += cr;
    }
    return totalCredits > 0 ? weighted / totalCredits : 0;
  };

  const baseGpa = computeSemesterGpa(null, 0);

  card.innerHTML = `
    <div class="card-header wrap-header" style="margin-bottom:12px;">
      <div>
        <h3 style="margin:0;">${escapeHtml(t('whatIfTitle'))}</h3>
        <div class="muted small">${escapeHtml(t('whatIfSub'))}</div>
      </div>
      <div class="inline-controls">
        <select id="whatif-subject-select" class="select-input compact">
          ${books.map((b) => `<option value="${escapeHtml(b.id)}" ${String(b.id) === String(targetBook.id) ? 'selected' : ''}>${escapeHtml(b.name)}</option>`).join('')}
        </select>
        <button id="whatif-max-btn" type="button" class="btn-ghost btn-xs">${escapeHtml(t('whatIfMaxBtn'))}</button>
      </div>
    </div>
    <div class="whatif-layout">
      <div class="whatif-sliders">
        ${maxRating > 0 ? `
          <div class="slider-row" style="margin-top:0;">
            <div style="display:flex;justify-content:space-between;font-size:12.5px;">
              <span>${escapeHtml(t('whatIfRatingLabel'))}</span>
              <strong id="whatif-rating-val">+${Math.min(maxRating, savedSim.rating)} / ${maxRating}</strong>
            </div>
            <input id="whatif-rating-slider" type="range" min="0" max="${maxRating}" value="${Math.min(maxRating, savedSim.rating)}" />
          </div>
        ` : ''}
        ${maxMid > 0 ? `
          <div class="slider-row" style="margin-top:0;">
            <div style="display:flex;justify-content:space-between;font-size:12.5px;">
              <span>${escapeHtml(t('whatIfMidtermLabel'))}</span>
              <strong id="whatif-mid-val">+${Math.min(maxMid, savedSim.mid)} / ${maxMid}</strong>
            </div>
            <input id="whatif-mid-slider" type="range" min="0" max="${maxMid}" value="${Math.min(maxMid, savedSim.mid)}" />
          </div>
        ` : ''}
        ${maxFinal > 0 ? `
          <div class="slider-row" style="margin-top:0;">
            <div style="display:flex;justify-content:space-between;font-size:12.5px;">
              <span>${escapeHtml(t('whatIfFinalLabel'))}</span>
              <strong id="whatif-final-val">+${Math.min(maxFinal, savedSim.fin)} / ${maxFinal}</strong>
            </div>
            <input id="whatif-final-slider" type="range" min="0" max="${maxFinal}" value="${Math.min(maxFinal, savedSim.fin)}" />
          </div>
        ` : ''}
        ${fallbackOpen > 0 ? `
          <div class="slider-row" style="margin-top:0;">
            <div style="display:flex;justify-content:space-between;font-size:12.5px;">
              <span>${escapeHtml(t('whatIfExtraLabel'))}</span>
              <strong id="whatif-extra-val">+${Math.min(fallbackOpen, savedSim.extra)} / ${fallbackOpen}</strong>
            </div>
            <input id="whatif-extra-slider" type="range" min="0" max="${fallbackOpen}" value="${Math.min(fallbackOpen, savedSim.extra)}" />
          </div>
        ` : ''}
        ${maxRating + maxMid + maxFinal + fallbackOpen === 0 ? `<div class="muted small">${escapeHtml(t('whatIfAllGraded'))}</div>` : ''}
      </div>
      <div class="whatif-result-box">
        <div class="muted small">${escapeHtml(t('whatIfProjectedLabel'))}</div>
        <div class="whatif-score-row">
          <strong id="whatif-total-score" class="whatif-total-num">—</strong>
          <span id="whatif-grade-badge" class="badge badge-blue">—</span>
        </div>
        <div id="whatif-gpa-line" class="muted small"></div>
      </div>
    </div>
  `;
  card.classList.remove('hidden');

  const updateProjection = () => {
    const rVal = Number(document.getElementById('whatif-rating-slider')?.value || 0);
    const mVal = Number(document.getElementById('whatif-mid-slider')?.value || 0);
    const fVal = Number(document.getElementById('whatif-final-slider')?.value || 0);
    const eVal = Number(document.getElementById('whatif-extra-slider')?.value || 0);
    state.whatIfValues = state.whatIfValues || {};
    state.whatIfValues[targetBook.id] = { rating: rVal, mid: mVal, fin: fVal, extra: eVal };

    const rLbl = document.getElementById('whatif-rating-val');
    if (rLbl) rLbl.textContent = `+${rVal} / ${maxRating}`;
    const mLbl = document.getElementById('whatif-mid-val');
    if (mLbl) mLbl.textContent = `+${mVal} / ${maxMid}`;
    const fLbl = document.getElementById('whatif-final-val');
    if (fLbl) fLbl.textContent = `+${fVal} / ${maxFinal}`;
    const eLbl = document.getElementById('whatif-extra-val');
    if (eLbl) eLbl.textContent = `+${eVal} / ${fallbackOpen}`;

    const projected = Math.min(100, roundScore(plan.currentScore + rVal + mVal + fVal + eVal));
    const gradeInfo = scoreToGpaPoints(projected);
    const projGpa = computeSemesterGpa(targetBook.id, projected);

    const scoreEl = document.getElementById('whatif-total-score');
    const badgeEl = document.getElementById('whatif-grade-badge');
    const gpaEl = document.getElementById('whatif-gpa-line');
    if (scoreEl) scoreEl.textContent = `${projected} / 100`;
    if (badgeEl) {
      badgeEl.textContent = `${gradeInfo.letter} (${gradeInfo.gpa.toFixed(1)})`;
      badgeEl.className = `badge ${gradeInfo.cls}`;
    }
    if (gpaEl) {
      gpaEl.textContent = t('whatIfGpaImpact', {
        before: baseGpa.toFixed(2),
        after: projGpa.toFixed(2),
      });
    }
  };

  document.getElementById('whatif-subject-select')?.addEventListener('change', (e) => {
    state.whatIfBookId = e.target.value;
    renderWhatIfSimulator(books);
  });
  document.getElementById('whatif-max-btn')?.addEventListener('click', () => {
    for (const id of ['whatif-rating-slider', 'whatif-mid-slider', 'whatif-final-slider', 'whatif-extra-slider']) {
      const s = document.getElementById(id);
      if (s) s.value = s.max;
    }
    updateProjection();
  });
  for (const id of ['whatif-rating-slider', 'whatif-mid-slider', 'whatif-final-slider', 'whatif-extra-slider']) {
    document.getElementById(id)?.addEventListener('input', updateProjection);
  }
  updateProjection();
}

// ============================================================================
// TAB 7: EDUCATIONAL PROGRAM (8 Semesters & Syllabuses)
// ============================================================================
function renderProgram() {
  const prog = state.data?.program;
  const contentEl = document.getElementById('program-content');
  const pillsEl = document.getElementById('program-sem-pills');

  if (!prog || !Array.isArray(prog.modules)) {
    document.getElementById('program-header-title').textContent = t('programTitle');
    document.getElementById('program-header-sub').textContent = '';
    contentEl.innerHTML = `<div class="muted">${escapeHtml(t('noSubjectsInSem'))}</div>`;
    return;
  }

  const maxSem = prog?.special?.maxSemester || 8;
  const myBooksByCatalogId = new Map();
  const myBooksByName = new Map();
  for (const b of state.data?.card?.books || []) {
    if (b.catalogBookId) myBooksByCatalogId.set(Number(b.catalogBookId), b);
    if (b.name) myBooksByName.set(b.name.trim().toLowerCase(), b);
  }

  const bySemester = new Map();
  for (let s = 1; s <= maxSem; s++) bySemester.set(String(s), []);
  const seenPerSem = new Set();
  let totalUniqueBooks = 0;
  const seenGlobal = new Set();

  for (const mod of prog.modules) {
    const modName = state.lang === 'en' ? (mod.nameEng || mod.name) : (mod.name || mod.nameEng);
    for (const grp of mod.groups || []) {
      for (const pb of grp.books || []) {
        const bInfo = pb.book || {};
        const bookId = pb.bookId || bInfo.id;
        if (!seenGlobal.has(bookId)) {
          seenGlobal.add(bookId);
          totalUniqueBooks++;
        }
        const sems = Array.isArray(pb.semesters) && pb.semesters.length ? pb.semesters : ['?'];
        for (const sem of sems) {
          const semKey = String(sem);
          const dedupKey = `${semKey}:${bookId}`;
          if (seenPerSem.has(dedupKey)) continue;
          seenPerSem.add(dedupKey);
          if (!bySemester.has(semKey)) bySemester.set(semKey, []);
          bySemester.get(semKey).push({
            bookId,
            name: bInfo.name || bInfo.altName || 'Subject',
            credit: bInfo.credit || 0,
            syllabuses: bInfo.syllabuses || 0,
            moduleName: modName,
            conditions: prog.conditionsData?.[String(bookId)] || [],
            myRecord: myBooksByCatalogId.get(Number(bookId)) || myBooksByName.get((bInfo.name || '').trim().toLowerCase()) || null,
          });
        }
      }
    }
  }

  const progTitle = prog?.program?.name || t('programTitle');
  document.getElementById('program-header-title').textContent = `${progTitle} — ${t('programTitle')}`;
  document.getElementById('program-header-sub').textContent = t('programTotalBooks', { n: totalUniqueBooks, s: maxSem });

  const semKeys = Array.from(bySemester.keys()).sort((a, b) => Number(a) - Number(b));
  pillsEl.innerHTML = [
    `<button class="sem-pill ${state.programSemester === 'ALL' ? 'active' : ''}" data-prog-sem="ALL">${escapeHtml(t('allSemestersFilter'))}</button>`,
    ...semKeys.map((s) => {
      const isCurr = String(state.data?.latestSemester) === String(s);
      return `<button class="sem-pill ${state.programSemester === s ? 'active' : ''}" data-prog-sem="${escapeHtml(s)}">${escapeHtml(t('semesterPrefix'))} ${escapeHtml(s)}${isCurr ? ' ★' : ''}</button>`;
    }),
  ].join('');

  pillsEl.querySelectorAll('[data-prog-sem]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.programSemester = btn.dataset.progSem;
      renderProgram();
    });
  });

  const query = state.programSearch.trim().toLowerCase();
  const semsToShow = state.programSemester === 'ALL' ? semKeys : [state.programSemester];

  const sectionsHtml = semsToShow.map((sem) => {
    const items = (bySemester.get(sem) || []).filter((it) => {
      if (!query) return true;
      return (it.name || '').toLowerCase().includes(query) || (it.moduleName || '').toLowerCase().includes(query);
    });
    if (items.length === 0) return '';

    const isCurr = String(state.data?.latestSemester) === String(sem);
    const totalCredits = items.reduce((sum, it) => sum + Number(it.credit || 0), 0);

    const cardsHtml = items.map((it) => {
      const condText = it.conditions.length
        ? it.conditions.map((c) => `${c.type}: ${c.name}`).join(' • ')
        : '';

      const myBadge = it.myRecord
        ? `<span class="badge ${getGradeBadgeClass(it.myRecord.result)}">${it.myRecord.score} (${escapeHtml(it.myRecord.result)})</span>`
        : '';

      const hasSyl = it.syllabuses > 0;

      return `
        <div class="program-book-card">
          <div>
            <div class="subject-top">
              <div class="row-title">${escapeHtml(it.name)}</div>
              <div style="display:flex;gap:6px;align-items:center;">
                ${myBadge}
                <span class="badge badge-blue">${it.credit} ${escapeHtml(t('ects'))}</span>
              </div>
            </div>
            <div class="row-sub" style="margin-top:6px;">${escapeHtml(it.moduleName)}</div>
            ${condText ? `<div class="row-sub" style="margin-top:4px;color:#fcd34d;">${escapeHtml(condText)}</div>` : ''}
          </div>
          <div class="program-book-actions">
            ${hasSyl ? `
              <button class="btn-primary btn-sm" data-open-syl="${it.bookId}" data-syl-title="${escapeHtml(it.name)}">${escapeHtml(t('viewSyllabus'))}</button>
              <button class="btn-ghost btn-sm" data-dl-syl="${it.bookId}" data-syl-title="${escapeHtml(it.name)}">${escapeHtml(t('downloadSyllabus'))}</button>
              <button class="btn-ghost btn-sm" data-pdf-syl="${it.bookId}">${escapeHtml(t('openPdfExternal'))}</button>
            ` : `<span class="badge badge-muted">${escapeHtml(t('noSyllabus'))}</span>`}
          </div>
        </div>
      `;
    }).join('');

    return `
      <div class="semester-section">
        <div class="semester-section-title">
          <span>${escapeHtml(t('semesterPrefix'))} ${escapeHtml(sem)}</span>
          ${isCurr ? `<span class="badge badge-green">${escapeHtml(t('currentBadge'))}</span>` : ''}
          <span class="muted small">(${items.length} / ${totalCredits} ${escapeHtml(t('ects'))})</span>
        </div>
        <div class="program-grid">${cardsHtml}</div>
      </div>
    `;
  }).filter(Boolean).join('');

  contentEl.innerHTML = sectionsHtml || `<div class="muted">${escapeHtml(t('noSubjectsInSem'))}</div>`;
  bindSyllabusActionButtons(contentEl);
}

// ============================================================================
// TAB 8: EXAMS
// ============================================================================
function renderExams() {
  if (window.bsmaPortalModules?.renderInteractiveExams) {
    window.bsmaPortalModules.renderInteractiveExams();
    return;
  }
  const exams = state.data?.exams || { selectionOpen: false, subjects: [], slotsByListId: {} };
  const banner = document.getElementById('exams-banner');
  const listEl = document.getElementById('exams-list');

  banner.textContent = exams.selectionOpen ? t('examsOpen') : t('examsClosed');

  if (!exams.subjects.length) {
    listEl.innerHTML = `<div class="muted">${escapeHtml(t('noExams'))}</div>`;
    return;
  }

  listEl.innerHTML = exams.subjects.map((subj) => {
    const slots = exams.slotsByListId?.[subj.listId] || [];
    const pickText = subj.pick ? `${t('selectedSlot')}: ${JSON.stringify(subj.pick)}` : t('noSlotSelected');
    const slotsText = slots.length > 0 ? t('openSlotsAvailable', { n: slots.length }) : t('noOpenSlots');

    return `
      <div class="card">
        <div class="subject-top">
          <div class="row-title">${escapeHtml(subj.name)}</div>
          <span class="badge ${subj.admitted ? 'badge-green' : 'badge-red'}">
            ${escapeHtml(subj.admitted ? t('admitted') : t('notAdmitted'))}
          </span>
        </div>
        <div class="row-sub" style="margin-top:10px;">${escapeHtml(pickText)}</div>
        <div class="row-sub" style="margin-top:4px;">${escapeHtml(slotsText)}</div>
      </div>
    `;
  }).join('');
}

// ============================================================================
// TAB 9: CUSTOMIZE & THEME STUDIO
// ============================================================================
function renderCustomize() {
  const studio = document.getElementById('customize-studio');
  const th = state.theme;

  const presetsHtml = THEME_PRESETS.map((p) => {
    const label = state.lang === 'ka' ? p.nameKa : p.nameEn;
    const isAct = th.presetId === p.id;
    return `
      <button class="preset-btn ${isAct ? 'active' : ''}" data-preset-id="${p.id}" style="background:linear-gradient(135deg, ${p.bg} 30%, ${p.aura1} 100%);">
        <span>${escapeHtml(label)}</span>
        <span class="palette" aria-hidden="true">${[p.aura2, p.aura3, p.primary].map(color => `<i style="background:${color}"></i>`).join('')}</span>
      </button>
    `;
  }).join('');

  const swatchesHtml = ACCENT_SWATCHES.map((col) => `
    <button class="color-swatch ${th.primary === col ? 'active' : ''}" data-accent-col="${col}" aria-label="${col}" style="background:${col};"></button>
  `).join('');

  studio.innerHTML = `
    <div class="card">
      <h3>${escapeHtml(t('presetThemesTitle'))}</h3>
      <div class="preset-grid">${presetsHtml}</div>

      <h3 style="margin-top:20px;">${escapeHtml(t('accentColorTitle'))}</h3>
      <div class="swatch-row">${swatchesHtml}</div>

      <div style="margin-top:20px;display:flex;flex-direction:column;gap:10px;">
        <label class="checkbox-row" style="margin-bottom:0;">
          <input id="toggle-anim" type="checkbox" ${th.animations ? 'checked' : ''} />
          <span>${escapeHtml(t('animationsToggle'))}</span>
        </label>
        <label class="checkbox-row" style="margin-bottom:0;">
          <input id="toggle-aura" type="checkbox" ${th.auraEnabled ? 'checked' : ''} />
          <span>${escapeHtml(t('bgMeshToggle'))}</span>
        </label>
        <label class="checkbox-row" style="margin-bottom:0;">
          <input id="toggle-particles" type="checkbox" ${th.particlesEnabled ? 'checked' : ''} />
          <span>${escapeHtml(t('bgParticlesToggle'))}</span>
        </label>
        <label class="checkbox-row" style="margin-bottom:0;">
          <input id="toggle-tray" type="checkbox" ${state.appSettings?.minimizeToTray !== false ? 'checked' : ''} />
          <span>${escapeHtml(t('minimizeToTrayToggle'))}</span>
        </label>
        <label class="checkbox-row" style="margin-bottom:0;">
          <input id="toggle-reminders" type="checkbox" ${state.appSettings?.classReminders !== false ? 'checked' : ''} />
          <span>${escapeHtml(t('classRemindersToggle'))}</span>
        </label>
      </div>
    </div>

    <div class="card">
      <h3>${escapeHtml(t('customBgTitle'))}</h3>
      <div class="muted small">${escapeHtml(t('customBgSub'))}</div>

      <div class="program-book-actions" style="margin-top:12px;">
        <button id="pick-bg-btn" class="btn-primary btn-sm">${escapeHtml(t('chooseImageBtn'))}</button>
        <button id="clear-bg-btn" class="btn-ghost btn-sm">${escapeHtml(t('clearImageBtn'))}</button>
      </div>

      <div style="display:flex;gap:8px;margin-top:10px;">
        <input id="bg-url-input" type="url" class="search-input" style="flex:1;min-width:0;" placeholder="${escapeHtml(t('bgUrlPlaceholder'))}" value="${th.wallpaper.startsWith('http') ? escapeHtml(th.wallpaper) : ''}" />
        <button id="apply-bg-url-btn" class="btn-ghost btn-sm">${escapeHtml(t('applyUrlBtn'))}</button>
      </div>

      <div class="slider-row">
        <div style="display:flex;justify-content:space-between;font-size:12.5px;">
          <span>${escapeHtml(t('blurLabel'))}</span>
          <strong id="blur-val">${th.blur}px</strong>
        </div>
        <input id="blur-slider" type="range" min="0" max="32" value="${th.blur}" />
      </div>

      <div class="slider-row">
        <div style="display:flex;justify-content:space-between;font-size:12.5px;">
          <span>${escapeHtml(t('dimLabel'))}</span>
          <strong id="dim-val">${th.dim}%</strong>
        </div>
        <input id="dim-slider" type="range" min="10" max="90" value="${th.dim}" />
      </div>

      <div class="slider-row">
        <div style="display:flex;justify-content:space-between;font-size:12.5px;">
          <span>${escapeHtml(t('cardOpacityLabel'))}</span>
          <strong id="opacity-val">${th.cardOpacity}%</strong>
        </div>
        <input id="opacity-slider" type="range" min="40" max="98" value="${th.cardOpacity}" />
      </div>

      <div style="margin-top:18px;">
        <button id="reset-theme-btn" class="btn-ghost full-width">${escapeHtml(t('resetThemeBtn'))}</button>
      </div>
    </div>
    ${typeof bsmaAudio !== 'undefined' ? bsmaAudio.renderStudioCard(t) : ''}
  `;

  studio.querySelectorAll('[data-preset-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const p = THEME_PRESETS.find((x) => x.id === btn.dataset.presetId);
      if (p) {
        state.theme.presetId = p.id;
        state.theme.primary = p.primary;
        applyTheme();
        renderCustomize();
      }
    });
  });

  studio.querySelectorAll('[data-accent-col]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.theme.primary = btn.dataset.accentCol;
      applyTheme();
      renderCustomize();
    });
  });

  document.getElementById('toggle-anim').addEventListener('change', (e) => {
    state.theme.animations = e.target.checked;
    applyTheme();
  });

  document.getElementById('toggle-aura').addEventListener('change', (e) => {
    state.theme.auraEnabled = e.target.checked;
    applyTheme();
  });

  document.getElementById('toggle-particles').addEventListener('change', (e) => {
    state.theme.particlesEnabled = e.target.checked;
    applyTheme();
  });

  document.getElementById('toggle-tray')?.addEventListener('change', async (e) => {
    const next = await window.bsma.setAppSettings?.({ minimizeToTray: e.target.checked });
    if (next) state.appSettings = next;
  });

  document.getElementById('toggle-reminders')?.addEventListener('change', async (e) => {
    const next = await window.bsma.setAppSettings?.({ classReminders: e.target.checked });
    if (next) state.appSettings = next;
  });

  document.getElementById('pick-bg-btn').addEventListener('click', async () => {
    const res = await window.bsma.pickBackgroundImage();
    if (res?.selected && res.dataUrl) {
      state.theme.wallpaper = res.dataUrl;
      applyTheme();
      renderCustomize();
    }
  });

  document.getElementById('clear-bg-btn').addEventListener('click', () => {
    state.theme.wallpaper = '';
    applyTheme();
    renderCustomize();
  });

  document.getElementById('apply-bg-url-btn').addEventListener('click', () => {
    const url = document.getElementById('bg-url-input').value.trim();
    state.theme.wallpaper = url;
    applyTheme();
  });

  document.getElementById('blur-slider').addEventListener('input', (e) => {
    state.theme.blur = Number(e.target.value);
    document.getElementById('blur-val').textContent = `${state.theme.blur}px`;
    applyTheme();
  });

  document.getElementById('dim-slider').addEventListener('input', (e) => {
    state.theme.dim = Number(e.target.value);
    document.getElementById('dim-val').textContent = `${state.theme.dim}%`;
    applyTheme();
  });

  document.getElementById('opacity-slider').addEventListener('input', (e) => {
    state.theme.cardOpacity = Number(e.target.value);
    document.getElementById('opacity-val').textContent = `${state.theme.cardOpacity}%`;
    applyTheme();
  });

  document.getElementById('reset-theme-btn').addEventListener('click', () => {
    state.theme = { ...defaultTheme };
    if (typeof bsmaAudio !== 'undefined') bsmaAudio.resetPrefs();
    applyTheme();
    renderCustomize();
  });

  if (typeof bsmaAudio !== 'undefined') bsmaAudio.bindStudioCard(studio);
}

// ============================================================================
// MODALS & SYLLABUS ACTIONS
// ============================================================================
function bindSyllabusActionButtons(rootEl) {
  rootEl.querySelectorAll('[data-open-syl]').forEach((btn) => {
    btn.addEventListener('click', () => {
      openSyllabusModal(Number(btn.dataset.openSyl), btn.dataset.sylTitle);
    });
  });
  rootEl.querySelectorAll('[data-dl-syl]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const orig = btn.textContent;
      btn.disabled = true;
      btn.textContent = t('downloading');
      try {
        const res = await window.bsma.downloadSyllabus(Number(btn.dataset.dlSyl), btn.dataset.sylTitle);
        if (res?.saved) {
          if (typeof bsmaAudio !== 'undefined') bsmaAudio.play('pdfDownload');
          showToast(t('downloadedTo', { path: res.filePath }));
        }
      } catch (err) {
        syncError.textContent = err.message;
        syncError.classList.remove('hidden');
      } finally {
        btn.disabled = false;
        btn.textContent = orig;
      }
    });
  });
  rootEl.querySelectorAll('[data-pdf-syl]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      try {
        if (typeof bsmaAudio !== 'undefined') bsmaAudio.play('libraryOpen');
        await window.bsma.openSyllabusPdf(Number(btn.dataset.pdfSyl));
      } catch (err) {
        syncError.textContent = err.message;
        syncError.classList.remove('hidden');
      } finally {
        btn.disabled = false;
      }
    });
  });
}

async function openSyllabusModal(bookId, subjectTitle) {
  state.activeSyllabusBook = { bookId, title: subjectTitle };
  document.getElementById('syl-modal-title').textContent = subjectTitle || 'Syllabus';
  document.getElementById('syl-modal-meta').textContent = t('weekPlanTitle');
  const bodyEl = document.getElementById('syl-modal-body');
  bodyEl.innerHTML = `<div class="muted sonar">${escapeHtml(t('loadingDetails'))}</div>`;
  syllabusModal.classList.remove('hidden');
  if (typeof bsmaAudio !== 'undefined') bsmaAudio.play('libraryOpen');

  try {
    let syl = state.syllabusesByBookId[bookId];
    if (!syl) {
      syl = await window.bsma.getSyllabus(bookId, false);
      state.syllabusesByBookId[bookId] = syl;
    }

    const activeWeek = getActiveCheckWeek();
    const nextWeek = Math.min(15, activeWeek + 1);

    const litHtml = (syl.mainLiterature?.length || syl.extraLiterature?.length) ? `
      <div class="lit-box">
        <div class="row-title">${escapeHtml(t('literatureLabel'))}</div>
        <ul>
          ${(syl.mainLiterature || []).map((l) => `<li>${escapeHtml(l)}</li>`).join('')}
        </ul>
        ${syl.extraLiterature?.length ? `
          <div class="row-sub" style="margin-top:10px;font-weight:600;">${escapeHtml(t('extraLitCount', { n: syl.extraLiterature.length }))}</div>
        ` : ''}
      </div>
    ` : '';

    const weeksHtml = (syl.weeks && syl.weeks.length > 0)
      ? syl.weeks.map((w) => {
          const isCurr = w.week === activeWeek;
          const isNext = w.week === nextWeek && nextWeek !== activeWeek;
          return `
            <div class="syl-week-row ${isCurr ? 'is-current' : isNext ? 'is-next' : ''}">
              <div class="syl-week-head">
                <div style="display:flex;align-items:center;gap:8px;">
                  <strong>${escapeHtml(t('weekLabel', { w: w.week }))} (${escapeHtml(w.roman)})</strong>
                  ${isCurr ? `<span class="badge badge-blue">${escapeHtml(t('currentBadge'))}</span>` : ''}
                  ${isNext ? `<span class="badge badge-muted">${escapeHtml(t('nextBadge'))}</span>` : ''}
                </div>
                ${w.hasTest ? `<span class="badge badge-amber">${escapeHtml(t('incomingTestBadge'))}: ${escapeHtml(w.assessmentHits.join(', '))}</span>` : ''}
              </div>
              <div class="row-sub" style="color:var(--text);">${escapeHtml(w.content)}</div>
            </div>
          `;
        }).join('')
      : `<div class="info-banner">${escapeHtml(t('noSyllabusText'))}</div>`;

    bodyEl.innerHTML = `${litHtml}<div class="list-stack">${weeksHtml}</div>`;
  } catch (err) {
    bodyEl.innerHTML = `<div class="error-banner">${escapeHtml(err.message)}</div>`;
  }
}

async function openSubjectModal(bookId) {
  const epoch = state.sessionEpoch;
  const books = state.data?.card?.books || [];
  const book = books.find((b) => b.id === bookId);
  if (!book) return;

  document.getElementById('modal-subject-title').textContent = book.name;
  document.getElementById('modal-subject-meta').textContent =
    `${book.altProf || book.prof || t('lecturerTba')} ${book.profMail ? `(${book.profMail})` : ''} • ${book.credit} ${t('credits')}`;

  const modalBody = document.getElementById('modal-body');
  modalBody.innerHTML = `<div class="muted sonar">${escapeHtml(t('loadingDetails'))}</div>`;
  subjectModal.classList.remove('hidden');
  if (typeof bsmaAudio !== 'undefined') bsmaAudio.play('modalOpen');

  if (!state.data?.detailsByBookId?.[bookId]) {
    try {
      const comps = await window.bsma.fetchSubjectDetails(bookId);
      if (epoch !== state.sessionEpoch || !state.data) return;
      state.data.detailsByBookId[bookId] = comps;
      state.analyzedCache.delete(`${bookId}:${state.lang}`);
      markTabsDirty();
    } catch (err) {
      if (epoch !== state.sessionEpoch) return;
      modalBody.innerHTML = `<div class="error-banner">${escapeHtml(err.message)}</div>`;
      return;
    }
  }

  const an = analyzeSubjectMarks(book);
  const currentScore = Number(book.score || 0);
  const targets = [
    { grade: t('gradeE'), min: 51 },
    { grade: t('gradeC'), min: 71 },
    { grade: t('gradeB'), min: 81 },
    { grade: t('gradeA'), min: 91 },
  ];

  const targetsHtml = `
    <div>
      <div class="row-title" style="margin-bottom:8px;">${escapeHtml(t('pointsNeededTitle'))}</div>
      <div class="targets-box">
        ${targets.map((tg) => {
          const need = Math.max(0, tg.min - currentScore);
          return `
            <div class="target-pill">
              <div class="grade">${escapeHtml(tg.grade)}</div>
              <div class="pts">${escapeHtml(need === 0 ? t('reached') : `+${need}`)}</div>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;

  const allSplits = [
    ...an.ratingComps,
    ...(an.midtermComp ? [an.midtermComp] : []),
    ...(an.finalComp ? [an.finalComp] : []),
  ];

  modalBody.innerHTML = `
    ${targetsHtml}
    <div class="syllabus-components-grid">
      ${allSplits.map(renderComponentBoxHtml).join('')}
    </div>
    <div id="modal-lecturer-comments" class="lecturer-comments-section"></div>
  `;

  window.bsmaPortalModules?.loadSubjectComments?.(book, epoch);
}

async function scanCurrentSemesterSyllabuses() {
  if (state.scanningSyllabuses || !state.data) return;
  const bookIds = getCurrentSemesterBooks().map((b) => b.catalogBookId).filter(Boolean);
  if (bookIds.length === 0) return;

  const epoch = state.sessionEpoch;
  state.scanningSyllabuses = true;
  scanBtn.disabled = true;
  scanBtn.textContent = t('scanningSyllabuses');

  try {
    const map = await window.bsma.scanSyllabuses(bookIds);
    if (epoch !== state.sessionEpoch) return;
    Object.assign(state.syllabusesByBookId, map);
    markTabsDirty(['study', 'tests']);
    renderActiveTab();
  } catch (err) {
    if (epoch !== state.sessionEpoch) return;
    if (err.message.includes('free trial has ended') || err.message.includes('LICENSE_REQUIRED')) {
      await refreshLicenseUI();
      openLicenseModal({ locked: true });
      return;
    }
    if (err.message.includes('Session expired') || err.message.includes('Not authenticated')) {
      resetSessionUiState();
      showLogin({ errorMessage: t('sessionExpiredMsg') });
      return;
    }
    syncError.textContent = err.message;
    syncError.classList.remove('hidden');
  } finally {
    if (epoch === state.sessionEpoch) {
      state.scanningSyllabuses = false;
    }
    scanBtn.disabled = false;
    scanBtn.textContent = t('scanAllSyllabuses');
  }
}

const TAB_RENDERERS = {
  overview: renderOverview,
  marks: renderMarksBySyllabus,
  analytics: renderAnalytics,
  study: renderStudyMaterial,
  tests: renderIncomingTests,
  attendance: renderAttendance,
  goals: renderGoals,
  program: renderProgram,
  exams: renderExams,
  customize: renderCustomize,
  schedule: () => window.bsmaPortalModules?.renderSchedule?.(),
  lms: () => window.bsmaPortalModules?.renderLms?.(),
  inbox: () => window.bsmaPortalModules?.renderInbox?.(),
  services: () => window.bsmaPortalModules?.renderServices?.(),
  library: () => window.bsmaPortalModules?.renderLibrary?.(),
};

function markTabsDirty(tabs) {
  const list = tabs || Object.keys(TAB_RENDERERS);
  for (const name of list) {
    state.dirtyTabs.add(name);
  }
}

function renderActiveTab() {
  const tab = state.activeTab || 'overview';
  if (!state.data && tab !== 'customize') return;
  if (state.dirtyTabs.has(tab)) {
    state.dirtyTabs.delete(tab);
    const fn = TAB_RENDERERS[tab];
    if (fn) fn();
  }
}

function renderAll() {
  if (!state.data) return;
  const { week } = computeDetectedWeek(getCurrentSemesterBooks());
  state.detectedWeek = week;

  populateSemesters();
  populateWeekSelectors();
  renderSidebarStudent();
  markTabsDirty();
  renderActiveTab();

  const syncedDate = new Date(state.data.fetchedAt);
  document.getElementById('last-synced').textContent = `${t('lastSynced')}: ${syncedDate.toLocaleTimeString()}`;
  window.bsmaPortalModules?.renderSyncHealthChip?.();
}

function renderSyncDiffCard() {
  const card = document.getElementById('overview-diff-card');
  if (!card) return;
  const diff = state.lastSyncDiff;
  if (!diff || !diff.items?.length) {
    card.classList.add('hidden');
    card.innerHTML = '';
    return;
  }
  card.innerHTML = `
    <div class="sync-diff-head">
      <div>
        <strong style="font-size:13.5px;">${escapeHtml(t('syncDiffTitle'))}</strong>
        <span class="muted small" style="margin-left:8px;">${escapeHtml(diff.timeText)}</span>
      </div>
      <button id="sync-diff-dismiss" type="button" class="btn-icon" aria-label="Dismiss">&times;</button>
    </div>
    <div class="sync-diff-pills">
      ${diff.items.map((it) => `<span class="badge ${it.cls}">${escapeHtml(it.text)}</span>`).join('')}
    </div>
  `;
  card.classList.remove('hidden');
  document.getElementById('sync-diff-dismiss')?.addEventListener('click', () => {
    state.lastSyncDiff = null;
    card.classList.add('hidden');
  });
}

function showOfflineBanner(savedAt) {
  const banner = document.getElementById('offline-banner');
  const txt = document.getElementById('offline-banner-text');
  if (!banner || !txt) return;
  const dt = savedAt ? new Date(savedAt).toLocaleString() : '—';
  txt.textContent = t('offlineSnapshotBanner', { time: dt });
  banner.classList.remove('hidden');
}

function hideOfflineBanner() {
  document.getElementById('offline-banner')?.classList.add('hidden');
}

function checkForScoreChanges(newData) {
  const books = newData?.card?.books || [];
  const changes = [];
  const diffItems = [];
  for (const b of books) {
    const prev = state.previousScores[b.id];
    if (prev !== undefined && Number(prev) !== Number(b.score)) {
      const delta = roundScore(Number(b.score) - Number(prev));
      const sign = delta > 0 ? '+' : '';
      changes.push(`${b.name}: ${prev} → ${b.score}`);
      diffItems.push({
        text: `${b.name}: ${prev} → ${b.score} (${sign}${delta})`,
        cls: delta >= 0 ? 'badge-green' : 'badge-red',
      });
    }
    state.previousScores[b.id] = b.score;
  }
  if (changes.length > 0) {
    if (typeof bsmaAudio !== 'undefined') bsmaAudio.play('newMark');
    window.bsma.notify('BSMA New Marks Posted', changes.join('\n'));
  }
  return diffItems;
}

async function syncPortal() {
  const epoch = state.sessionEpoch;
  let syncOk = false;
  syncBtn.disabled = true;
  bridge.syncing(true, !state.data);
  if (typeof bsmaAudio !== 'undefined') bsmaAudio.play('syncSonar');
  syncBtn.textContent = t('syncing');
  syncError.classList.add('hidden');

  try {
    const data = await window.bsma.fetchAll();
    if (epoch !== state.sessionEpoch) return;

    hideOfflineBanner();
    state.isOfflineSnapshot = false;
    state.data = data;
    if (data.authUsername && data.authUsername !== state.username) {
      state.username = data.authUsername;
      state.goals = loadSavedGoals(state.username);
    }
    if (Array.isArray(data.savedAccounts)) {
      state.savedAccounts = data.savedAccounts;
      renderSavedAccounts();
    }
    state.analyzedCache.clear();
    state.portalCache = {};

    const scoreDiffs = checkForScoreChanges(data);
    const unreadDeltas = window.bsmaPortalModules?.checkUnreadDeltaNotifications?.(data) || {};
    const combinedDiffs = [...scoreDiffs];
    if (unreadDeltas.notifDelta > 0) {
      combinedDiffs.push({ text: `+${unreadDeltas.notifDelta} ${t('subNotifications')}`, cls: 'badge-blue' });
    }
    if (unreadDeltas.taskDelta > 0) {
      combinedDiffs.push({ text: `+${unreadDeltas.taskDelta} ${t('subTasks')}`, cls: 'badge-amber' });
    }
    if (unreadDeltas.lmsDelta > 0) {
      combinedDiffs.push({ text: `+${unreadDeltas.lmsDelta} LMS`, cls: 'badge-purple' });
    }
    if (combinedDiffs.length > 0) {
      state.lastSyncDiff = { items: combinedDiffs, timeText: new Date().toLocaleTimeString() };
    }

    renderAll();
    renderSyncDiffCard();
    window.bsmaPortalModules?.checkUpcomingClassReminders?.();

    const currentIds = getCurrentSemesterBooks().map((b) => b.catalogBookId).filter(Boolean);
    const missingAny = currentIds.some((id) => !state.syllabusesByBookId[id]);
    if (missingAny) {
      scanCurrentSemesterSyllabuses();
    }
    syncOk = true;
  } catch (err) {
    if (epoch !== state.sessionEpoch) return;
    if (err.message.includes('free trial has ended') || err.message.includes('LICENSE_REQUIRED')) {
      await refreshLicenseUI();
      openLicenseModal({ locked: true });
      return;
    }
    if (err.message.includes('Session expired') || err.message.includes('Not authenticated')) {
      resetSessionUiState();
      showLogin({ errorMessage: t('sessionExpiredMsg') });
      return;
    }

    // Offline snapshot fallback when BSMA portal is unreachable
    try {
      const snap = await window.bsma.getOfflineSnapshot?.();
      if (epoch === state.sessionEpoch && snap?.data) {
        if (!state.data) {
          state.data = snap.data;
          if (snap.data.authUsername && snap.data.authUsername !== state.username) {
            state.username = snap.data.authUsername;
            state.goals = loadSavedGoals(state.username);
          }
          state.analyzedCache.clear();
          renderAll();
        }
        state.isOfflineSnapshot = true;
        showOfflineBanner(snap.savedAt);
        return;
      }
    } catch {
      // fall through to standard error banner
    }

    syncError.textContent = err.message;
    syncError.classList.remove('hidden');
  } finally {
    syncBtn.disabled = false;
    bridge.syncing(false);
    if (syncOk && typeof bsmaAudio !== 'undefined') bsmaAudio.play('syncBell');
    syncBtn.textContent = t('syncNow');
  }
}

function setupAutoSync() {
  if (state.syncTimer) {
    clearInterval(state.syncTimer);
    state.syncTimer = null;
  }
  if (autoSyncCheckbox.checked) {
    state.syncTimer = setInterval(syncPortal, 15 * 60 * 1000);
  }
  if (!state.reminderTimer) {
    state.reminderTimer = setInterval(() => {
      window.bsmaPortalModules?.checkUpcomingClassReminders?.();
    }, 60 * 1000);
  }
}

function resetSessionUiState() {
  state.sessionEpoch += 1;
  if (state.syncTimer) {
    clearInterval(state.syncTimer);
    state.syncTimer = null;
  }

  subjectModal.classList.add('hidden');
  syllabusModal.classList.add('hidden');
  syncError.classList.add('hidden');
  toastBanner.classList.add('hidden');
  syncBtn.disabled = false;
  bridge.syncing(false);
  syncBtn.textContent = t('syncNow');
  scanBtn.disabled = false;
  scanBtn.textContent = t('scanAllSyllabuses');

  state.data = null;
  state.username = '';
  state.goals = {};
  state.analyzedCache.clear();
  state.previousScores = {};
  state.selectedSemester = null;
  state.programSemester = 'ALL';
  state.programSearch = '';
  state.testsFilter = 'UPCOMING';
  state.selectedWeek = 'AUTO';
  state.syllabusesByBookId = {};
  state.scanningSyllabuses = false;
  state.activeSyllabusBook = null;
  state.activeTab = 'overview';
  state.portalCache = {};
  state.prevUnreadCounts = null;
  state.examType = 3;

  ['nav-badge-inbox', 'nav-badge-lms', 'overview-diff-card', 'overview-portal-alerts', 'overview-today-card', 'overview-news-card', 'offline-banner', 'goals-whatif-card', 'sync-health-pill', 'sync-health-popover'].forEach((id) => {
    document.getElementById(id)?.classList.add('hidden');
  });
  state.lastSyncDiff = null;
  state.isOfflineSnapshot = false;
  state.whatIfBookId = null;
  state.whatIfValues = {};

  if (programSearchInput) programSearchInput.value = '';
  document.getElementById('last-synced').textContent = t('notSynced');
  document.getElementById('student-avatar').textContent = 'S';
  document.getElementById('student-name').textContent = t('roleStudent');
  document.getElementById('student-id-label').textContent = 'ID: —';
  document.getElementById('student-program').textContent = 'BSMA';

  const clearIds = [
    'overview-portal-alerts',
    'kpi-grid',
    'overview-today-card',
    'overview-news-card',
    'overview-subjects-grid',
    'marks-syllabus-container',
    'analytics-official-gpa',
    'analytics-container',
    'study-materials-grid',
    'incoming-tests-container',
    'attendance-summary',
    'attendance-grid',
    'goals-summary',
    'goals-grid',
    'program-sem-pills',
    'program-content',
    'exams-type-pills',
    'exams-banner',
    'exams-list',
    'schedule-zoom-card',
    'schedule-timetable-grid',
    'lms-courses-grid',
    'lms-detail-body',
    'inbox-content',
    'services-content',
    'library-content',
    'semester-select',
  ];
  for (const id of clearIds) {
    const el = document.getElementById(id);
    if (el) el.innerHTML = '';
  }

  document.querySelectorAll('.nav-item').forEach((b) => {
    b.classList.toggle('active', b.dataset.tab === 'overview');
  });
  document.querySelectorAll('.tab-panel').forEach((p) => {
    p.classList.toggle('hidden', p.id !== 'tab-overview');
    p.classList.toggle('active', p.id === 'tab-overview');
  });
  applyTranslations();
  markTabsDirty();
}

function triggerLoginShake() {
  if (!loginCard3d || !bridge.moving()) return;
  loginCard3d.classList.remove('shake-error');
  void loginCard3d.offsetWidth;
  loginCard3d.classList.add('shake-error');
}

async function autofillSavedAccount(username, { focusSubmit = false } = {}) {
  const clean = String(username || '').trim();
  if (!clean) return;
  try {
    const res = await window.bsma.prefillAccount(clean);
    if (res?.ok) {
      if (usernameInput) usernameInput.value = res.username || clean;
      if (res.hasSavedPassword && res.password) {
        passwordInput.value = res.password;
        if (savedPassHint) savedPassHint.classList.remove('hidden');
      } else {
        passwordInput.value = '';
        if (savedPassHint) savedPassHint.classList.add('hidden');
      }
      if (focusSubmit && res.hasSavedPassword) {
        loginBtn.focus();
      } else {
        passwordInput.focus();
      }
    }
  } catch {
    // ignore
  }
}

function renderSavedAccounts() {
  if (!savedAccountsSection || !savedAccountsList) return;
  const list = state.savedAccounts || [];
  if (list.length === 0) {
    savedAccountsSection.classList.add('hidden');
    savedAccountsList.innerHTML = '';
    return;
  }

  savedAccountsSection.classList.remove('hidden');
  savedAccountsList.innerHTML = list.map((acc) => {
    const title = acc.fullName || `ID: ${acc.studentId || acc.username}`;
    const subParts = [];
    if (acc.programName) subParts.push(acc.programName);
    subParts.push(`ID: ${acc.studentId || acc.username}`);
    if (acc.hasSavedPassword) subParts.push('🔐');
    const initials = getNameInitials(acc.fullName, acc.studentId || acc.username);
    return `
      <div class="saved-account-card">
        <button type="button" class="saved-account-main" data-switch-user="${escapeHtml(acc.username)}">
          <div class="saved-account-avatar">${escapeHtml(initials)}</div>
          <div class="saved-account-meta">
            <div class="saved-account-name">${escapeHtml(title)}</div>
            <div class="saved-account-sub">${escapeHtml(subParts.join(' • '))}</div>
          </div>
          <span class="saved-account-go">${escapeHtml(t('quickSignIn'))} →</span>
        </button>
        <div class="saved-account-actions">
          <button type="button" class="saved-account-fill" data-fill-user="${escapeHtml(acc.username)}" title="${escapeHtml(t('autofillAccountTitle'))}" aria-label="${escapeHtml(t('autofillAccountTitle'))}">✎</button>
          <button type="button" class="saved-account-remove" data-forget-user="${escapeHtml(acc.username)}" title="${escapeHtml(t('forgetAccountTitle'))}" aria-label="${escapeHtml(t('forgetAccountTitle'))}">&times;</button>
        </div>
      </div>
    `;
  }).join('');

  savedAccountsList.querySelectorAll('[data-switch-user]').forEach((btn) => {
    btn.addEventListener('click', () => handleAccountSwitch(btn.dataset.switchUser));
  });

  savedAccountsList.querySelectorAll('[data-fill-user]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      autofillSavedAccount(btn.dataset.fillUser, { focusSubmit: true });
    });
  });

  savedAccountsList.querySelectorAll('[data-forget-user]').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const uname = btn.dataset.forgetUser;
      const res = await window.bsma.forgetAccount(uname);
      state.savedAccounts = res?.accounts || [];
      if (usernameInput && usernameInput.value.trim() === uname) {
        usernameInput.value = '';
        passwordInput.value = '';
        if (savedPassHint) savedPassHint.classList.add('hidden');
      }
      renderSavedAccounts();
    });
  });
}

async function handleAccountSwitch(username) {
  loginError.classList.add('hidden');
  loginStatus.classList.add('hidden');

  const buttons = savedAccountsList.querySelectorAll('[data-switch-user]');
  buttons.forEach((b) => { b.disabled = true; });
  loginBtn.disabled = true;

  try {
    const res = await window.bsma.switchAccount(username);
    if (res.ok) {
      state.username = res.username || username;
      state.goals = loadSavedGoals(state.username);
      if (Array.isArray(res.accounts)) {
        state.savedAccounts = res.accounts;
      }
      passwordInput.value = '';
      passwordInput.type = 'password';
      if (savedPassHint) savedPassHint.classList.add('hidden');
      document.getElementById('smsCode').value = '';
      smsField.classList.add('hidden');
      showApp();
      return;
    }

    document.getElementById('username').value = res.username || username;
    if (res.result === 'sms') {
      smsField.classList.remove('hidden');
      document.getElementById('smsCode').value = '';
      document.getElementById('smsCode').focus();
      loginError.textContent = t('smsPrompt');
      loginError.classList.remove('hidden');
    } else {
      passwordInput.value = '';
      passwordInput.focus();
      loginError.textContent = res.message || t('reauthPasswordMsg', { user: username });
      loginError.classList.remove('hidden');
      triggerLoginShake();
    }
  } catch (err) {
    loginError.textContent = err.message;
    loginError.classList.remove('hidden');
    triggerLoginShake();
  } finally {
    buttons.forEach((b) => { b.disabled = false; });
    loginBtn.disabled = false;
  }
}

async function handleLogout(mode = 'signout') {
  if (switchAccountBtn) switchAccountBtn.disabled = true;
  logoutBtn.disabled = true;
  try {
    const res = await window.bsma.logout(mode);
    resetSessionUiState();
    state.savedAccounts = res?.accounts || [];
    document.getElementById('username').value = '';
    passwordInput.value = '';
    passwordInput.type = 'password';
    if (savedPassHint) savedPassHint.classList.add('hidden');
    if (togglePasswordBtn) togglePasswordBtn.textContent = '👁';
    document.getElementById('smsCode').value = '';
    smsField.classList.add('hidden');
    showLogin({
      statusMessage: mode === 'switch' ? t('switchedAccountMsg') : t('signedOutMsg'),
      prefillRecent: mode !== 'switch',
    });
  } finally {
    if (switchAccountBtn) switchAccountBtn.disabled = false;
    logoutBtn.disabled = false;
  }
}

async function showApp() {
  loginView.classList.add('hidden');
  appView.classList.remove('hidden');
  bridge.navigate(state.activeTab);
  bridge.sidebar(appView.classList.contains('sidebar-collapsed'));
  loginError.classList.add('hidden');
  loginStatus.classList.add('hidden');

  const lic = await refreshLicenseUI();
  if (!lic || !lic.allowed || lic.status !== 'licensed') {
    openLicenseModal({ locked: true });
    return;
  }

  setupAutoSync();
  syncPortal();
}

function showLogin({ statusMessage = '', errorMessage = '', prefillRecent = true } = {}) {
  if (state.syncTimer) {
    clearInterval(state.syncTimer);
    state.syncTimer = null;
  }
  appView.classList.add('hidden');
  loginView.classList.remove('hidden');
  renderSavedAccounts();

  if (prefillRecent && usernameInput && !usernameInput.value.trim()) {
    const firstSaved = (state.savedAccounts || []).find((a) => a.hasSavedPassword);
    if (firstSaved) {
      autofillSavedAccount(firstSaved.username);
    } else if (savedPassHint) {
      savedPassHint.classList.add('hidden');
    }
  }

  if (statusMessage) {
    loginStatus.textContent = statusMessage;
    loginStatus.classList.remove('hidden');
  } else {
    loginStatus.classList.add('hidden');
  }

  if (errorMessage) {
    loginError.textContent = errorMessage;
    loginError.classList.remove('hidden');
  } else {
    loginError.classList.add('hidden');
  }
}

// Event listeners
document.getElementById('login-lang-btn').addEventListener('click', toggleLanguage);
document.getElementById('app-lang-btn').addEventListener('click', toggleLanguage);

function setTabMinimized(minimized) {
  appView.classList.toggle('tab-minimized', Boolean(minimized));
  const btn = document.getElementById('tab-minimize-btn');
  if (btn) btn.textContent = minimized ? '＋' : '−';
}

function switchTab(tab) {
  if (!tab) return;
  const previous = state.activeTab;
  state.activeTab = tab;
  setTabMinimized(false);
  document.querySelectorAll('.nav-item').forEach((b) => {
    b.classList.toggle('active', b.dataset.tab === tab);
  });

  const targetPanel = document.getElementById(`tab-${tab}`);
  document.querySelectorAll('.tab-panel').forEach(p => {
    p.classList.toggle('hidden', p !== targetPanel);
    p.classList.toggle('active', p === targetPanel);
  });

  const activeBtn = document.querySelector(`.nav-item[data-tab="${tab}"]`);
  if (activeBtn) {
    const labelSpan = activeBtn.querySelector('[data-i18n]');
    document.getElementById('page-title').textContent = labelSpan ? labelSpan.textContent.trim() : activeBtn.textContent.trim();
  }
  bridge.navigate(tab, previous);
  renderActiveTab();
}

document.querySelectorAll('.nav-item').forEach((btn) => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});

document.getElementById('main-app-icon-btn')?.addEventListener('click', () => {
  switchTab('overview');
});

function setSidebarCollapsed(collapsed) {
  const wasCollapsed = appView.classList.contains('sidebar-collapsed');
  appView.classList.toggle('sidebar-collapsed', Boolean(collapsed));
  bridge.sidebar(collapsed);
  if (wasCollapsed !== Boolean(collapsed) && typeof bsmaAudio !== 'undefined') {
    bsmaAudio.play('sidebarSlide');
  }
  localStorage.setItem('bsma_sidebar_collapsed', collapsed ? '1' : '0');
}

if (localStorage.getItem('bsma_sidebar_collapsed') === '1') {
  appView.classList.add('sidebar-collapsed');
}

document.getElementById('sidebar-toggle-btn')?.addEventListener('click', () => {
  setSidebarCollapsed(!appView.classList.contains('sidebar-collapsed'));
});
document.getElementById('sidebar-close-btn')?.addEventListener('click', () => {
  setSidebarCollapsed(true);
});
document.getElementById('tab-minimize-btn')?.addEventListener('click', () => {
  setTabMinimized(!appView.classList.contains('tab-minimized'));
});

semesterSelect.addEventListener('change', () => {
  state.selectedSemester = semesterSelect.value;
  markTabsDirty(['overview', 'marks', 'attendance']);
  renderActiveTab();
});

weekSelectStudy.addEventListener('change', (e) => {
  state.selectedWeek = e.target.value;
  populateWeekSelectors();
  markTabsDirty(['study', 'tests', 'analytics']);
  renderActiveTab();
});

scanBtn.addEventListener('click', scanCurrentSemesterSyllabuses);

document.querySelectorAll('[data-set-all-goal]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const letter = btn.dataset.setAllGoal;
    for (const b of getCurrentSemesterBooks()) {
      setSubjectGoal(b.id, letter);
    }
    markTabsDirty(['goals', 'overview']);
    renderActiveTab();
  });
});

const debouncedProgramSearch = debounce(() => {
  renderProgram();
}, 140);

programSearchInput.addEventListener('input', (e) => {
  state.programSearch = e.target.value;
  debouncedProgramSearch();
});

autoSyncCheckbox.addEventListener('change', setupAutoSync);
syncBtn.addEventListener('click', syncPortal);

if (switchAccountBtn) {
  switchAccountBtn.addEventListener('click', () => handleLogout('switch'));
}

logoutBtn.addEventListener('click', () => handleLogout('signout'));

if (togglePasswordBtn && passwordInput) {
  togglePasswordBtn.addEventListener('click', () => {
    const isHidden = passwordInput.type === 'password';
    passwordInput.type = isHidden ? 'text' : 'password';
    togglePasswordBtn.textContent = isHidden ? '🙈' : '👁';
  });
}

if (cancelSmsBtn) {
  cancelSmsBtn.addEventListener('click', () => {
    smsField.classList.add('hidden');
    document.getElementById('smsCode').value = '';
    passwordInput.value = '';
    loginError.classList.add('hidden');
    loginStatus.classList.add('hidden');
    document.getElementById('username').focus();
  });
}

modalClose.addEventListener('click', () => subjectModal.classList.add('hidden'));
subjectModal.addEventListener('click', (e) => {
  if (e.target === subjectModal) subjectModal.classList.add('hidden');
});

sylModalClose.addEventListener('click', () => syllabusModal.classList.add('hidden'));
syllabusModal.addEventListener('click', (e) => {
  if (e.target === syllabusModal) syllabusModal.classList.add('hidden');
});

document.getElementById('offline-retry-btn')?.addEventListener('click', () => {
  if (!syncBtn.disabled) syncPortal();
});

// Global Escape key handler to close open modals & popovers cleanly.
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  const pop = document.getElementById('sync-health-popover');
  if (pop && !pop.classList.contains('hidden')) {
    pop.classList.add('hidden');
    document.getElementById('sync-health-pill')?.setAttribute('aria-expanded', 'false');
    return;
  }
  if (syllabusModal && !syllabusModal.classList.contains('hidden')) {
    syllabusModal.classList.add('hidden');
    return;
  }
  if (subjectModal && !subjectModal.classList.contains('hidden')) {
    subjectModal.classList.add('hidden');
    return;
  }
  if (licenseWelcomeModal && !licenseWelcomeModal.classList.contains('hidden')) {
    licenseWelcomeModal.classList.add('hidden');
    return;
  }
  if (licenseModal && !licenseModal.classList.contains('hidden') && licenseModal.dataset.locked !== '1') {
    closeLicenseModal();
  }
});

// Load tray/reminder settings and listen for System Tray "Sync Now" menu action.
window.bsma.getAppSettings?.().then((cfg) => {
  if (cfg) state.appSettings = cfg;
}).catch(() => {});
window.bsma.onTriggerSync?.(() => {
  if (!appView.classList.contains('hidden') && !syncBtn.disabled) {
    syncPortal();
  }
});

sylDownloadBtn.addEventListener('click', async () => {
  if (!state.activeSyllabusBook) return;
  sylDownloadBtn.disabled = true;
  sylDownloadBtn.textContent = t('downloading');
  try {
    const res = await window.bsma.downloadSyllabus(state.activeSyllabusBook.bookId, state.activeSyllabusBook.title);
    if (res?.saved) {
      if (typeof bsmaAudio !== 'undefined') bsmaAudio.play('pdfDownload');
      showToast(t('downloadedTo', { path: res.filePath }));
    }
  } catch (err) {
    syncError.textContent = err.message;
    syncError.classList.remove('hidden');
  } finally {
    sylDownloadBtn.disabled = false;
    sylDownloadBtn.textContent = t('downloadSyllabus');
  }
});

sylOpenBtn.addEventListener('click', async () => {
  if (!state.activeSyllabusBook) return;
  sylOpenBtn.disabled = true;
  try {
    await window.bsma.openSyllabusPdf(state.activeSyllabusBook.bookId);
  } catch (err) {
    syncError.textContent = err.message;
    syncError.classList.remove('hidden');
  } finally {
    sylOpenBtn.disabled = false;
  }
});

loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  loginError.classList.add('hidden');
  loginStatus.classList.add('hidden');
  loginBtn.disabled = true;
  loginBtn.textContent = t('signingIn');

  const rawUsername = document.getElementById('username').value.trim();

  try {
    const res = await window.bsma.login({
      username: rawUsername,
      password: passwordInput.value,
      smsCode: document.getElementById('smsCode').value || null,
      remember: document.getElementById('remember').checked,
    });

    if (res.ok) {
      state.username = res.username || rawUsername;
      state.goals = loadSavedGoals(state.username);
      if (Array.isArray(res.accounts)) {
        state.savedAccounts = res.accounts;
      }
      passwordInput.value = '';
      passwordInput.type = 'password';
      if (savedPassHint) savedPassHint.classList.add('hidden');
      if (togglePasswordBtn) togglePasswordBtn.textContent = '👁';
      document.getElementById('smsCode').value = '';
      smsField.classList.add('hidden');
      showApp();
    } else if (res.result === 'sms') {
      smsField.classList.remove('hidden');
      document.getElementById('smsCode').focus();
      loginError.textContent = t('smsPrompt');
      loginError.classList.remove('hidden');
    } else {
      loginError.textContent = res.message || t('loginFailed');
      loginError.classList.remove('hidden');
      triggerLoginShake();
    }
  } catch (err) {
    loginError.textContent = err.message;
    loginError.classList.remove('hidden');
    triggerLoginShake();
  } finally {
    loginBtn.disabled = false;
    loginBtn.textContent = t('signIn');
  }
});

// Paint a single layer of plankton on resize/theme changes. CSS drifts the cached
// bitmap without clearing a full window or comparing particle pairs per frame.
function initBackgroundVfx() {
  const canvas = document.getElementById('bg-canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  let previous = '';
  function draw() {
    if (canvas.classList.contains('hidden')) return;
    const key = [innerWidth, innerHeight, state.theme.primary].join('/');
    if (key === previous) return;
    previous = key;
    canvas.width = innerWidth;
    canvas.height = innerHeight;
    ctx.fillStyle = state.theme.primary;
    for (let i = 0; i < Math.min(260, innerWidth * innerHeight / 7000); i++) {
      ctx.globalAlpha = .18 + Math.random() * .5;
      ctx.beginPath();
      ctx.arc(Math.random() * innerWidth, Math.random() * innerHeight, .4 + Math.random(), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Freeze ambient layers while the window is in the background.
  const syncAmbient = () => {
    document.body.classList.toggle('ambient-paused', document.hidden || !document.hasFocus());
    if (!document.hidden) draw();
  };
  window.addEventListener('focus', syncAmbient);
  window.addEventListener('blur', syncAmbient);
  document.addEventListener('visibilitychange', syncAmbient);
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', syncAmbient);
  window.addEventListener('pointermove', event => {
    if (!bridge.moving() || canvas.classList.contains('hidden')) return;
    canvas.style.translate = (event.clientX / innerWidth - .5) * 12 + 'px ' +
      (event.clientY / innerHeight - .5) * 10 + 'px';
  }, {passive:true});
  window.addEventListener('pointerleave', () => { canvas.style.translate = ''; });
  window.__bsmaUpdateVfx = draw;
  window.addEventListener('resize', debounce(draw, 150));
  syncAmbient();
}

function initCardSpotlight() {
  const main = document.querySelector('.main-content');
  if (!main) return;
  let litCard;
  let pendingEvent = null;
  let rafScheduled = false;

  main.addEventListener('pointermove', (e) => {
    if (!bridge.moving()) return;
    pendingEvent = e;
    if (rafScheduled) return;
    rafScheduled = true;
    requestAnimationFrame(() => {
      rafScheduled = false;
      const ev = pendingEvent;
      if (!ev) return;
      const card = ev.target && ev.target.closest
        ? ev.target.closest('.kpi-card, .subject-card, .goal-card, .chart-card, .card, .marks-subject-card, .program-book-card, .insight-card, .lms-course-card, .lib-book-card, .day-column')
        : null;
      if (litCard !== card) {
        litCard?.classList.remove('illuminated');
        litCard = card;
        litCard?.classList.add('illuminated');
      }
      if (!card) return;
      const rect = card.getBoundingClientRect();
      card.style.setProperty('--mx', `${Math.round(ev.clientX - rect.left)}px`);
      card.style.setProperty('--my', `${Math.round(ev.clientY - rect.top)}px`);
    });
  }, { passive: true });
}

async function loadAppVersion() {
  try {
    const v = await window.bsma.getVersion();
    state.appVersion = v || '';
    renderVersionPills();
  } catch {
    // ignore
  }
}

function renderVersionPills() {
  const text = state.appVersion ? `${t('versionLabel')} v${state.appVersion}` : 'v—';
  if (loginVersionPill) loginVersionPill.textContent = text;
  if (appVersionLabel) appVersionLabel.textContent = text;
}

function renderUpdateUI() {
  renderVersionPills();
  const info = state.updateInfo;
  const hasUpdate = Boolean(info && info.status === 'available');

  if (loginUpdateSlot) {
    if (hasUpdate) {
      loginUpdateSlot.textContent = t('updateAvailableTitle', { latest: info.latestVersion });
      loginUpdateSlot.classList.remove('hidden');
    } else {
      loginUpdateSlot.classList.add('hidden');
    }
  }

  if (!updateBanner) return;
  if (!hasUpdate || state.updateDismissed) {
    updateBanner.classList.add('hidden');
    return;
  }

  updateBanner.classList.remove('hidden');
  if (updateBannerTitle) {
    updateBannerTitle.textContent = t('updateAvailableTitle', { latest: info.latestVersion });
  }
  if (updateBannerVersions) {
    updateBannerVersions.textContent = t('updateVersionSub', {
      current: info.currentVersion || state.appVersion,
      latest: info.latestVersion,
    });
  }
  if (updateBannerNotes) {
    const firstLine = String(info.notes || '').split(/\r?\n/).find((l) => l.trim()) || '';
    updateBannerNotes.textContent = firstLine;
    updateBannerNotes.classList.toggle('hidden', !firstLine);
  }
  if (updateProgressWrap) {
    updateProgressWrap.classList.toggle('hidden', !state.updateDownloading);
  }
  if (updateProgressFill) {
    updateProgressFill.style.width = `${state.updateProgressPct}%`;
  }
  if (updateProgressText) {
    updateProgressText.textContent = `${state.updateProgressPct}%`;
  }
  if (updateNowBtn) {
    updateNowBtn.disabled = state.updateDownloading;
    updateNowBtn.textContent = state.updateDownloading
      ? t('updateDownloading', { pct: state.updateProgressPct })
      : t('updateNowBtn');
  }
}

async function runUpdateCheck({ manual = false } = {}) {
  if (checkUpdateBtn) {
    checkUpdateBtn.disabled = true;
    checkUpdateBtn.textContent = t('checkingUpdates');
  }
  if (updateStatusMsg && manual) {
    updateStatusMsg.textContent = t('checkingUpdates');
    updateStatusMsg.classList.remove('hidden');
  }

  try {
    const res = await window.bsma.checkForUpdates();
    if (res && res.currentVersion) {
      state.appVersion = res.currentVersion;
    }
    if (res && res.status === 'available') {
      state.updateInfo = res;
      state.updateDismissed = false;
      if (updateStatusMsg) {
        updateStatusMsg.textContent = t('updateAvailableTitle', { latest: res.latestVersion });
        updateStatusMsg.classList.remove('hidden');
      }
    } else {
      state.updateInfo = res || null;
      if (updateStatusMsg && manual) {
        updateStatusMsg.textContent = t('upToDateMsg', { v: state.appVersion || '1.0.1' });
        updateStatusMsg.classList.remove('hidden');
      }
    }
    renderUpdateUI();
  } catch {
    if (updateStatusMsg && manual) {
      updateStatusMsg.textContent = t('updateFailed');
      updateStatusMsg.classList.remove('hidden');
    }
  } finally {
    if (checkUpdateBtn) {
      checkUpdateBtn.disabled = false;
      checkUpdateBtn.textContent = t('checkUpdatesBtn');
    }
  }
}

async function startUpdateInstall() {
  const info = state.updateInfo;
  if (!info || state.updateDownloading) return;
  if (!info.downloadUrl) {
    showToast(t('noInstallerAsset'));
    if (info.releaseUrl) {
      await window.bsma.openReleasePage(info.releaseUrl);
    }
    return;
  }

  state.updateDownloading = true;
  state.updateProgressPct = 0;
  renderUpdateUI();

  try {
    const res = await window.bsma.installUpdate({
      downloadUrl: info.downloadUrl,
      assetName: info.assetName,
    });
    if (!res || !res.ok) {
      throw new Error(res?.error || 'Install failed');
    }
    if (updateNowBtn) updateNowBtn.textContent = t('updateLaunching');
  } catch (err) {
    state.updateDownloading = false;
    renderUpdateUI();
    showToast(`${t('updateInstallFailed')}: ${err?.message || ''}`.trim());
  }
}

function initLogin3DTilt() {
  if (!loginCard3d) return;
  const resetTilt = () => {
    loginCard3d.style.transform = '';
    loginCard3d.style.removeProperty('--tilt-mx');
    loginCard3d.style.removeProperty('--tilt-my');
  };

  loginCard3d.addEventListener('pointermove', (e) => {
    if (!bridge.moving()) {
      resetTilt();
      return;
    }
    const rect = loginCard3d.getBoundingClientRect();
    const xPct = (e.clientX - rect.left) / rect.width;
    const yPct = (e.clientY - rect.top) / rect.height;
    const rotY = (xPct - 0.5) * 6; // subtle +-3deg 3D depth
    const rotX = (0.5 - yPct) * 5;
    loginCard3d.style.transform = `rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg)`;
    loginCard3d.style.setProperty('--tilt-mx', `${Math.round(xPct * 100)}%`);
    loginCard3d.style.setProperty('--tilt-my', `${Math.round(yPct * 100)}%`);
  });

  loginCard3d.addEventListener('pointerleave', resetTilt);
}

function sanitizeLicenseKeyInput(raw) {
  return String(raw || '')
    .toUpperCase()
    .replace(/\s+/g, '')
    .replace(/[^A-Z0-9-]/g, '');
}

function licenseLabels(lic) {
  const roles = { OWN: t('roleOwner'), TCH: t('roleTeacher'), STU: t('roleStudent') };
  const plans = { L: t('planL'), '2': t('plan2'), Y: t('planY'), S: t('planS'), M: t('planM') };
  return {
    role: roles[lic.roleCode] || lic.roleLabel,
    plan: plans[lic.plan] || lic.planLabel,
  };
}

function updateLicenseRolePreview(raw) {
  if (!licenseRolePreview) return;
  const clean = String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!clean.startsWith('BSMA') || clean.length < 8) {
    licenseRolePreview.classList.add('hidden');
    return;
  }
  const role3 = clean.slice(4, 7);
  const plan1 = clean.slice(7, 8);
  const emoji = { OWN: '👑', TCH: '🎓', STU: '⚓' }[role3];
  const {role, plan} = licenseLabels({roleCode: role3, plan: plan1});
  if (!role || !plan) {
    licenseRolePreview.classList.add('hidden');
    return;
  }
  licenseRolePreview.textContent = t('licDetectedRole', { emoji, role, plan });
  licenseRolePreview.classList.remove('hidden');
}

function renderLicenseUI() {
  const lic = state.licenseStatus;
  if (!lic) return;

  const {role, plan} = licenseLabels(lic);
  const isLicensed = lic.status === 'licensed';
  const isUnlicensed = !isLicensed;
  const pillText = isLicensed
    ? t('licActivePill', { emoji: lic.roleEmoji || '⚓', role: role || 'BSMA', plan })
    : t('licRequiredPill');

  [loginLicensePill, sidebarLicensePill].forEach((pill) => {
    if (!pill) return;
    pill.textContent = pillText;
    pill.classList.toggle('is-licensed', isLicensed);
    pill.classList.toggle('is-expired', isUnlicensed);
  });

  if (!licenseModal) return;
  if (licenseStatusBadge) {
    licenseStatusBadge.textContent = pillText;
    licenseStatusBadge.className = `badge ${isLicensed ? 'badge-green' : 'badge-red'}`;
  }
  if (licenseModalDesc) {
    licenseModalDesc.textContent = isLicensed
      ? t('licActiveDesc', { role: role || 'BSMA', plan })
      : t('licRequiredDesc');
  }
  if (licenseDeviceHint) {
    licenseDeviceHint.textContent = `${t('licDeviceLabel')}: ${lic.deviceHint || '—'}`;
  }
  if (licenseExpiryInfo) {
    if (isLicensed) {
      licenseExpiryInfo.textContent = lic.expiresAt
        ? t('licValidUntil', { date: new Date(lic.expiresAt).toLocaleDateString() })
        : t('licLifetimeAccess');
    } else {
      licenseExpiryInfo.textContent = '';
    }
  }
  if (licenseModalClose) {
    licenseModalClose.classList.toggle('hidden', isUnlicensed);
  }
  if (licenseClearBtn) {
    licenseClearBtn.classList.toggle('hidden', !isLicensed);
  }
  if (licenseSignoutBtn) {
    const inApp = !appView.classList.contains('hidden');
    licenseSignoutBtn.classList.toggle('hidden', !(isUnlicensed && inApp));
  }
}

async function refreshLicenseUI() {
  try {
    state.licenseStatus = await window.bsma.getLicenseStatus();
    renderLicenseUI();
    return state.licenseStatus;
  } catch {
    return null;
  }
}

function openLicenseModal({ locked = false } = {}) {
  if (!licenseModal) return;
  renderLicenseUI();
  if (licenseError) licenseError.classList.add('hidden');
  if (locked) {
    licenseModal.dataset.locked = '1';
    if (licenseModalClose) licenseModalClose.classList.add('hidden');
    if (licenseSignoutBtn && !appView.classList.contains('hidden')) {
      licenseSignoutBtn.classList.remove('hidden');
    }
  } else {
    delete licenseModal.dataset.locked;
  }
  licenseModal.classList.remove('hidden');
  if (typeof bsmaAudio !== 'undefined') bsmaAudio.play(locked ? 'warningHorn' : 'modalOpen');
  setTimeout(() => licenseKeyInput?.focus(), 60);
}

function closeLicenseModal() {
  if (!licenseModal || licenseModal.dataset.locked === '1') return;
  licenseModal.classList.add('hidden');
}

let confettiRafId = null;
function launchLicenseConfetti(role = 'student') {
  if (!bridge.moving()) return;
  const canvas = confettiCanvas;
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  if (confettiRafId !== null) {
    cancelAnimationFrame(confettiRafId);
    confettiRafId = null;
  }

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = window.innerWidth || 1280;
  const h = window.innerHeight || 800;
  canvas.width = Math.floor(w * dpr);
  canvas.height = Math.floor(h * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  canvas.classList.remove('hidden');

  const palettes = {
    owner: ['#fbbf24', '#f59e0b', '#fef08a', '#38bdf8', '#34d399', '#f472b6'],
    teacher: ['#a78bfa', '#8b5cf6', '#38bdf8', '#34d399', '#fbbf24', '#e0e7ff'],
    student: ['#38bdf8', '#10b981', '#3b82f6', '#2dd4bf', '#fbbf24', '#f43f5e'],
  };
  const colors = palettes[role] || palettes.student;

  const pieces = [];
  const spawnBurst = (cx, cy, count, spreadRad, baseAngle, speedMin, speedMax) => {
    for (let i = 0; i < count; i += 1) {
      const ang = baseAngle + (Math.random() - 0.5) * spreadRad;
      const spd = speedMin + Math.random() * (speedMax - speedMin);
      pieces.push({
        x: cx,
        y: cy,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 2,
        w: 6 + Math.random() * 7,
        h: 4 + Math.random() * 5,
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 0.24,
        color: colors[i % colors.length],
        shape: i % 5 === 0 ? 'circle' : 'rect',
        alpha: 1,
        drag: 0.985,
        gravity: 0.24 + Math.random() * 0.14,
      });
    }
  };

  spawnBurst(w * 0.5, h * 0.42, 75, Math.PI * 1.4, -Math.PI * 0.5, 5, 14);
  spawnBurst(w * 0.12, h * 0.72, 45, 0.95, -Math.PI * 0.35, 9, 17);
  spawnBurst(w * 0.88, h * 0.72, 45, 0.95, -Math.PI * 0.65, 9, 17);

  let frame = 0;
  const maxFrames = 210;
  const tick = () => {
    if (!bridge.moving()) {
      canvas.classList.add('hidden');
      confettiRafId = null;
      return;
    }
    frame += 1;
    ctx.clearRect(0, 0, w, h);

    let alive = 0;
    for (let i = 0; i < pieces.length; i += 1) {
      const p = pieces[i];
      p.vx *= p.drag;
      p.vy = p.vy * p.drag + p.gravity;
      p.x += p.vx;
      p.y += p.vy;
      p.rot += p.vRot;
      if (frame > 130) {
        p.alpha = Math.max(0, p.alpha - 0.015);
      }
      if (p.y < h + 40 && p.alpha > 0.02) {
        alive += 1;
        ctx.save();
        ctx.globalAlpha = p.alpha;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        if (p.shape === 'circle') {
          ctx.beginPath();
          ctx.arc(0, 0, p.w * 0.45, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        }
        ctx.restore();
      }
    }

    if (alive > 0 && frame < maxFrames) {
      confettiRafId = requestAnimationFrame(tick);
    } else {
      ctx.clearRect(0, 0, w, h);
      canvas.classList.add('hidden');
      confettiRafId = null;
    }
  };
  confettiRafId = requestAnimationFrame(tick);
}

function playCelebrationChime(role = 'student') {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ac = new Ctx();
    const notes = role === 'owner'
      ? [523.25, 659.25, 783.99, 1046.5]
      : [440, 554.37, 659.25, 880];
    notes.forEach((freq, idx) => {
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      const t0 = ac.currentTime + idx * 0.085;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.exponentialRampToValueAtTime(0.06, t0 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.36);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(t0);
      osc.stop(t0 + 0.38);
      if (idx === notes.length - 1) {
        osc.onended = () => ac.close().catch(() => {});
      }
    });
  } catch {
    // ignore audio errors
  }
}

function openLicenseWelcomeModal(licStatus) {
  if (!licenseWelcomeModal || !licStatus) return;
  const role = licStatus.role || 'student';
  const stu = state.data?.student?.student;
  const fullName = stu ? `${stu.firstName || stu.name || ''} ${stu.lastName || ''}`.trim() : '';
  const displayName = fullName || state.username || 'BSMA Member';

  if (welcomeCelebrationCard) {
    welcomeCelebrationCard.classList.remove('role-owner', 'role-teacher', 'role-student');
    welcomeCelebrationCard.classList.add(`role-${role}`);
  }
  if (welcomeRoleIcon) welcomeRoleIcon.textContent = licStatus.roleEmoji || '⚓';
  if (welcomeRoleBadge) {
    welcomeRoleBadge.textContent = `${licStatus.roleEmoji || '⚓'} ${licenseLabels(licStatus).role || 'BSMA'}`.toUpperCase();
  }

  const titleKey = role === 'owner'
    ? 'licWelcomeOwnerTitle'
    : role === 'teacher'
      ? 'licWelcomeTeacherTitle'
      : 'licWelcomeStudentTitle';
  const subKey = role === 'owner'
    ? 'licWelcomeOwnerSub'
    : role === 'teacher'
      ? 'licWelcomeTeacherSub'
      : 'licWelcomeStudentSub';

  if (welcomeHeadline) welcomeHeadline.textContent = t(titleKey, { name: displayName });
  if (welcomeSubtext) welcomeSubtext.textContent = t(subKey);
  if (welcomePlanVal) welcomePlanVal.textContent = licenseLabels(licStatus).plan || t('planL');
  if (welcomeSerialVal) welcomeSerialVal.textContent = licStatus.serial || '—';
  if (welcomeDeviceVal) welcomeDeviceVal.textContent = licStatus.deviceHint || '—';

  licenseWelcomeModal.classList.remove('hidden');
  if (typeof bsmaAudio !== 'undefined') bsmaAudio.play('goalReached');
  launchLicenseConfetti(role);
  playCelebrationChime(role);
}

// Boot
(async function init() {
  applyTheme();
  initBackgroundVfx();
  initCardSpotlight();
  initLogin3DTilt();
  state.detectedWeek = computeCalendarWeek();
  applyTranslations();
  await loadAppVersion();
  await refreshLicenseUI();

  if (usernameInput) {
    usernameInput.addEventListener('input', () => {
      if (savedPassHint) savedPassHint.classList.add('hidden');
    });
    usernameInput.addEventListener('blur', () => {
      const val = usernameInput.value.trim();
      const matched = (state.savedAccounts || []).find((a) => a.username === val && a.hasSavedPassword);
      if (matched && !passwordInput.value) {
        autofillSavedAccount(val);
      }
    });
  }

  if (passwordInput) {
    passwordInput.addEventListener('input', () => {
      if (savedPassHint) savedPassHint.classList.add('hidden');
    });
  }

  if (loginLicensePill) {
    loginLicensePill.addEventListener('click', () => openLicenseModal());
  }
  if (sidebarLicensePill) {
    sidebarLicensePill.addEventListener('click', () => openLicenseModal());
  }
  if (licenseModalClose) {
    licenseModalClose.addEventListener('click', closeLicenseModal);
  }
  if (licenseSignoutBtn) {
    licenseSignoutBtn.addEventListener('click', () => {
      delete licenseModal.dataset.locked;
      closeLicenseModal();
      handleLogout('signout');
    });
  }
  if (licenseModal) {
    licenseModal.addEventListener('click', (e) => {
      if (e.target === licenseModal) closeLicenseModal();
    });
  }
  if (licenseKeyInput) {
    licenseKeyInput.addEventListener('input', () => {
      const clean = sanitizeLicenseKeyInput(licenseKeyInput.value);
      if (clean !== licenseKeyInput.value) {
        licenseKeyInput.value = clean;
      }
      updateLicenseRolePreview(clean);
    });
  }
  if (licensePasteBtn) {
    licensePasteBtn.addEventListener('click', async () => {
      try {
        const clip = await navigator.clipboard.readText();
        const clean = sanitizeLicenseKeyInput(clip);
        if (clean && licenseKeyInput) {
          licenseKeyInput.value = clean;
          updateLicenseRolePreview(clean);
          licenseKeyInput.focus();
        }
      } catch {
        // ignore clipboard permission errors
      }
    });
  }
  if (licenseForm) {
    licenseForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (licenseError) licenseError.classList.add('hidden');
      const raw = licenseKeyInput?.value?.trim() || '';
      if (!raw) {
        if (licenseError) {
          licenseError.textContent = t('licEnterValidKey');
          licenseError.classList.remove('hidden');
        }
        return;
      }
      if (licenseActivateBtn) licenseActivateBtn.disabled = true;
      try {
        const res = await window.bsma.activateLicense(raw);
        if (res?.ok) {
          state.licenseStatus = res.status;
          delete licenseModal.dataset.locked;
          renderLicenseUI();
          licenseKeyInput.value = '';
          if (licenseRolePreview) licenseRolePreview.classList.add('hidden');
          closeLicenseModal();

          if (!appView.classList.contains('hidden')) {
            setupAutoSync();
            syncPortal();
          }
          openLicenseWelcomeModal(res.status);
        } else {
          if (licenseError) {
            licenseError.textContent = res?.error || t('licEnterValidKey');
            licenseError.classList.remove('hidden');
          }
        }
      } finally {
        if (licenseActivateBtn) licenseActivateBtn.disabled = false;
      }
    });
  }
  if (licenseClearBtn) {
    licenseClearBtn.addEventListener('click', async () => {
      const res = await window.bsma.deactivateLicense();
      if (res?.status) {
        state.licenseStatus = res.status;
        renderLicenseUI();
        if (!appView.classList.contains('hidden')) {
          openLicenseModal({ locked: true });
        }
      }
    });
  }

  if (welcomeReplayConfettiBtn) {
    welcomeReplayConfettiBtn.addEventListener('click', () => {
      launchLicenseConfetti(state.licenseStatus?.role || 'student');
      playCelebrationChime(state.licenseStatus?.role || 'student');
    });
  }
  if (welcomeEnterBtn) {
    welcomeEnterBtn.addEventListener('click', () => {
      licenseWelcomeModal?.classList.add('hidden');
    });
  }
  if (licenseWelcomeModal) {
    licenseWelcomeModal.addEventListener('click', (e) => {
      if (e.target === licenseWelcomeModal) licenseWelcomeModal.classList.add('hidden');
    });
  }

  if (checkUpdateBtn) {
    checkUpdateBtn.addEventListener('click', () => runUpdateCheck({ manual: true }));
  }
  if (updateNowBtn) {
    updateNowBtn.addEventListener('click', startUpdateInstall);
  }
  if (updateNotesBtn) {
    updateNotesBtn.addEventListener('click', () => {
      if (state.updateInfo?.releaseUrl) {
        window.bsma.openReleasePage(state.updateInfo.releaseUrl);
      }
    });
  }
  if (updateLaterBtn) {
    updateLaterBtn.addEventListener('click', () => {
      state.updateDismissed = true;
      renderUpdateUI();
    });
  }
  if (loginUpdateSlot) {
    loginUpdateSlot.addEventListener('click', () => {
      if (state.updateInfo?.releaseUrl) {
        window.bsma.openReleasePage(state.updateInfo.releaseUrl);
      }
    });
  }
  if (typeof window.bsma.onUpdateProgress === 'function') {
    window.bsma.onUpdateProgress((payload) => {
      state.updateDownloading = true;
      state.updateProgressPct = Number(payload?.percent) || 0;
      renderUpdateUI();
    });
  }

  const session = await window.bsma.getSession();
  state.savedAccounts = session.accounts || [];

  if (session.authenticated) {
    state.username = session.username || '';
    state.goals = loadSavedGoals(state.username);
    showApp();
  } else {
    showLogin();
  }

  setTimeout(() => {
    runUpdateCheck({ manual: false });
  }, 2500);
})();

async function handleApiError(err) {
  const msg = String(err?.message || err || '');
  if (msg.includes('free trial has ended') || msg.includes('LICENSE_REQUIRED')) {
    await refreshLicenseUI();
    openLicenseModal({ locked: true });
    return true;
  }
  if (msg.includes('Session expired') || msg.includes('Not authenticated')) {
    resetSessionUiState();
    showLogin({ errorMessage: t('sessionExpiredMsg') });
    return true;
  }
  return false;
}

window.BSMA_SHARED = {
  state,
  t,
  escapeHtml,
  showToast,
  switchTab,
  markTabsDirty,
  renderActiveTab,
  handleApiError,
};
