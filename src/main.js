const { app, BrowserWindow, ipcMain, safeStorage, Notification, dialog, shell, Tray, Menu, nativeImage } = require('electron');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const api = require('./api');
const { SyllabusService } = require('./syllabus');
const updater = require('./updater');
const { LicenseService } = require('./license');

const LEGACY_SESSION_FILE = path.join(app.getPath('userData'), 'session.json');
const VAULT_FILE = path.join(app.getPath('userData'), 'auth-vault.json');
const APP_SETTINGS_FILE = path.join(app.getPath('userData'), 'app-settings.json');
const OFFLINE_CACHE_DIR = path.join(app.getPath('userData'), 'offline-cache');
const syllabusService = new SyllabusService(path.join(app.getPath('userData'), 'syllabus-cache'));
const licenseService = new LicenseService(app.getPath('userData'), safeStorage);
let currentToken = null;
let currentUsername = null;
let currentPassword = null;
let rememberCurrentSession = false;
let reauthPromise = null;
let mainWindow = null;
let appTray = null;
let isQuitting = false;
let appSettings = { minimizeToTray: true, classReminders: true };

function loadAppSettings() {
  try {
    if (fs.existsSync(APP_SETTINGS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(APP_SETTINGS_FILE, 'utf8'));
      appSettings = {
        minimizeToTray: parsed?.minimizeToTray !== false,
        classReminders: parsed?.classReminders !== false,
      };
    }
  } catch {
    appSettings = { minimizeToTray: true, classReminders: true };
  }
  return appSettings;
}

function saveAppSettings(patch = {}) {
  appSettings = {
    ...appSettings,
    ...patch,
    minimizeToTray: patch.minimizeToTray !== undefined ? Boolean(patch.minimizeToTray) : appSettings.minimizeToTray,
    classReminders: patch.classReminders !== undefined ? Boolean(patch.classReminders) : appSettings.classReminders,
  };
  try {
    fs.mkdirSync(path.dirname(APP_SETTINGS_FILE), { recursive: true });
    fs.writeFileSync(APP_SETTINGS_FILE, JSON.stringify(appSettings, null, 2), 'utf8');
  } catch {
    // ignore
  }
  return appSettings;
}

function getOfflineSnapshotPath(username) {
  const clean = String(username || '').trim().toLowerCase();
  if (!clean) return null;
  const hash = crypto.createHash('sha256').update(clean).digest('hex').slice(0, 20);
  return path.join(OFFLINE_CACHE_DIR, `snap-${hash}.json`);
}

function saveOfflineSnapshot(username, data) {
  const filePath = getOfflineSnapshotPath(username);
  if (!filePath || !data) return;
  try {
    fs.mkdirSync(OFFLINE_CACHE_DIR, { recursive: true });
    const payload = JSON.stringify({ savedAt: Date.now(), username, data });
    const tmp = `${filePath}.tmp`;
    fs.writeFileSync(tmp, payload, 'utf8');
    try {
      fs.renameSync(tmp, filePath);
    } catch {
      fs.writeFileSync(filePath, payload, 'utf8');
    }
  } catch {
    // ignore snapshot write errors
  }
}

function loadOfflineSnapshot(username) {
  const filePath = getOfflineSnapshotPath(username);
  if (!filePath || !fs.existsSync(filePath)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    if (parsed && parsed.data) {
      return { savedAt: parsed.savedAt || Date.now(), data: parsed.data };
    }
  } catch {
    // ignore corrupt snapshot
  }
  return null;
}

function deleteOfflineSnapshot(username) {
  const filePath = getOfflineSnapshotPath(username);
  if (filePath && fs.existsSync(filePath)) {
    try { fs.unlinkSync(filePath); } catch { /* ignore */ }
  }
}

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

  // Prevent accidental external navigation or popups inside the Electron renderer window.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isSafeHttpUrl(url)) shell.openExternal(url).catch(() => {});
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!String(url || '').startsWith('file://')) {
      event.preventDefault();
      if (isSafeHttpUrl(url)) shell.openExternal(url).catch(() => {});
    }
  });

  // Minimize to Windows System Tray on close when enabled (unless explicitly quitting).
  mainWindow.on('close', (event) => {
    if (!isQuitting && appSettings.minimizeToTray && appTray) {
      event.preventDefault();
      mainWindow.hide();
    }
  });

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow();
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function createTray() {
  if (appTray) return appTray;
  try {
    const iconFile = process.platform === 'win32' ? 'icon.ico' : 'icon.png';
    const icon = nativeImage.createFromPath(getAssetPath(iconFile));
    appTray = new Tray(icon);
    appTray.setToolTip('BSMA Student Tracker');

    const menu = Menu.buildFromTemplate([
      {
        label: 'Open BSMA Tracker',
        click: () => showMainWindow(),
      },
      {
        label: 'Sync Now',
        click: () => {
          showMainWindow();
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('app:triggerSync');
          }
        },
      },
      { type: 'separator' },
      {
        label: 'Quit',
        click: () => {
          isQuitting = true;
          app.quit();
        },
      },
    ]);
    appTray.setContextMenu(menu);
    appTray.on('click', () => showMainWindow());
    appTray.on('double-click', () => showMainWindow());
  } catch {
    appTray = null;
  }
  return appTray;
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

app.on('before-quit', () => {
  isQuitting = true;
});

app.whenReady().then(() => {
  if (!gotInstanceLock) return;
  loadAppSettings();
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
  createTray();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' && isQuitting) app.quit();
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
    if (currentUsername && currentUsername !== cleanUser) {
      resetElibRuntimeSession();
    }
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
      resetElibRuntimeSession();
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

  resetElibRuntimeSession();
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
  api.clearCaches();
  resetElibRuntimeSession();
  // On Sign Out, clear active portal session token so auto-login stops, while keeping saved credentials if user chose Remember Me (use × to forget).
  const vault = clearActiveSessionInVault({ removeAccount: false, clearTokenOnly: mode !== 'switch' });
  return { ok: true, mode, accounts: listSavedAccounts(vault) };
});

ipcMain.handle('auth:forgetAccount', (_event, { username }) => {
  const cleanUser = String(username || '').trim();
  if (currentUsername === cleanUser) {
    api.clearCaches();
    clearRuntimeSession();
    resetElibRuntimeSession();
  }
  clearElibVault(cleanUser);
  deleteOfflineSnapshot(cleanUser);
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
    const edu = data?.card?.view || data?.card?.edu;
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
  const resultPayload = {
    ...data,
    authUsername: currentUsername,
    savedAccounts: listSavedAccounts(),
  };
  if (currentUsername) {
    saveOfflineSnapshot(currentUsername, resultPayload);
  }
  return resultPayload;
});

ipcMain.handle('portal:getOfflineSnapshot', () => {
  requireLicensed();
  if (!currentUsername) return null;
  return loadOfflineSnapshot(currentUsername);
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
    const n = new Notification({ title, body });
    n.on('click', () => showMainWindow());
    n.show();
  }
});

ipcMain.handle('notify:classReminder', (_event, { title, body, zoomUrl = '' } = {}) => {
  if (!appSettings.classReminders || !Notification.isSupported()) return { shown: false };
  const n = new Notification({ title, body });
  n.on('click', () => {
    if (zoomUrl && isSafeHttpUrl(zoomUrl)) {
      shell.openExternal(String(zoomUrl).trim()).catch(() => {});
    } else {
      showMainWindow();
    }
  });
  n.show();
  return { shown: true };
});

ipcMain.handle('app:getSettings', () => {
  return { ...appSettings };
});

ipcMain.handle('app:setSettings', (_event, patch = {}) => {
  return { ...saveAppSettings(patch) };
});

ipcMain.handle('app:getVersion', () => {
  return app.getVersion();
});

ipcMain.handle('update:check', async () => {
  return updater.checkForUpdates();
});

ipcMain.handle('update:install', async (_event, updateInfo) => {
  isQuitting = true;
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
    const targetYear = learningYear || selectedGroup?.year || selectedGroup?.learningYear || '';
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
  return withAutoReauth(async (token) => {
    try {
      return await api.getMiniTasks(token, params);
    } catch (err) {
      if (err?.isNotFound || err?.status === 404) {
        return { unavailable: true, data: [], total: 0, message: err.message };
      }
      throw err;
    }
  });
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

ipcMain.handle('portal:getFinancesAndFellowship', async (_event, { learningSeasonId = null, page = 1, limit = 20, eduId = null } = {}) => {
  requireLicensed();
  return withAutoReauth(async (token) => {
    const track = async (fn, fallback = null) => {
      try {
        return { ok: true, data: await fn() };
      } catch (err) {
        return { ok: false, unavailable: Boolean(err?.isNotFound || err?.status === 404), status: err?.status || null, error: err?.message, data: fallback };
      }
    };

    const [
      regInfoR,
      regHistR,
      userExtraR,
      dashInfoR,
      yearsR,
      financesR,
      verifyR,
      eventsR,
      stipendR,
      menuR,
      availR,
      myDatesR,
    ] = await Promise.all([
      track(() => api.getRegistrationStudentInfo(token), null),
      track(() => api.getRegistrationHistory(token), { data: [] }),
      track(() => api.getChancelleryUserInfoExtra(token), null),
      eduId ? track(() => api.getDashboardInfo(token, eduId), null) : Promise.resolve({ ok: false, data: null }),
      track(() => api.getFinanceLearningYears(token), { data: [] }),
      track(() => api.getStudentFinances(token), { data: [] }),
      track(() => api.getFinanceVerifyStatus(token), null),
      track(() => api.getFinanceEvents(token, page, limit), { data: [], total: 0 }),
      track(() => api.checkStipendiaInfo(token), null),
      track(() => api.getFellowshipMenu(token), null),
      track(() => api.getFellowshipDates(token, 1, 25), { data: [], dates: {} }),
      track(() => api.getFellowshipStudentDates(token, 1, 25), { data: [], total: 0 }),
    ]);

    const learningYears = Array.isArray(yearsR.data?.data) ? yearsR.data.data : [];
    const activeSeasonId = learningSeasonId || (learningYears[0]?.id ?? null);
    const meta = activeSeasonId !== null
      ? await api.getFinanceMeta(token, activeSeasonId).catch(() => null)
      : null;

    const legacyFinancesAvailable = Boolean(yearsR.ok || financesR.ok || eventsR.ok || verifyR.ok);
    const fellowshipBookingAvailable = Boolean(availR.ok || myDatesR.ok);
    const extra = userExtraR.data || null;
    const dashView = dashInfoR.data?.view || null;
    const dashProgView = Array.isArray(dashInfoR.data?.programView) ? dashInfoR.data.programView[0] || null : null;

    return {
      legacyFinancesAvailable,
      fellowshipBookingAvailable,
      registrationInfo: regInfoR.data ? {
        balance: regInfoR.data.balance ?? null,
        calcCredits: regInfoR.data.calcCredits || null,
      } : null,
      portalAccountView: dashView ? {
        financeVerified: Boolean(dashView.financeVerified),
        allowBuyCredit: Boolean(dashView.allowBuyCredit),
        defaultCurrency: dashView.defaultCurrency ?? 1,
        gpa: dashView.gpa ?? dashProgView?.gpa ?? null,
        credit: dashView.credit ?? dashProgView?.sumOfCredit ?? null,
        programCredit: dashView.programCredit ?? dashProgView?.programCredit ?? null,
        averageScore: dashView.averageScore ?? null,
        averageResult: dashView.averageResult ?? null,
        status: dashView.status || null,
      } : null,
      officialExtra: extra ? {
        credit: extra.st_credit ?? null,
        gpa: extra.st_gpa ?? null,
        validUntil: extra.st_valid_until || null,
        yearWord: extra.st_year_word || null,
      } : null,
      registrationHistory: Array.isArray(regHistR.data?.data) ? regHistR.data.data : [],
      learningYears,
      activeSeasonId,
      meta,
      finances: Array.isArray(financesR.data?.data) ? financesR.data.data : [],
      verifyStatus: verifyR.data,
      events: Array.isArray(eventsR.data?.data) ? eventsR.data.data : [],
      eventsTotal: Number(eventsR.data?.total || 0),
      stipendiaInfo: stipendR.data,
      fellowshipMenu: menuR.data,
      fellowshipAvailable: availR.data,
      fellowshipMyDates: Array.isArray(myDatesR.data?.data) ? myDatesR.data.data : [],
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

// Public bilingual BSMA Academy News feed (https://bsma.edu.ge/webApi/plugin/news/{en|ka})
const academyNewsCache = new Map();
const ACADEMY_NEWS_TTL_MS = 10 * 60 * 1000;

function stripHtmlToExcerpt(html, title = '') {
  if (!html) return '';
  let text = String(html)
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<img[^>]*>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&ndash;/gi, '–')
    .replace(/&mdash;/gi, '—')
    .replace(/&rsquo;|&lsquo;|&#39;/gi, "'")
    .replace(/&rdquo;|&ldquo;|&quot;/gi, '"')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim();
  const cleanTitle = String(title || '').trim();
  if (cleanTitle && text.toLowerCase().startsWith(cleanTitle.toLowerCase())) {
    text = text.slice(cleanTitle.length).trim();
  }
  if (text.length > 210) {
    text = `${text.slice(0, 207).replace(/\s+\S*$/, '')}…`;
  }
  return text;
}

ipcMain.handle('portal:getAcademyNews', async (_event, { lang = 'en', limit = 10, forceRefresh = false } = {}) => {
  const safeLang = lang === 'ka' ? 'ka' : 'en';
  const safeLimit = Math.min(20, Math.max(1, Number(limit) || 10));
  const cacheKey = `${safeLang}:${safeLimit}`;
  const cached = academyNewsCache.get(cacheKey);
  if (!forceRefresh && cached && Date.now() - cached.at < ACADEMY_NEWS_TTL_MS) {
    return cached.payload;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetch(
      `https://bsma.edu.ge/webApi/plugin/news/${safeLang}?start=0&limit=${safeLimit}&order=DESC`,
      {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      }
    );
    if (!res.ok) {
      throw new Error(`BSMA news HTTP ${res.status}`);
    }
    const json = await res.json();
    const rawList = Array.isArray(json?.data) ? json.data : [];
    const items = rawList.map((item) => {
      const id = item?.id;
      const title = String(item?.title || '').trim();
      const rawImg = String(item?.image || '').trim();
      const imageUrl = rawImg
        ? (rawImg.startsWith('http') ? rawImg : `https://bsma.edu.ge${rawImg.startsWith('/') ? '' : '/'}${rawImg}`)
        : '';
      const rawUrl = String(item?.url || '').trim();
      const url = rawUrl && isSafeHttpUrl(rawUrl)
        ? rawUrl
        : `https://bsma.edu.ge/news/${encodeURIComponent(id ?? '')}`;
      const excerpt = stripHtmlToExcerpt(item?.short_content || item?.content || '', title);
      return {
        id,
        date: String(item?.create_date || '').trim(),
        title,
        excerpt,
        imageUrl,
        url,
        isMain: Number(item?.main) === 1,
      };
    }).filter((x) => x.title);

    const payload = {
      lang: safeLang,
      totalCount: Number(json?.totalCount || items.length),
      items,
      fetchedAt: Date.now(),
    };
    academyNewsCache.set(cacheKey, { at: Date.now(), payload });
    return payload;
  } finally {
    clearTimeout(timer);
  }
});

// BSMA E-Library direct session (strictly via https://library.bsma.edu.ge/?action=el_baza&lang=ge)
const ELIB_BASE = 'https://library.bsma.edu.ge';
const ELIB_LOGIN_PAGE = `${ELIB_BASE}/?action=el_baza&lang=ge`;
const ELIB_LOGIN_POST = `${ELIB_BASE}/?action=elbooks`;
const ELIB_SEARCH_POST = `${ELIB_BASE}/?action=elbooks_search`;
const ELIB_VAULT_FILE = path.join(app.getPath('userData'), 'library-auth.json');

let elibSession = {
  connected: false,
  cookie: '',
  pn: '',
  ownerUser: '',
  categories: [],
  allBooksCache: null,
  allBooksAt: 0,
};
const ELIB_INDEX_TTL_MS = 15 * 60 * 1000;

function resetElibRuntimeSession() {
  elibSession = {
    connected: false,
    cookie: '',
    pn: '',
    ownerUser: '',
    categories: [],
    allBooksCache: null,
    allBooksAt: 0,
  };
}

function getElibOwnerKey(explicitUser) {
  return String(explicitUser || currentUsername || 'default').trim().toLowerCase() || 'default';
}

function readAllElibVault() {
  try {
    if (!fs.existsSync(ELIB_VAULT_FILE)) return { accounts: {} };
    const raw = JSON.parse(fs.readFileSync(ELIB_VAULT_FILE, 'utf8'));
    if (raw && raw.accounts && typeof raw.accounts === 'object') {
      return raw;
    }
    // Migrate legacy single-user library-auth.json safely under current user
    if (raw && raw.pn && raw.encryptedPs) {
      const migrated = { accounts: { [getElibOwnerKey()]: raw } };
      fs.writeFileSync(ELIB_VAULT_FILE, JSON.stringify(migrated, null, 2), 'utf8');
      return migrated;
    }
  } catch {
    // ignore
  }
  return { accounts: {} };
}

function readElibVault(explicitUser) {
  try {
    const all = readAllElibVault();
    const entry = all.accounts?.[getElibOwnerKey(explicitUser)];
    const pn = entry?.pn ? String(entry.pn) : '';
    const ps = entry?.encryptedPs ? decryptSecret(entry.encryptedPs) : '';
    if (pn && ps) return { pn, ps };
    return null;
  } catch {
    return null;
  }
}

function writeElibVault(pn, ps, explicitUser) {
  try {
    const encryptedPs = encryptSecret(ps);
    if (!encryptedPs) return;
    const all = readAllElibVault();
    all.accounts[getElibOwnerKey(explicitUser)] = {
      pn: String(pn),
      encryptedPs,
      savedAt: new Date().toISOString(),
    };
    fs.writeFileSync(ELIB_VAULT_FILE, JSON.stringify(all, null, 2), 'utf8');
  } catch {
    // ignore vault write errors
  }
}

function clearElibVault(explicitUser) {
  try {
    if (!fs.existsSync(ELIB_VAULT_FILE)) return;
    const all = readAllElibVault();
    const key = getElibOwnerKey(explicitUser);
    if (all.accounts && all.accounts[key]) {
      delete all.accounts[key];
      fs.writeFileSync(ELIB_VAULT_FILE, JSON.stringify(all, null, 2), 'utf8');
    }
  } catch {
    // ignore
  }
}

function extractPhpSessionCookie(res, fallback = '') {
  try {
    const raw = typeof res.headers.getSetCookie === 'function'
      ? res.headers.getSetCookie()
      : [res.headers.get('set-cookie') || ''];
    for (const line of raw) {
      const m = String(line || '').match(/PHPSESSID=([^;\s]+)/i);
      if (m && m[1]) return `PHPSESSID=${m[1]}`;
    }
  } catch {
    // ignore
  }
  return fallback;
}

function decodeHtmlText(str) {
  return String(str || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#(\d+);/g, (_m, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&nbsp;/gi, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&rsquo;|&lsquo;/gi, "'")
    .replace(/&amp;/gi, '&')
    .replace(/&ndash;/gi, '–')
    .replace(/&mdash;/gi, '—')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseElibCategories(html) {
  const cats = [];
  const seen = new Set();
  const re = /href=["'](elbooks2\.php\?type=[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const href = m[1];
    const typeMatch = href.match(/type=([^&]+)/i);
    if (!typeMatch) continue;
    let typeName = typeMatch[1];
    try { typeName = decodeURIComponent(typeName); } catch { /* keep raw */ }
    typeName = decodeHtmlText(typeName);
    if (!typeName || seen.has(typeName)) continue;
    seen.add(typeName);
    cats.push({ type: typeName, label: typeName });
  }
  return cats;
}

function isIgnoredElibHref(rawHref) {
  if (!rawHref) return true;
  if (rawHref.startsWith('#') || rawHref.startsWith('javascript:') || rawHref.startsWith('mailto:')) return true;
  if (/bsma\.library\.ac\.ge/i.test(rawHref)) return true;
  if (/\?action=(misia|strategia|standart|tanamshromlebi|cignisgatana|katalogebi|abonimenti|new|el_baza|contact|Zebna_index|question|elbooks)/i.test(rawHref)) {
    return true;
  }
  if (/elbooks2\.php/i.test(rawHref)) return true;
  if (/\.(css|js|ico|png|jpg|jpeg|gif|svg|webp)(\?|$)/i.test(rawHref)) return true;
  return false;
}

function resolveElibUrl(rawHref) {
  const clean = String(rawHref || '').trim().replace(/\\/g, '/');
  if (/^https?:\/\//i.test(clean)) return clean;
  try {
    return new URL(clean, `${ELIB_BASE}/`).toString();
  } catch {
    return `${ELIB_BASE}/${clean.replace(/^\/+/, '')}`;
  }
}

const GENERIC_ELIB_LINK_RE = /^(გახსნა|ჩამოტვირთვა|გადმოწერა|წაკითხვა|pdf|doc|docx|djvu|epub|zip|open|download|view|file|book|here)$/i;

const GENERIC_ELIB_IMG_RE = /(?:images\/|img\/g\d+|download|pdf|doc|icon|btn|button|arrow|spacer|blank|pixel|c1\.png|c2\.png|c3\.png|webease|bsma\.jpg|dzieba|nplg|libge|help\.jpg|webmail|imo\.jpg)/i;

function extractCoverImgFromHtml(html) {
  const m = html.match(/<img\b[^>]+src=["']([^"']+)["']/i);
  if (!m || !m[1]) return '';
  const src = String(m[1]).trim();
  if (!src || src.startsWith('data:') || GENERIC_ELIB_IMG_RE.test(src)) return '';
  const resolved = resolveElibUrl(src);
  return isSafeHttpUrl(resolved) ? resolved : '';
}

function extractTitleFromUrl(url) {
  try {
    const u = new URL(url);
    for (const param of ['file', 'filename', 'name', 'book', 'title', 'doc']) {
      const v = u.searchParams.get(param);
      if (v) {
        const clean = decodeURIComponent(v).split(/[\\/]/).pop().replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_-]+/g, ' ').trim();
        if (clean && !GENERIC_ELIB_LINK_RE.test(clean)) return clean;
      }
    }
    const lastSeg = decodeURIComponent(u.pathname.split('/').pop() || '');
    const stripped = lastSeg.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_-]+/g, ' ').trim();
    if (stripped && !GENERIC_ELIB_LINK_RE.test(stripped)) return stripped;
  } catch {
    // ignore
  }
  return '';
}

function parseElibBooksHtml(html, fallbackCategory = '') {
  const items = [];
  const seen = new Set();

  // Pass 1: Match ONLY innermost (leaf) <tr> rows so outer layout tables never slice book rows in half.
  const leafTrRe = /<tr\b[^>]*>(?:(?!<tr\b)[\s\S])*?<\/tr>/gi;
  let trMatch;
  let prevMeaningfulCells = [];
  while ((trMatch = leafTrRe.exec(html)) !== null) {
    const rowHtml = trMatch[0];
    const cells = [];
    const tdRe = /<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi;
    let tdMatch;
    while ((tdMatch = tdRe.exec(rowHtml)) !== null) {
      const txt = decodeHtmlText(tdMatch[1]);
      if (txt) cells.push(txt);
    }

    const linkMatches = [...rowHtml.matchAll(/<a\b[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)];
    const chosen = linkMatches.find((m) => !isIgnoredElibHref(String(m[1] || '').trim()));

    const meaningful = cells.filter((c) => !/^\d+\.?$/.test(c) && !GENERIC_ELIB_LINK_RE.test(c));
    if (!chosen) {
      if (meaningful.length) prevMeaningfulCells = meaningful;
      continue;
    }

    const rawHref = String(chosen[1] || '').trim();
    const url = resolveElibUrl(rawHref);
    if (!isSafeHttpUrl(url) || seen.has(url)) continue;

    const linkText = decodeHtmlText(chosen[2]);
    const attrTitleMatch = chosen[0].match(/(?:title|alt)=["']([^"']+)["']/i);
    const attrTitle = attrTitleMatch ? decodeHtmlText(attrTitleMatch[1]) : '';
    const linkIsGeneric = !linkText || GENERIC_ELIB_LINK_RE.test(linkText);

    const rowNonLink = meaningful.filter((c) => c !== linkText);
    let title = '';
    let author = '';

    if (!linkIsGeneric) {
      title = linkText;
      author = rowNonLink[0] || '';
    } else if (rowNonLink.length > 0) {
      // Pick the longest meaningful cell as title if 2+ cells exist (handles Author | Title or Title | Author)
      if (rowNonLink.length >= 2) {
        title = rowNonLink[0];
        author = rowNonLink[1];
      } else {
        title = rowNonLink[0];
      }
    } else if (attrTitle && !GENERIC_ELIB_LINK_RE.test(attrTitle)) {
      title = attrTitle;
    } else if (prevMeaningfulCells.length > 0) {
      title = prevMeaningfulCells[0];
      author = prevMeaningfulCells[1] || '';
    } else {
      title = extractTitleFromUrl(url) || `${fallbackCategory || 'BSMA Book'} #${items.length + 1}`;
    }

    const coverUrl = extractCoverImgFromHtml(rowHtml);
    prevMeaningfulCells = [];
    if (!title) continue;
    seen.add(url);
    items.push({
      id: `elib:${Buffer.from(url).toString('base64').slice(0, 24)}`,
      title,
      author,
      category: fallbackCategory,
      coverUrl,
      url,
    });
  }

  // Pass 2: Fallback for non-table book/document links (capture nearby preceding text when link text is "download")
  const docLinkRe = /<a\b[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let docMatch;
  while ((docMatch = docLinkRe.exec(html)) !== null) {
    const rawHref = String(docMatch[1] || '').trim();
    if (isIgnoredElibHref(rawHref)) continue;
    const looksLikeBook = /\.(pdf|docx?|djvu|epub|rtf|txt|zip|rar)(\?|$)/i.test(rawHref) ||
      /(download|elbooks|books|files|uploads|library|pdf|book_id|file=)/i.test(rawHref);
    if (!looksLikeBook) continue;
    const url = resolveElibUrl(rawHref);
    if (!isSafeHttpUrl(url) || seen.has(url)) continue;

    let title = decodeHtmlText(docMatch[2]);
    if (!title || GENERIC_ELIB_LINK_RE.test(title)) {
      const beforeStart = Math.max(0, docMatch.index - 420);
      const beforeSnippet = decodeHtmlText(html.slice(beforeStart, docMatch.index));
      const candidate = beforeSnippet.split(/[|•\n]/).map((s) => s.trim()).filter((s) => s.length > 3 && !GENERIC_ELIB_LINK_RE.test(s)).pop() || '';
      title = extractTitleFromUrl(url) || candidate || `${fallbackCategory || 'BSMA Book'} #${items.length + 1}`;
    }
    seen.add(url);
    items.push({
      id: `elib:${Buffer.from(url).toString('base64').slice(0, 24)}`,
      title,
      author: '',
      category: fallbackCategory,
      url,
    });
  }

  return items;
}

async function performElibLogin(pn, ps) {
  const cleanPn = String(pn || '').trim();
  const cleanPs = String(ps || '').trim();
  if (!cleanPn || !cleanPs) {
    throw new Error('Please enter both your Personal ID and Library password.');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    // 1. Load official login page https://library.bsma.edu.ge/?action=el_baza&lang=ge to obtain PHPSESSID
    const initRes = await fetch(ELIB_LOGIN_PAGE, {
      method: 'GET',
      signal: controller.signal,
    });
    const cookie = extractPhpSessionCookie(initRes);

    // 2. Submit form1 (pn, ps, Submit) to ?action=elbooks
    const formBody = new URLSearchParams({
      pn: cleanPn,
      ps: cleanPs,
      Submit: 'შესვლა',
    });
    const loginRes = await fetch(ELIB_LOGIN_POST, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        ...(cookie ? { Cookie: cookie } : {}),
        Referer: ELIB_LOGIN_PAGE,
      },
      body: formBody.toString(),
      redirect: 'follow',
      signal: controller.signal,
    });

    if (!loginRes.ok) {
      throw new Error(`BSMA Library HTTP ${loginRes.status}`);
    }

    const finalCookie = extractPhpSessionCookie(loginRes, cookie);
    const html = await loginRes.text();

    const stillOnLoginForm = /name=["']pn["']/i.test(html) && /name=["']ps["']/i.test(html);
    const hasErrorText = /(არასწორ|შეცდომ|ვერ მოიძებნა|invalid|incorrect|wrong password|access denied)/i.test(html);
    const hasCatalog = /action=["']\?action=elbooks_search["']/i.test(html) || /elbooks2\.php\?type=/i.test(html);

    if (stillOnLoginForm || hasErrorText || !hasCatalog) {
      throw new Error('Invalid BSMA Library Personal ID or password. Visit the BSMA Library in person to get your individual code.');
    }

    const categories = parseElibCategories(html);
    elibSession = {
      connected: true,
      cookie: finalCookie,
      pn: cleanPn,
      ownerUser: getElibOwnerKey(),
      categories,
      allBooksCache: null,
      allBooksAt: 0,
    };
    return { connected: true, pn: cleanPn, categories };
  } finally {
    clearTimeout(timer);
  }
}

ipcMain.handle('library:getSessionStatus', async () => {
  requireLicensed();
  const owner = getElibOwnerKey();
  if (elibSession.connected && elibSession.ownerUser === owner) {
    return { connected: true, pn: elibSession.pn, categories: elibSession.categories };
  }
  if (elibSession.connected && elibSession.ownerUser !== owner) {
    resetElibRuntimeSession();
  }
  const saved = readElibVault();
  if (saved) {
    try {
      return await performElibLogin(saved.pn, saved.ps);
    } catch {
      clearElibVault();
    }
  }
  return { connected: false, pn: '', categories: [] };
});

ipcMain.handle('library:login', async (_event, { pn, ps, remember = true } = {}) => {
  requireLicensed();
  const res = await performElibLogin(pn, ps);
  if (remember) writeElibVault(pn, ps);
  else clearElibVault();
  return res;
});

async function fetchElibCategoryBooks(category) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(`${ELIB_BASE}/elbooks2.php?type=${encodeURIComponent(category)}`, {
      method: 'GET',
      headers: {
        ...(elibSession.cookie ? { Cookie: elibSession.cookie } : {}),
        Referer: ELIB_LOGIN_POST,
      },
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`BSMA Library HTTP ${res.status}`);
    const html = await res.text();
    if (/name=["']pn["']/i.test(html) && /name=["']ps["']/i.test(html)) {
      elibSession = { connected: false, cookie: '', pn: '', categories: [], allBooksCache: null, allBooksAt: 0 };
      throw new Error('BSMA Library session expired. Please sign in again.');
    }
    return parseElibBooksHtml(html, category);
  } finally {
    clearTimeout(timer);
  }
}

ipcMain.handle('library:getAllElibBooks', async (_event, { forceRefresh = false } = {}) => {
  requireLicensed();
  if (!elibSession.connected) {
    throw new Error('Please sign in to BSMA Library first.');
  }
  if (!forceRefresh && elibSession.allBooksCache && Date.now() - elibSession.allBooksAt < ELIB_INDEX_TTL_MS) {
    return elibSession.allBooksCache;
  }

  const cats = Array.isArray(elibSession.categories) ? elibSession.categories : [];
  const byUrl = new Map();
  const categoryCounts = {};
  const BATCH_SIZE = 4;

  for (let i = 0; i < cats.length; i += BATCH_SIZE) {
    const batch = cats.slice(i, i + BATCH_SIZE);
    const settled = await Promise.allSettled(batch.map((c) => fetchElibCategoryBooks(c.type)));
    for (let j = 0; j < batch.length; j++) {
      const catType = batch[j].type;
      const result = settled[j];
      if (result.status === 'rejected') {
        if (/expired|sign in/i.test(String(result.reason?.message || ''))) {
          throw result.reason;
        }
        categoryCounts[catType] = 0;
        continue;
      }
      const list = result.value || [];
      categoryCounts[catType] = list.length;
      for (const bk of list) {
        const existing = byUrl.get(bk.url);
        if (!existing) {
          byUrl.set(bk.url, { ...bk, categories: [catType] });
        } else {
          if (!existing.categories.includes(catType)) existing.categories.push(catType);
          if (!existing.author && bk.author) existing.author = bk.author;
        }
      }
    }
  }

  const items = [...byUrl.values()].map((bk) => ({
    ...bk,
    category: bk.categories.join(' • '),
  }));

  const payload = {
    items,
    total: items.length,
    categoryCounts,
    indexedAt: Date.now(),
  };
  elibSession.allBooksCache = payload;
  elibSession.allBooksAt = Date.now();
  return payload;
});

ipcMain.handle('library:openElibBook', async (_event, { url, title = 'BSMA Book' } = {}) => {
  requireLicensed();
  if (!elibSession.connected) {
    throw new Error('Please sign in to BSMA Library first.');
  }
  const cleanUrl = String(url || '').trim();
  if (!isSafeHttpUrl(cleanUrl)) {
    throw new Error('Invalid book URL.');
  }

  const cacheDir = path.join(app.getPath('userData'), 'library-cache');
  fs.mkdirSync(cacheDir, { recursive: true });

  const fetchWithSession = async (targetUrl) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30000);
    try {
      return await fetch(targetUrl, {
        method: 'GET',
        headers: {
          ...(elibSession.cookie ? { Cookie: elibSession.cookie } : {}),
          Referer: ELIB_LOGIN_POST,
        },
        redirect: 'follow',
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  };

  let res = await fetchWithSession(cleanUrl);
  if (!res.ok) throw new Error(`BSMA Library download HTTP ${res.status}`);

  let contentType = String(res.headers.get('content-type') || '').toLowerCase();
  if (contentType.includes('text/html')) {
    const html = await res.text();
    if (/name=["']pn["']/i.test(html) && /name=["']ps["']/i.test(html)) {
      elibSession = { connected: false, cookie: '', pn: '', categories: [], allBooksCache: null, allBooksAt: 0 };
      throw new Error('BSMA Library session expired. Please sign in again.');
    }
    // Some download.php pages redirect via meta refresh, JS location, or iframe/embed to the real PDF.
    const nested =
      html.match(/content=["']\d+;\s*url=([^"']+)["']/i)?.[1] ||
      html.match(/(?:window\.location|location\.href)\s*=\s*["']([^"']+)["']/i)?.[1] ||
      html.match(/<(?:iframe|embed|object|a)[^>]+(?:src|href|data)=["']([^"']+\.(?:pdf|docx?|djvu|epub|zip|rar)[^"']*)["']/i)?.[1];
    if (nested) {
      const nestedUrl = resolveElibUrl(nested);
      res = await fetchWithSession(nestedUrl);
      if (!res.ok) throw new Error(`BSMA Library file HTTP ${res.status}`);
      contentType = String(res.headers.get('content-type') || '').toLowerCase();
    } else {
      await shell.openExternal(cleanUrl);
      return { opened: true, external: true };
    }
  }

  const buf = Buffer.from(await res.arrayBuffer());
  if (!buf.length) throw new Error('Received empty book file from BSMA Library.');

  const disp = String(res.headers.get('content-disposition') || '');
  const dispMatch = disp.match(/filename\*?=(?:UTF-8''|"?)([^";\r\n"]+)/i);
  let fileName = '';
  if (dispMatch?.[1]) {
    try { fileName = decodeURIComponent(dispMatch[1].trim()); } catch { fileName = dispMatch[1].trim(); }
  }
  if (!fileName) {
    const ext =
      contentType.includes('pdf') ? '.pdf' :
      contentType.includes('wordprocessingml') ? '.docx' :
      contentType.includes('msword') ? '.doc' :
      contentType.includes('epub') ? '.epub' :
      contentType.includes('djvu') ? '.djvu' :
      contentType.includes('zip') ? '.zip' :
      (res.url.match(/\.(pdf|docx?|djvu|epub|zip|rar)(?:\?|$)/i)?.[0]?.replace(/\?$/, '') || '.pdf');
    const safeTitle = String(title || 'bsma-book')
      .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
      .trim()
      .slice(0, 80) || 'bsma-book';
    const hash = Buffer.from(cleanUrl).toString('hex').slice(-8);
    fileName = `${safeTitle}_${hash}${ext}`;
  } else {
    fileName = fileName.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim();
  }

  const outPath = path.join(cacheDir, fileName);
  fs.writeFileSync(outPath, buf);
  const openErr = await shell.openPath(outPath);
  if (openErr) throw new Error(openErr);
  return { opened: true, filePath: outPath };
});

ipcMain.handle('library:logout', async () => {
  requireLicensed();
  resetElibRuntimeSession();
  clearElibVault();
  return { connected: false, pn: '', categories: [] };
});
