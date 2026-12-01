const { app, BrowserWindow, ipcMain, safeStorage, Notification, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const api = require('./api');
const { SyllabusService } = require('./syllabus');
const updater = require('./updater');
const { LicenseService } = require('./license');

const LEGACY_SESSION_FILE = path.join(app.getPath('userData'), 'session.json');
const VAULT_FILE = path.join(app.getPath('userData'), 'auth-vault.json');
const syllabusService = new SyllabusService(path.join(app.getPath('userData'), 'syllabus-cache'));
const licenseService = new LicenseService(app.getPath('userData'), safeStorage);
let currentToken = null;
let currentUsername = null;
let currentPassword = null;
let rememberCurrentSession = false;
let reauthPromise = null;
let mainWindow = null;

function encryptSecret(secret) {
  if (!secret || !safeStorage.isEncryptionAvailable()) return null;
  return safeStorage.encryptString(String(secret)).toString('base64');
}

function decryptSecret(b64) {
  if (!b64 || !safeStorage.isEncryptionAvailable()) return null;
  try {
    return safeStorage.decryptString(Buffer.from(b64, 'base64'));
  } catch {
    return null;
  }
}

function readVault() {
  try {
    if (fs.existsSync(VAULT_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(VAULT_FILE, 'utf8'));
      return {
        activeUsername: parsed?.activeUsername || null,
        accounts: parsed?.accounts && typeof parsed.accounts === 'object' ? parsed.accounts : {},
      };
    }

    // One-time migration from legacy single-account session.json
    if (fs.existsSync(LEGACY_SESSION_FILE)) {
      const legacy = JSON.parse(fs.readFileSync(LEGACY_SESSION_FILE, 'utf8'));
      const uname = String(legacy?.username || '').trim();
      const migrated = { activeUsername: uname || null, accounts: {} };
      if (uname) {
        migrated.accounts[uname] = {
          username: uname,
          studentId: uname,
          fullName: '',
          programName: '',
          lastLoginAt: new Date().toISOString(),
          encryptedToken: legacy.encryptedToken || null,
          encryptedPassword: legacy.encryptedPassword || null,
          tokenFallback: legacy.token || null,
        };
      }
      writeVault(migrated);
      try {
        fs.unlinkSync(LEGACY_SESSION_FILE);
      } catch {
        // Ignore cleanup errors
      }
      return migrated;
    }
  } catch (err) {
    console.error('Failed to read auth vault:', err);
  }
  return { activeUsername: null, accounts: {} };
}

function writeVault(vault) {
  try {
    fs.writeFileSync(VAULT_FILE, JSON.stringify(vault, null, 2), 'utf8');
  } catch (err) {
    console.error('Failed to write auth vault:', err);
  }
}

function extractEntrySecrets(entry) {
  if (!entry) return { token: null, password: null };
  const token = entry.encryptedToken
    ? decryptSecret(entry.encryptedToken)
    : (entry.tokenFallback || null);
  const password = entry.encryptedPassword ? decryptSecret(entry.encryptedPassword) : null;
  return { token, password };
}

function listSavedAccounts(vaultArg = null) {
  const vault = vaultArg || readVault();
  return Object.values(vault.accounts || {})
    .map((acc) => ({
      username: acc.username,
      studentId: acc.studentId || acc.username,
      fullName: acc.fullName || '',
      programName: acc.programName || '',
      lastLoginAt: acc.lastLoginAt || '',
      hasSavedPassword: Boolean(acc.encryptedPassword),
      hasSavedCredentials: Boolean(acc.encryptedToken || acc.encryptedPassword || acc.tokenFallback),
    }))
    .sort((a, b) => String(b.lastLoginAt).localeCompare(String(a.lastLoginAt)));
}

function upsertAccountInVault(username, { token, password, fullName, studentId, programName, setActive = true } = {}) {
  const clean = String(username || '').trim();
  if (!clean) return;
  const vault = readVault();
  const prev = vault.accounts[clean] || { username: clean, studentId: clean, fullName: '', programName: '' };
  const next = {
    ...prev,
    username: clean,
    studentId: studentId || prev.studentId || clean,
    fullName: fullName !== undefined ? fullName : prev.fullName,
    programName: programName !== undefined ? programName : prev.programName,
    lastLoginAt: new Date().toISOString(),
  };

  if (token !== undefined) {
    if (safeStorage.isEncryptionAvailable()) {
      next.encryptedToken = token ? encryptSecret(token) : null;
      delete next.tokenFallback;
    } else {
      next.tokenFallback = token || null;
    }
  }
  if (password !== undefined) {
    if (safeStorage.isEncryptionAvailable()) {
      next.encryptedPassword = password ? encryptSecret(password) : null;
    }
  }

  vault.accounts[clean] = next;
  if (setActive) {
    vault.activeUsername = clean;
  }
  writeVault(vault);
}

function clearRuntimeSession() {
  currentToken = null;
  currentUsername = null;
  currentPassword = null;
  rememberCurrentSession = false;
}

function clearActiveSessionInVault({ removeAccount = false, clearTokenOnly = false } = {}) {
  const targetUser = currentUsername;
  clearRuntimeSession();
  const vault = readVault();
  vault.activeUsername = null;
  if (removeAccount && targetUser && vault.accounts[targetUser]) {
    delete vault.accounts[targetUser];
  } else if (clearTokenOnly && targetUser && vault.accounts[targetUser]) {
    // Log out of active portal session while keeping remembered username/DPAPI password for next sign-in
    delete vault.accounts[targetUser].encryptedToken;
    delete vault.accounts[targetUser].tokenFallback;
  }
  writeVault(vault);
  return vault;
}

function getAssetPath(fileName) {
  if (app.isPackaged) {
    const unpacked = path.join(process.resourcesPath, 'app.asar.unpacked', 'assets', fileName);
    if (fs.existsSync(unpacked)) return unpacked;
  }
  return path.join(__dirname, '..', 'assets', fileName);
}

function createWindow() {
  const iconFile = process.platform === 'win32' ? 'icon.ico' : 'icon.png';
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 960,
    minHeight: 660,
    show: false,
    backgroundColor: '#0b0f17',
    autoHideMenuBar: true,
    title: 'BSMA Student Tracker',
    icon: getAssetPath(iconFile),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
      backgroundThrottling: true,
    },
  });

  mainWindow.once('ready-to-show', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
      mainWindow.focus();
    }
  });

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

const gotInstanceLock = app.requestSingleInstanceLock();
if (!gotInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow || mainWindow.isDestroyed()) {
      createWindow();
      return;
    }
    if (mainWindow.isMinimized()) mainWindow.restore();
    if (!mainWindow.isVisible()) mainWindow.show();
    mainWindow.focus();
  });
}

app.whenReady().then(() => {
  if (!gotInstanceLock) return;
  if (process.platform === 'win32') {
    app.setAppUserModelId('com.bsma.studenttracker');
  }
  const vault = readVault();
  if (vault.activeUsername && vault.accounts[vault.activeUsername]) {
    const entry = vault.accounts[vault.activeUsername];
    const { token, password } = extractEntrySecrets(entry);
    if (token || password) {
      currentToken = token;
      currentUsername = entry.username;
      currentPassword = password;
      rememberCurrentSession = true;
    }
  }
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

async function refreshSessionToken() {
  if (!currentUsername || !currentPassword) {
    const err = new Error('Session expired. Please sign in again.');
    err.code = 'TOKEN_EXPIRED';
    throw err;
  }
  if (!reauthPromise) {
    const user = currentUsername;
    const pass = currentPassword;
    reauthPromise = (async () => {
      const re = await api.login(user, pass);
      if (re.result === 'yes' && re.token) {
        currentToken = re.token;
        if (rememberCurrentSession) {
          upsertAccountInVault(user, { token: re.token, password: pass, setActive: true });
        }
        return re.token;
      }
      const expErr = new Error(re?.message || 'Session expired. Please sign in again.');
      expErr.code = re?.result === 'no' ? 'BAD_CREDENTIALS' : 'TOKEN_EXPIRED';
      throw expErr;
    })().finally(() => {
      reauthPromise = null;
    });
  }
  return reauthPromise;
}

async function withAutoReauth(fn) {
  if (!currentToken && currentUsername && currentPassword) {
    await refreshSessionToken();
  }
  if (!currentToken) {
    const err = new Error('Not authenticated');
    err.code = 'NOT_AUTHENTICATED';
    throw err;
  }
  try {
    return await fn(currentToken);
  } catch (err) {
    if (err.code === 'TOKEN_EXPIRED') {
      if (currentUsername && currentPassword) {
        try {
          await refreshSessionToken();
          return await fn(currentToken);
        } catch (reErr) {
          if (reErr.code !== 'BAD_CREDENTIALS') {
            throw reErr;
          }
        }
      }
      const failedUser = currentUsername;
      clearActiveSessionInVault({ removeAccount: false, clearTokenOnly: true });
      const vault = readVault();
      if (failedUser && vault.accounts[failedUser]) {
        delete vault.accounts[failedUser].encryptedPassword;
        writeVault(vault);
      }
    }
    throw err;
  }
}

ipcMain.handle('auth:getSession', () => {
  const vault = readVault();
  return {
    authenticated: Boolean(currentToken || (currentUsername && currentPassword)),
    username: currentUsername || '',
    accounts: listSavedAccounts(vault),
  };
});

ipcMain.handle('auth:login', async (_event, { username, password, smsCode, remember }) => {
  const cleanUser = String(username || '').trim();
  const rawPass = String(password || '');
  if (!cleanUser || !rawPass) {
    return { ok: false, result: 'no', message: 'Please enter both Student ID and password.' };
  }

  const res = await api.login(cleanUser, rawPass, smsCode);
  if (res.result === 'yes' && res.token) {
    currentToken = res.token;
    currentUsername = cleanUser;
    currentPassword = rawPass;
    rememberCurrentSession = Boolean(remember);

    if (rememberCurrentSession) {
      upsertAccountInVault(cleanUser, { token: res.token, password: rawPass, setActive: true });
    } else {
      const vault = readVault();
      vault.activeUsername = null;
      writeVault(vault);
    }
    return {
      ok: true,
      result: 'yes',
      username: cleanUser,
      accounts: listSavedAccounts(),
    };
  }
  if (res.result === 'sms') {
    return { ok: false, result: 'sms', smsTime: res.smsTime || null };
  }
  return {
    ok: false,
    result: res.result || 'no',
    message: res.message || 'Invalid student ID or password.',
  };
});

ipcMain.handle('auth:switchAccount', async (_event, { username }) => {
  const cleanUser = String(username || '').trim();
  const vault = readVault();
  const entry = vault.accounts[cleanUser];
  if (!entry) {
    return { ok: false, requiresPassword: true, message: 'Saved account not found.' };
  }

  const { token, password } = extractEntrySecrets(entry);
  if (!token && !password) {
    return { ok: false, requiresPassword: true, message: 'Saved credentials unavailable. Please enter password.' };
  }

  if (!token && password) {
    const res = await api.login(cleanUser, password);
    if (res.result === 'yes' && res.token) {
      currentToken = res.token;
      currentUsername = cleanUser;
      currentPassword = password;
      rememberCurrentSession = true;
      upsertAccountInVault(cleanUser, { token: res.token, password, setActive: true });
      return { ok: true, result: 'yes', username: cleanUser, accounts: listSavedAccounts() };
    }
    if (res.result === 'sms') {
      return { ok: false, result: 'sms', smsTime: res.smsTime || null, username: cleanUser };
    }
    return {
      ok: false,
      requiresPassword: true,
      message: res.message || 'Saved password expired or changed. Please sign in again.',
    };
  }

  currentToken = token;
  currentUsername = cleanUser;
  currentPassword = password;
  rememberCurrentSession = true;
  upsertAccountInVault(cleanUser, { setActive: true });
  return { ok: true, result: 'yes', username: cleanUser, accounts: listSavedAccounts() };
});

ipcMain.handle('auth:prefillAccount', (_event, { username }) => {
  const cleanUser = String(username || '').trim();
  const vault = readVault();
  const entry = vault.accounts[cleanUser];
  if (!entry) {
    return { ok: false };
  }
  const { password } = extractEntrySecrets(entry);
  return {
    ok: true,
    username: entry.username,
    hasSavedPassword: Boolean(password),
    password: password || '',
  };
});

ipcMain.handle('auth:logout', (_event, payload = {}) => {
  const mode = payload?.mode === 'switch' ? 'switch' : 'signout';
  // On Sign Out, clear active portal session token so auto-login stops, while keeping saved credentials if user chose Remember Me (use × to forget).
  const vault = clearActiveSessionInVault({ removeAccount: false, clearTokenOnly: mode !== 'switch' });
  return { ok: true, mode, accounts: listSavedAccounts(vault) };
});

ipcMain.handle('auth:forgetAccount', (_event, { username }) => {
  const cleanUser = String(username || '').trim();
  if (currentUsername === cleanUser) {
    clearRuntimeSession();
  }
  const vault = readVault();
  if (vault.activeUsername === cleanUser) {
    vault.activeUsername = null;
  }
  if (vault.accounts[cleanUser]) {
    delete vault.accounts[cleanUser];
  }
  writeVault(vault);
  return { ok: true, accounts: listSavedAccounts(vault) };
});

ipcMain.handle('portal:fetchAll', async () => {
  const lic = licenseService.getStatus();
  if (!lic.allowed) {
    const err = new Error('License activation required. Please enter a valid BSMA Tracker license key.');
    err.code = 'LICENSE_REQUIRED';
    throw err;
  }
  const data = await withAutoReauth((token) => api.getAllDashboardData(token));
  if (rememberCurrentSession && currentUsername) {
    const stu = data?.student?.student;
    const edu = data?.card?.edu;
    const prog = data?.student?.program;
    const fullName = stu
      ? `${stu.firstName || stu.name || ''} ${stu.lastName || ''}`.trim()
      : '';
    const programName = edu?.altSchoolName || edu?.programName || prog?.name || '';
    const studentId = stu?.id ? String(stu.id) : currentUsername;

    const existingVault = readVault();
    const existingEntry = existingVault.accounts?.[currentUsername];
    const unchangedVault =
      existingEntry &&
      existingVault.activeUsername === currentUsername &&
      existingEntry.studentId === studentId &&
      (existingEntry.fullName || '') === fullName &&
      (existingEntry.programName || '') === programName;

    if (!unchangedVault) {
      upsertAccountInVault(currentUsername, {
        fullName: fullName || undefined,
        studentId,
        programName: programName || undefined,
        setActive: true,
      });
    }
  }
  return {
    ...data,
    authUsername: currentUsername,
    savedAccounts: listSavedAccounts(),
  };
});

ipcMain.handle('portal:fetchSubjectDetails', async (_event, resultId) => {
  const res = await withAutoReauth((token) => api.getCardDetails(token, resultId));
  return res?.data || [];
});

ipcMain.handle('syllabus:getParsed', async (_event, { bookId, forceRefresh }) => {
  return withAutoReauth((token) => syllabusService.getParsedSyllabus(token, bookId, Boolean(forceRefresh)));
});

ipcMain.handle('syllabus:scanMany', async (_event, bookIds) => {
  const uniqueIds = Array.from(new Set((bookIds || []).filter(Boolean)));
  return withAutoReauth(async (token) => {
    const entries = await Promise.all(
      uniqueIds.map(async (bookId) => {
        try {
          const parsed = await syllabusService.getParsedSyllabus(token, bookId, false);
          return [bookId, parsed];
        } catch (err) {
          if (err.code === 'TOKEN_EXPIRED') throw err;
          return [bookId, { bookId, weeks: [], mainLiterature: [], extraLiterature: [], parseError: err.message }];
        }
      })
    );
    return Object.fromEntries(entries);
  });
});

ipcMain.handle('syllabus:download', async (_event, { bookId, suggestedName }) => {
  const safeBase = (suggestedName || `syllabus-${bookId}`).replace(/[<>:"/\\|?*]/g, '_');
  const defaultPath = path.join(app.getPath('downloads'), `${safeBase}.pdf`);
  const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
    defaultPath,
    filters: [{ name: 'PDF Documents', extensions: ['pdf'] }],
  });
  if (canceled || !filePath) return { saved: false, canceled: true };
  const result = await withAutoReauth((token) => syllabusService.downloadFile(token, bookId, filePath));
  return { saved: true, ...result };
});

ipcMain.handle('syllabus:openPdf', async (_event, bookId) => {
  const localPath = await withAutoReauth((token) => syllabusService.ensureLocalFile(token, bookId));
  const errStr = await shell.openPath(localPath);
  if (errStr) throw new Error(errStr);
  return { opened: true, filePath: localPath };
});

ipcMain.handle('theme:pickBackgroundImage', async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
    title: 'Select Background Image',
    properties: ['openFile'],
    filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] }],
  });
  if (canceled || !filePaths || !filePaths[0]) return { selected: false };
  const filePath = filePaths[0];
  try {
    const stat = await fs.promises.stat(filePath);
    if (stat.size > 12 * 1024 * 1024) {
      return { selected: false, error: 'Image too large (max 12 MB).' };
    }
    const ext = path.extname(filePath).toLowerCase().replace('.', '') || 'png';
    const mime = ext === 'jpg' ? 'image/jpeg' : `image/${ext}`;
    const buf = await fs.promises.readFile(filePath);
    return { selected: true, dataUrl: `data:${mime};base64,${buf.toString('base64')}`, fileName: path.basename(filePath) };
  } catch (err) {
    return { selected: false, error: err.message };
  }
});

ipcMain.handle('notify:show', (_event, { title, body }) => {
  if (Notification.isSupported()) {
    new Notification({ title, body }).show();
  }
});

ipcMain.handle('app:getVersion', () => {
  return app.getVersion();
});

ipcMain.handle('update:check', async () => {
  return updater.checkForUpdates();
});

ipcMain.handle('update:install', async (_event, updateInfo) => {
  return updater.downloadAndInstallUpdate(updateInfo || {}, (progress) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('update:progress', progress);
    }
  });
});

ipcMain.handle('update:openReleasePage', async (_event, url) => {
  const target = typeof url === 'string' && url.startsWith('https://github.com/ladodavitadze15/BSMA-Tracker-1.0.0')
    ? url
    : updater.REPO_URL;
  await shell.openExternal(target);
  return { opened: true };
});

ipcMain.handle('license:getStatus', () => {
  return licenseService.getStatus();
});

ipcMain.handle('license:activate', (_event, { key } = {}) => {
  return licenseService.activateKey(key);
});

ipcMain.handle('license:deactivate', () => {
  return licenseService.deactivateKey();
});

// ============================================================================
// PORTAL MODULE IPC HANDLERS (ALL 9 BSMA PORTAL FEATURES)
// ============================================================================
function requireLicensed() {
  const lic = licenseService.getStatus();
  if (!lic.allowed) {
    const err = new Error('License activation required. Please enter a valid BSMA Tracker license key.');
    err.code = 'LICENSE_REQUIRED';
    throw err;
  }
}

function isSafeHttpUrl(url) {
  if (typeof url !== 'string' || !url.trim()) return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function sanitizeDownloadFilename(name, fallback = 'bsma-file') {
  const base = String(name || fallback).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim();
  return base || fallback;
}

function getPortalDownloadDir() {
  const dir = path.join(app.getPath('userData'), 'portal-downloads');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function detectFileExtFromMeta(fileName, contentType) {
  const existing = path.extname(String(fileName || ''));
  if (existing) return '';
  const ct = String(contentType || '').toLowerCase();
  if (ct.includes('pdf')) return '.pdf';
  if (ct.includes('wordprocessingml')) return '.docx';
  if (ct.includes('msword')) return '.doc';
  if (ct.includes('spreadsheetml')) return '.xlsx';
  if (ct.includes('presentationml')) return '.pptx';
  if (ct.includes('png')) return '.png';
  if (ct.includes('jpeg') || ct.includes('jpg')) return '.jpg';
  if (ct.includes('zip')) return '.zip';
  return '';
}

ipcMain.handle('portal:openExternalUrl', async (_event, url) => {
  requireLicensed();
  if (!isSafeHttpUrl(url)) {
    throw new Error('Only http/https URLs can be opened externally.');
  }
  await shell.openExternal(String(url).trim());
  return { opened: true };
});

ipcMain.handle('portal:getTimetable', async (_event, params = {}) => {
  requireLicensed();
  return withAutoReauth((token) => api.getTimetableWeek(token, params));
});

ipcMain.handle('portal:getZoomAndElLearning', async (_event, { page = 1, limit = 20 } = {}) => {
  requireLicensed();
  return withAutoReauth(async (token) => {
    const [zoomRes, evRes] = await Promise.all([
      api.getZoomLinks(token).catch(() => ({ data: [] })),
      api.getElLearningEvents(token, page, limit).catch(() => ({ data: [], total: 0 })),
    ]);
    return {
      zoomLinks: Array.isArray(zoomRes?.data) ? zoomRes.data : [],
      events: Array.isArray(evRes?.data) ? evRes.data : [],
      total: Number(evRes?.total || 0),
    };
  });
});

ipcMain.handle('portal:markElLearningRead', async () => {
  requireLicensed();
  return withAutoReauth((token) => api.markElLearningRead(token));
});

ipcMain.handle('portal:getExams', async (_event, { examType = 3 } = {}) => {
  requireLicensed();
  return withAutoReauth(async (token) => {
    const typeNum = Number(examType || 3);
    const examsRes = await api.getExamSubjects(token, typeNum);
    const subjects = Array.isArray(examsRes?.subjects) ? examsRes.subjects : [];
    const slotsByListId = {};
    if (examsRes?.selectionOpen && subjects.length > 0) {
      await Promise.all(
        subjects.map(async (subj) => {
          try {
            const sRes = await api.getExamSlots(token, subj.listId, typeNum);
            slotsByListId[subj.listId] = Array.isArray(sRes?.data) ? sRes.data : [];
          } catch {
            slotsByListId[subj.listId] = [];
          }
        })
      );
    }
    return {
      examType: typeNum,
      selectionOpen: Boolean(examsRes?.selectionOpen),
      subjects,
      slotsByListId,
    };
  });
});

ipcMain.handle('portal:pickExamSlot', async (_event, { listId, scheduleId, examType = 3 } = {}) => {
  requireLicensed();
  return withAutoReauth((token) => api.pickExamSlot(token, listId, scheduleId, examType));
});

ipcMain.handle('portal:cancelExamSlot', async (_event, { listId, examType = 3 } = {}) => {
  requireLicensed();
  return withAutoReauth((token) => api.cancelExamSlot(token, listId, examType));
});

ipcMain.handle('portal:getLmsGroupsAndCourses', async (_event, { learningYear, registrationGroupId } = {}) => {
  requireLicensed();
  return withAutoReauth(async (token) => {
    const groupsRes = await api.getRegistrationGroups(token).catch(() => ({ list: [] }));
    const groups = Array.isArray(groupsRes?.list) ? groupsRes.list : [];
    let selectedGroup = groups.find((g) => String(g.id) === String(registrationGroupId));
    if (!selectedGroup) {
      selectedGroup = groups.find((g) => String(g.id) === String(groupsRes?.selectedGroupId)) || groups[0] || null;
    }
    const targetYear = learningYear || selectedGroup?.learningYear || '';
    const targetGroupId = registrationGroupId || selectedGroup?.id || '';
    let courses = [];
    if (targetGroupId) {
      const cRes = await api.getLmsCourses(token, {
        learning_year: targetYear,
        registrationGroupId: targetGroupId,
      }).catch(() => ({ data: [] }));
      courses = Array.isArray(cRes?.data) ? cRes.data : [];
    }
    return {
      groups,
      selectedGroup,
      courses,
    };
  });
});

ipcMain.handle('portal:getLmsCourseContent', async (_event, { courseId, groupId } = {}) => {
  requireLicensed();
  return withAutoReauth(async (token) => {
    const [annRes, assRes, matRes] = await Promise.all([
      api.getLmsAnnouncements(token, { courseId, groupId }).catch(() => ({ data: [] })),
      api.getLmsAssignments(token, { courseId, groupId }).catch(() => ({ data: [] })),
      api.getLmsMaterials(token, { courseId, groupId }).catch(() => ({ data: [] })),
    ]);
    api.markLmsAssignmentsSeen(token, { group_id: groupId, id: courseId }).catch(() => {});
    return {
      announcements: Array.isArray(annRes?.data) ? annRes.data : [],
      assignments: Array.isArray(assRes?.data) ? assRes.data : [],
      materials: Array.isArray(matRes?.data) ? matRes.data : [],
    };
  });
});

ipcMain.handle('portal:addLmsComment', async (_event, { announcementId, comment } = {}) => {
  requireLicensed();
  return withAutoReauth((token) => api.addLmsAnnouncementComment(token, { announcementId, comment }));
});

ipcMain.handle('portal:downloadExternalFile', async (_event, { url, suggestedName, openAfter = false } = {}) => {
  requireLicensed();
  if (!isSafeHttpUrl(url)) {
    throw new Error('Only http/https download URLs are allowed.');
  }
  const res = await fetch(String(url).trim(), { signal: AbortSignal.timeout(30000) });
  if (!res.ok) {
    throw new Error(`Download failed with HTTP ${res.status}`);
  }
  const contentLen = Number(res.headers.get('content-length') || 0);
  if (contentLen > 50 * 1024 * 1024) {
    throw new Error('File exceeds 50 MB download limit.');
  }
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > 50 * 1024 * 1024) {
    throw new Error('File exceeds 50 MB download limit.');
  }
  const urlPathName = (() => {
    try {
      const p = new URL(url).pathname.split('/').pop();
      return p ? decodeURIComponent(p) : '';
    } catch {
      return '';
    }
  })();
  const rawName = suggestedName || urlPathName || 'bsma-material';
  const ext = detectFileExtFromMeta(rawName, res.headers.get('content-type'));
  const finalName = sanitizeDownloadFilename(rawName) + ext;

  if (openAfter) {
    const localPath = path.join(getPortalDownloadDir(), finalName);
    await fs.promises.writeFile(localPath, buf);
    const errStr = await shell.openPath(localPath);
    if (errStr) throw new Error(errStr);
    return { opened: true, filePath: localPath };
  }

  const defaultPath = path.join(app.getPath('downloads'), finalName);
  const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, { defaultPath });
  if (canceled || !filePath) return { saved: false, canceled: true };
  await fs.promises.writeFile(filePath, buf);
  return { saved: true, filePath };
});

ipcMain.handle('portal:getNotifications', async (_event, params = {}) => {
  requireLicensed();
  return withAutoReauth((token) => api.getNotifications(token, params));
});

ipcMain.handle('portal:markNotificationRead', async (_event, { notification } = {}) => {
  requireLicensed();
  return withAutoReauth((token) => api.markNotificationRead(token, notification || {}));
});

ipcMain.handle('portal:getTasks', async (_event, params = {}) => {
  requireLicensed();
  return withAutoReauth((token) => api.getMiniTasks(token, params));
});

ipcMain.handle('portal:markTasksRead', async () => {
  requireLicensed();
  return withAutoReauth((token) => api.markTasksRead(token));
});

ipcMain.handle('portal:getCalendar', async (_event, { weekOffset = 0, page = 1, limit = 20 } = {}) => {
  requireLicensed();
  return withAutoReauth(async (token) => {
    const [weekData, nativeList, mandatory] = await Promise.all([
      api.getCalendarItems(token, { weekOffset, filter: {} }).catch(() => ({ dates: [], items: [] })),
      api.getCalendarNativeList(token, page, limit, {}).catch(() => ({ data: [], total: 0 })),
      api.getMandatoryCalendarEvents(token).catch(() => ({ result: 'no', notSeen: [] })),
    ]);
    return {
      weekOffset: Number(weekOffset || 0),
      dates: weekData?.dates || [],
      items: weekData?.items || [],
      nativeList: Array.isArray(nativeList?.data) ? nativeList.data : [],
      total: Number(nativeList?.total || 0),
      mandatory,
    };
  });
});

ipcMain.handle('portal:markCalendarSeen', async (_event, { id } = {}) => {
  requireLicensed();
  return withAutoReauth((token) => api.markCalendarEventSeen(token, id));
});

ipcMain.handle('portal:getFinancesAndFellowship', async (_event, { learningSeasonId = null, page = 1, limit = 20 } = {}) => {
  requireLicensed();
  return withAutoReauth(async (token) => {
    const [yearsRes, financesRes, verifyRes, eventsRes, stipendRes, menuRes, availRes, myDatesRes] = await Promise.all([
      api.getFinanceLearningYears(token).catch(() => ({ data: [] })),
      api.getStudentFinances(token).catch(() => ({ data: [] })),
      api.getFinanceVerifyStatus(token).catch(() => null),
      api.getFinanceEvents(token, page, limit).catch(() => ({ data: [], total: 0 })),
      api.checkStipendiaInfo(token).catch(() => null),
      api.getFellowshipMenu(token).catch(() => null),
      api.getFellowshipDates(token, 1, 25).catch(() => ({ data: [], dates: {} })),
      api.getFellowshipStudentDates(token, 1, 25).catch(() => ({ data: [], total: 0 })),
    ]);
    const learningYears = Array.isArray(yearsRes?.data) ? yearsRes.data : [];
    const activeSeasonId = learningSeasonId || (learningYears[0]?.id ?? null);
    const meta = activeSeasonId !== null
      ? await api.getFinanceMeta(token, activeSeasonId).catch(() => null)
      : null;

    return {
      learningYears,
      activeSeasonId,
      meta,
      finances: Array.isArray(financesRes?.data) ? financesRes.data : [],
      verifyStatus: verifyRes,
      events: Array.isArray(eventsRes?.data) ? eventsRes.data : [],
      eventsTotal: Number(eventsRes?.total || 0),
      stipendiaInfo: stipendRes,
      fellowshipMenu: menuRes,
      fellowshipAvailable: availRes,
      fellowshipMyDates: Array.isArray(myDatesRes?.data) ? myDatesRes.data : [],
    };
  });
});

ipcMain.handle('portal:reserveFellowshipDate', async (_event, { payload } = {}) => {
  requireLicensed();
  return withAutoReauth((token) => api.reserveFellowshipDate(token, payload || {}));
});

ipcMain.handle('portal:cancelFellowshipDate', async (_event, { payload } = {}) => {
  requireLicensed();
  return withAutoReauth((token) => api.cancelFellowshipDate(token, payload || {}));
});

ipcMain.handle('portal:getDocsAndCommands', async (_event, { page = 1, limit = 25 } = {}) => {
  requireLicensed();
  return withAutoReauth(async (token) => {
    const [docsRes, cmdRes] = await Promise.all([
      api.getElDocumentsList(token).catch(() => ({ result: 'no', data: [] })),
      api.getCommands(token, page, limit, {}).catch(() => ({ data: [], total: 0 })),
    ]);
    return {
      documents: Array.isArray(docsRes?.data) ? docsRes.data : [],
      commands: Array.isArray(cmdRes?.data) ? cmdRes.data : [],
      commandsTotal: Number(cmdRes?.total || 0),
    };
  });
});

ipcMain.handle('portal:downloadElDocument', async (_event, { docId, fileIndex = 0, suggestedName, openAfter = false } = {}) => {
  requireLicensed();
  const { buffer, contentType, fileName } = await withAutoReauth((token) =>
    api.downloadElDocumentBinary(token, docId, fileIndex)
  );
  const baseName = fileName || suggestedName || `bsma-document-${docId}-${Number(fileIndex) + 1}`;
  const ext = detectFileExtFromMeta(baseName, contentType) || '.pdf';
  const finalName = sanitizeDownloadFilename(baseName) + (path.extname(baseName) ? '' : ext);

  if (openAfter) {
    const localPath = path.join(getPortalDownloadDir(), finalName);
    await fs.promises.writeFile(localPath, buffer);
    const errStr = await shell.openPath(localPath);
    if (errStr) throw new Error(errStr);
    return { opened: true, filePath: localPath };
  }

  const defaultPath = path.join(app.getPath('downloads'), finalName);
  const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
    defaultPath,
    filters: [{ name: 'Documents', extensions: ['pdf', 'docx', 'doc', 'png', 'jpg'] }],
  });
  if (canceled || !filePath) return { saved: false, canceled: true };
  await fs.promises.writeFile(filePath, buffer);
  return { saved: true, filePath };
});

ipcMain.handle('portal:getChancellery', async (_event, { page = 1, limit = 20 } = {}) => {
  requireLicensed();
  return withAutoReauth(async (token) => {
    const [journalsRes, reappealRes, appelRes] = await Promise.all([
      api.getChancelleryJournals(token, page, limit).catch(() => ({ data: [], total: 0 })),
      api.getReappealSubjects(token).catch(() => ({ data: [] })),
      api.getAppelationData(token, {}).catch(() => ({ data: [] })),
    ]);
    return {
      journals: Array.isArray(journalsRes?.data) ? journalsRes.data : [],
      journalsTotal: Number(journalsRes?.total || 0),
      reappealSubjects: Array.isArray(reappealRes?.data) ? reappealRes.data : [],
      appelation: Array.isArray(appelRes?.data) ? appelRes.data : (Array.isArray(appelRes) ? appelRes : []),
    };
  });
});

ipcMain.handle('portal:getAppealComments', async (_event, { id } = {}) => {
  requireLicensed();
  return withAutoReauth((token) => api.getAppealComments(token, id));
});

ipcMain.handle('portal:getOfficialGpa', async (_event, { eduId } = {}) => {
  requireLicensed();
  return withAutoReauth(async (token) => {
    const [bySemester, bySeason] = await Promise.all([
      api.getGpaBySemester(token, eduId).catch(() => null),
      api.getGpaBySeason(token, eduId).catch(() => null),
    ]);
    return {
      bySemester: bySemester?.data || null,
      bySeason: bySeason?.data || null,
    };
  });
});

ipcMain.handle('portal:getSubjectComments', async (_event, { resultId } = {}) => {
  requireLicensed();
  return withAutoReauth((token) => api.getCardStudentComments(token, resultId));
});

ipcMain.handle('portal:getLibraryMeta', async () => {
  requireLicensed();
  return withAutoReauth((token) => api.getLibraryMeta(token));
});

ipcMain.handle('portal:getLibraryItems', async (_event, { filter = {}, page = 1, limit = 20 } = {}) => {
  requireLicensed();
  return withAutoReauth((token) => api.getLibraryItems(token, { filter, page, limit }));
});

ipcMain.handle('portal:getBorrowedBooks', async (_event, { page = 1, limit = 20 } = {}) => {
  requireLicensed();
  return withAutoReauth(async (token) => {
    const [outed, booking] = await Promise.all([
      api.getBorrowedBooks(token, page, limit).catch(() => ({ data: [], total: 0 })),
      api.getLibraryBookingInfo(token, {}).catch(() => null),
    ]);
    return {
      items: Array.isArray(outed?.data) ? outed.data : [],
      total: Number(outed?.total || 0),
      bookingInfo: booking,
    };
  });
});

ipcMain.handle('portal:toggleLibraryBookmark', async (_event, { id, save = true } = {}) => {
  requireLicensed();
  return withAutoReauth((token) => (save ? api.saveMyLibraryBook(token, id) : api.removeMyLibraryBook(token, id)));
});
