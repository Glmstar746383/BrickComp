// electron/main.cjs
'use strict';

const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { spawn } = require('node:child_process');
const { app, BrowserWindow, globalShortcut, ipcMain, screen } = require('electron');

const GITHUB_REPO = 'Glmstar746383/BrickComp';
const APP_VERSION = (() => {
  try {
    return require('../package.json').version || '1.0.0';
  } catch {
    return '1.0.0';
  }
})();

function parseSemver(v) {
  return String(v || '')
    .replace(/^[vV]/, '')
    .split(/[^0-9]+/)
    .filter(Boolean)
    .slice(0, 3)
    .map((n) => Number(n) || 0);
}

function isNewerVersion(latest, current) {
  const a = parseSemver(latest);
  const b = parseSemver(current);
  for (let i = 0; i < 3; i++) {
    if ((a[i] || 0) > (b[i] || 0)) return true;
    if ((a[i] || 0) < (b[i] || 0)) return false;
  }
  return false;
}
const { getCacheDir, ensureCacheDir } = require('./services/dataDir.cjs');
const { aggregator, enrichCompDetails } = require('./services/metaAggregator.cjs');
const { getComplianceAudit, sanitizeForInGameOverlay } = require('./services/riotCompliance.cjs');
const { fetchMetaTftCompDetails, lookupProfileByRiotId } = require('./services/sources/metaTft.cjs');
const { scanAugmentsOnScreen, shutdownScanner } = require('./services/augmentScanner.cjs');
const {
  getLiveGameStatus,
  readJournal,
  addJournalEntry,
  deleteJournalEntry,
} = require('./services/riotClient.cjs');
const {
  startLocalApiServer,
  stopLocalApiServer,
  setPinnedComp,
  getPinnedComp,
} = require('./services/localApiServer.cjs');

const IS_SMOKE_TEST = process.argv.includes('--smoke-test');
const DIST_INDEX = path.resolve(__dirname, '..', 'dist', 'index.html');
const DEV_URL = process.env.VITE_DEV_SERVER_URL || 'http://127.0.0.1:5179';
const OVERLAY_PREFS_FILE = path.join(getCacheDir(), 'overlay-prefs.json');

let mainWindow = null;
let overlayWindow = null;
let augmentOverlayWindow = null;
let overlayClickThrough = false;
let overlayPrefs = loadOverlayPrefs();
let activeServerPort = 47821;
let moveSaveTimer = null;
let autoAugmentScan = true;
let autoAugmentTimer = null;
let augmentHideTimer = null;
let autoShownAugments = false;
let lastAugmentSlots = [];
const rendererErrors = [];
const overlayErrors = [];

function loadOverlayPrefs() {
  try {
    if (fs.existsSync(OVERLAY_PREFS_FILE)) {
      const p = JSON.parse(fs.readFileSync(OVERLAY_PREFS_FILE, 'utf8'));
      return {
        x: Number.isFinite(Number(p.x)) ? Number(p.x) : 24,
        y: Number.isFinite(Number(p.y)) ? Number(p.y) : 72,
        opacity: Number.isFinite(Number(p.opacity)) ? Math.max(0.3, Math.min(1, Number(p.opacity))) : 0.94,
        width: Number.isFinite(Number(p.width)) ? Math.max(260, Math.min(1400, Number(p.width))) : 450,
        height: Number.isFinite(Number(p.height)) ? Math.max(220, Math.min(1200, Number(p.height))) : 415,
      };
    }
  } catch {
    // Fallback to defaults
  }
  return { x: 24, y: 72, opacity: 0.94, width: 450, height: 415 };
}

function saveOverlayPrefs() {
  try {
    ensureCacheDir();
    fs.writeFileSync(OVERLAY_PREFS_FILE, JSON.stringify(overlayPrefs, null, 2), 'utf8');
  } catch {
    // Non-fatal
  }
}

if (!IS_SMOKE_TEST) {
  const gotLock = app.requestSingleInstanceLock();
  if (!gotLock) {
    app.quit();
  } else {
    app.on('second-instance', () => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.show();
        mainWindow.focus();
      }
    });
  }
}

function getRendererTarget(query = '') {
  if (!app.isPackaged && !fs.existsSync(DIST_INDEX)) {
    return { type: 'url', value: `${DEV_URL}${query ? `?${query}` : ''}` };
  }
  if (process.env.VITE_DEV_SERVER_URL) {
    return { type: 'url', value: `${DEV_URL}${query ? `?${query}` : ''}` };
  }
  return { type: 'file', value: DIST_INDEX, query };
}

function loadTarget(win, query = '') {
  const target = getRendererTarget(query);
  if (target.type === 'url') {
    return win.loadURL(target.value);
  }
  const search = target.query ? `?${target.query}` : '';
  return win.loadFile(target.value, search ? { search } : undefined);
}

function broadcastOverlayState() {
  const state = {
    visible: Boolean(overlayWindow && !overlayWindow.isDestroyed() && overlayWindow.isVisible()),
    clickThrough: overlayClickThrough,
    opacity: overlayPrefs.opacity,
  };
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('overlay:stateChanged', state);
  }
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.webContents.send('overlay:stateChanged', state);
  }
  return state;
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 880,
    minWidth: 1080,
    minHeight: 680,
    show: true,
    paintWhenInitiallyHidden: true,
    backgroundColor: '#0B0E14',
    title: 'BrickComp',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow.setMenuBarVisibility(false);

  mainWindow.webContents.on('did-fail-load', (_, code, desc, url) => {
    rendererErrors.push(`did-fail-load ${code}: ${desc} (${url})`);
  });
  mainWindow.webContents.on('console-message', (_, level, message) => {
    if (level >= 3) {
      rendererErrors.push(message);
    }
  });
  mainWindow.webContents.on('render-process-gone', (_, details) => {
    rendererErrors.push(`render-process-gone: ${details.reason}`);
  });

  loadTarget(mainWindow).catch((err) => {
    rendererErrors.push(`loadTarget: ${err.message}`);
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
    if (overlayWindow && !overlayWindow.isDestroyed()) {
      overlayWindow.destroy();
      overlayWindow = null;
    }
    if (augmentOverlayWindow && !augmentOverlayWindow.isDestroyed()) {
      augmentOverlayWindow.destroy();
      augmentOverlayWindow = null;
    }
    app.quit();
  });
}

function createAugmentOverlayWindow() {
  if (augmentOverlayWindow && !augmentOverlayWindow.isDestroyed()) return augmentOverlayWindow;
  const disp = screen.getPrimaryDisplay().bounds;
  const w = Math.min(disp.width, Math.round(disp.height * 1.12));
  const h = 104;
  const x = Math.round(disp.x + (disp.width - w) / 2);
  const y = Math.round(disp.y + disp.height * 0.65);

  augmentOverlayWindow = new BrowserWindow({
    width: w,
    height: h,
    x,
    y,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    focusable: false,
    hasShadow: false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  augmentOverlayWindow.setAlwaysOnTop(true, 'screen-saver');
  augmentOverlayWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  augmentOverlayWindow.setIgnoreMouseEvents(true, { forward: true });

  augmentOverlayWindow.webContents.on('did-finish-load', () => {
    if (augmentOverlayWindow && !augmentOverlayWindow.isDestroyed()) {
      augmentOverlayWindow.webContents.send('augment:results', lastAugmentSlots);
    }
  });

  loadTarget(augmentOverlayWindow, 'mode=augment-overlay').catch(() => {});

  augmentOverlayWindow.on('closed', () => {
    augmentOverlayWindow = null;
  });

  return augmentOverlayWindow;
}

async function triggerAugmentScan(showEvenIfEmpty = true, isAuto = false) {
  let restoreOverlay = false;
  try {
    if (!isAuto) {
      if (augmentOverlayWindow && !augmentOverlayWindow.isDestroyed() && augmentOverlayWindow.isVisible()) {
        augmentOverlayWindow.hide();
      }
      if (overlayWindow && !overlayWindow.isDestroyed() && overlayWindow.isVisible()) {
        overlayWindow.hide();
        restoreOverlay = true;
      }
      if (restoreOverlay) {
        await new Promise((r) => setTimeout(r, 110));
      }
    }

    const snap = await aggregator.getSnapshot();
    const slots = await scanAugmentsOnScreen(snap?.augments || []);

    if (restoreOverlay && overlayWindow && !overlayWindow.isDestroyed()) {
      overlayWindow.showInactive();
      restoreOverlay = false;
    }

    if (!slots) return lastAugmentSlots;

    lastAugmentSlots = slots;
    const matchCount = slots.filter((s) => Boolean(s.rank)).length;
    if (isAuto) {
      if (matchCount >= 2) {
        const win = createAugmentOverlayWindow();
        if (win && !win.isDestroyed()) {
          win.webContents.send('augment:results', slots);
          if (!IS_SMOKE_TEST) win.showInactive();
          autoShownAugments = true;
        }
      } else if (matchCount === 0 && autoShownAugments) {
        autoShownAugments = false;
        if (augmentOverlayWindow && !augmentOverlayWindow.isDestroyed()) {
          augmentOverlayWindow.hide();
        }
      }
      return slots;
    }

    if (matchCount === 0 && !showEvenIfEmpty) return slots;

    const win = createAugmentOverlayWindow();
    if (win && !win.isDestroyed()) {
      win.webContents.send('augment:results', slots);
      if (!IS_SMOKE_TEST) win.showInactive();
      autoShownAugments = false;
      if (augmentHideTimer) clearTimeout(augmentHideTimer);
      augmentHideTimer = setTimeout(() => {
        if (augmentOverlayWindow && !augmentOverlayWindow.isDestroyed()) {
          augmentOverlayWindow.hide();
        }
      }, 20000);
    }
    return slots;
  } catch (err) {
    if (restoreOverlay && overlayWindow && !overlayWindow.isDestroyed()) {
      overlayWindow.showInactive();
    }
    return [
      { slot: 0, detectedText: '', matchedName: null, rank: null, source: null, error: err.message },
      { slot: 1, detectedText: '', matchedName: null, rank: null, source: null },
      { slot: 2, detectedText: '', matchedName: null, rank: null, source: null },
    ];
  }
}

function startAutoAugmentLoop() {
  if (autoAugmentTimer) {
    clearInterval(autoAugmentTimer);
    autoAugmentTimer = null;
  }
  if (!autoAugmentScan || IS_SMOKE_TEST) return;
  autoAugmentTimer = setInterval(async () => {
    const live = await getLiveGameStatus().catch(() => ({ inGame: false }));
    if (live.inGame) {
      await triggerAugmentScan(false, true);
    } else if (autoShownAugments && augmentOverlayWindow && !augmentOverlayWindow.isDestroyed()) {
      autoShownAugments = false;
      augmentOverlayWindow.hide();
    }
  }, 2500);
}

function createOverlayWindow() {
  if (overlayWindow && !overlayWindow.isDestroyed()) return overlayWindow;

  overlayWindow = new BrowserWindow({
    width: overlayPrefs.width || 450,
    height: overlayPrefs.height || 415,
    minWidth: 260,
    minHeight: 44,
    x: overlayPrefs.x,
    y: overlayPrefs.y,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: true,
    hasShadow: false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  overlayWindow.setAlwaysOnTop(true, 'screen-saver');
  overlayWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  overlayWindow.setIgnoreMouseEvents(overlayClickThrough, { forward: true });

  overlayWindow.webContents.on('did-fail-load', (_, code, desc, url) => {
    overlayErrors.push(`did-fail-load ${code}: ${desc} (${url})`);
  });
  overlayWindow.webContents.on('console-message', (_, level, message) => {
    if (level >= 3) {
      overlayErrors.push(message);
    }
  });
  overlayWindow.webContents.on('render-process-gone', (_, details) => {
    overlayErrors.push(`render-process-gone: ${details.reason}`);
  });

  overlayWindow.webContents.on('did-finish-load', () => {
    if (!overlayWindow || overlayWindow.isDestroyed()) return;
    const safePinned = sanitizeForInGameOverlay({ pinnedComp: getPinnedComp() }).pinnedComp;
    overlayWindow.webContents.send('overlay:pinnedUpdated', safePinned);
    if (aggregator.snapshot) {
      overlayWindow.webContents.send('meta:updated', sanitizeForInGameOverlay(aggregator.snapshot));
    }
    broadcastOverlayState();
  });

  overlayWindow.on('moved', () => {
    if (!overlayWindow || overlayWindow.isDestroyed()) return;
    const [x, y] = overlayWindow.getPosition();
    overlayPrefs.x = x;
    overlayPrefs.y = y;
    if (moveSaveTimer) clearTimeout(moveSaveTimer);
    moveSaveTimer = setTimeout(saveOverlayPrefs, 300);
  });

  overlayWindow.on('resized', () => {
    if (!overlayWindow || overlayWindow.isDestroyed()) return;
    const [w, h] = overlayWindow.getSize();
    if (h >= 180) {
      overlayPrefs.width = w;
      overlayPrefs.height = h;
      if (moveSaveTimer) clearTimeout(moveSaveTimer);
      moveSaveTimer = setTimeout(saveOverlayPrefs, 300);
    }
  });

  loadTarget(overlayWindow, 'mode=overlay').catch((err) => {
    overlayErrors.push(`loadTarget: ${err.message}`);
  });

  overlayWindow.on('closed', () => {
    overlayWindow = null;
    broadcastOverlayState();
  });

  return overlayWindow;
}

function toggleOverlayWindow() {
  const win = createOverlayWindow();
  if (win.isVisible()) {
    win.hide();
  } else {
    win.showInactive();
  }
  return broadcastOverlayState();
}

function setClickThrough(locked) {
  overlayClickThrough = Boolean(locked);
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.setIgnoreMouseEvents(overlayClickThrough, { forward: true });
  }
  return broadcastOverlayState();
}

function registerHotkeys() {
  globalShortcut.register('Alt+D', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (mainWindow.isVisible()) {
      mainWindow.hide();
    } else {
      mainWindow.show();
      mainWindow.focus();
    }
  });

  globalShortcut.register('Alt+P', () => {
    toggleOverlayWindow();
  });

  globalShortcut.register('Alt+L', () => {
    setClickThrough(!overlayClickThrough);
  });

  globalShortcut.register('Alt+A', () => {
    if (augmentOverlayWindow && !augmentOverlayWindow.isDestroyed() && augmentOverlayWindow.isVisible()) {
      augmentOverlayWindow.hide();
      return;
    }
    triggerAugmentScan(true).catch(() => {});
  });
}

function registerIpc() {
  ipcMain.handle('meta:get', () => aggregator.getSnapshot());
  ipcMain.handle('overlay:getMeta', async () => {
    const snap = await aggregator.getSnapshot();
    return sanitizeForInGameOverlay(snap);
  });
  ipcMain.handle('meta:sync', () => aggregator.syncNow());
  ipcMain.handle('meta:compDetails', async (_, { cluster, clusterGroup }) => {
    const details = await fetchMetaTftCompDetails(cluster, clusterGroup);
    const snap = await aggregator.getSnapshot().catch(() => null);
    return enrichCompDetails(details, snap);
  });
  ipcMain.handle('meta:setInterval', (_, mins) => {
    aggregator.startAutoSync(mins);
    return { autoSyncMinutes: aggregator.autoSyncMinutes };
  });

  ipcMain.handle('compliance:get', () => getComplianceAudit());
  ipcMain.handle('live:status', () => getLiveGameStatus());
  ipcMain.handle('profile:lookup', (_, { region, name, tag }) =>
    lookupProfileByRiotId(region, name, tag)
  );

  ipcMain.handle('journal:get', () => readJournal());
  ipcMain.handle('journal:add', (_, entry) => addJournalEntry(entry));
  ipcMain.handle('journal:delete', (_, id) => deleteJournalEntry(id));

  ipcMain.handle('overlay:getPinned', () => sanitizeForInGameOverlay({ pinnedComp: getPinnedComp() }).pinnedComp);
  ipcMain.handle('overlay:pin', (_, comp) => {
    const saved = setPinnedComp(comp);
    const safe = sanitizeForInGameOverlay({ pinnedComp: saved }).pinnedComp;
    const win = createOverlayWindow();
    if (safe && !IS_SMOKE_TEST) {
      win.showInactive();
    }
    if (win && !win.isDestroyed()) {
      win.webContents.send('overlay:pinnedUpdated', safe);
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('overlay:pinnedUpdated', safe);
    }
    broadcastOverlayState();
    return safe;
  });

  ipcMain.handle('overlay:toggle', () => toggleOverlayWindow());
  ipcMain.handle('overlay:resize', (_, { width, height }) => {
    if (!overlayWindow || overlayWindow.isDestroyed()) return;
    const w = Math.max(260, Math.min(1400, Math.round(Number(width) || 450)));
    const h = Math.max(44, Math.min(1200, Math.round(Number(height) || 415)));
    overlayWindow.setSize(w, h);
  });
  ipcMain.handle('overlay:showMain', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });
  ipcMain.handle('overlay:setClickThrough', (_, locked) => setClickThrough(locked));
  ipcMain.handle('overlay:setOpacity', (_, opacity) => {
    overlayPrefs.opacity = Math.max(0.3, Math.min(1, Number(opacity) || 0.94));
    saveOverlayPrefs();
    return broadcastOverlayState();
  });
  ipcMain.handle('overlay:state', () => ({
    visible: Boolean(overlayWindow && !overlayWindow.isDestroyed() && overlayWindow.isVisible()),
    clickThrough: overlayClickThrough,
    opacity: overlayPrefs.opacity,
  }));

  ipcMain.handle('augment:scanNow', () => triggerAugmentScan(true));
  ipcMain.handle('augment:hide', () => {
    if (augmentOverlayWindow && !augmentOverlayWindow.isDestroyed()) {
      augmentOverlayWindow.hide();
    }
  });
  ipcMain.handle('augment:getResults', () => lastAugmentSlots);
  ipcMain.handle('augment:getAutoScan', () => ({ enabled: autoAugmentScan }));
  ipcMain.handle('augment:setAutoScan', (_, enabled) => {
    autoAugmentScan = Boolean(enabled);
    startAutoAugmentLoop();
    return { enabled: autoAugmentScan };
  });

  ipcMain.handle('updater:check', async () => {
    const fallbackUrl = `https://github.com/${GITHUB_REPO}/releases`;
    try {
      const res = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/releases/latest`, {
        headers: {
          'User-Agent': `BrickComp/${APP_VERSION}`,
          Accept: 'application/vnd.github+json',
        },
        signal: AbortSignal.timeout(12000),
      });
      if (res.status === 404) {
        return {
          currentVersion: APP_VERSION,
          latestVersion: APP_VERSION,
          hasUpdate: false,
          releaseUrl: fallbackUrl,
        };
      }
      if (!res.ok) {
        return {
          currentVersion: APP_VERSION,
          latestVersion: APP_VERSION,
          hasUpdate: false,
          releaseUrl: fallbackUrl,
          error: `GitHub API HTTP ${res.status}`,
        };
      }
      const data = await res.json();
      const latestVersion = String(data.tag_name || APP_VERSION).replace(/^[vV]/, '').trim();
      const assets = Array.isArray(data.assets) ? data.assets : [];
      const exeAsset =
        assets.find((a) => /\.exe$/i.test(a.name || '') && /setup/i.test(a.name || '')) ||
        assets.find((a) => /\.exe$/i.test(a.name || ''));
      return {
        currentVersion: APP_VERSION,
        latestVersion,
        hasUpdate: isNewerVersion(latestVersion, APP_VERSION),
        releaseUrl: data.html_url || fallbackUrl,
        releaseNotes: String(data.body || '').trim() || undefined,
        installerUrl: exeAsset?.browser_download_url || undefined,
        assetName: exeAsset?.name || undefined,
      };
    } catch (err) {
      return {
        currentVersion: APP_VERSION,
        latestVersion: APP_VERSION,
        hasUpdate: false,
        releaseUrl: fallbackUrl,
        error: err.message,
      };
    }
  });

  ipcMain.handle('updater:install', async (_, downloadUrl) => {
    const allowed =
      typeof downloadUrl === 'string' &&
      (downloadUrl.startsWith(`https://github.com/${GITHUB_REPO}/`) ||
        downloadUrl.startsWith('https://objects.githubusercontent.com/') ||
        downloadUrl.startsWith('https://release-assets.githubusercontent.com/'));
    if (!allowed) {
      throw new Error('Untrusted download URL');
    }
    const res = await fetch(downloadUrl, {
      headers: { 'User-Agent': `BrickComp/${APP_VERSION}` },
      signal: AbortSignal.timeout(180000),
    });
    if (!res.ok) throw new Error(`Download failed: HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    const installerPath = path.join(os.tmpdir(), 'BrickComp-Update-Setup.exe');
    fs.writeFileSync(installerPath, buf);
    const child = spawn(installerPath, ['/S'], { detached: true, stdio: 'ignore' });
    child.unref();
    setTimeout(() => app.quit(), 300);
    return { started: true };
  });
}

async function runSmokeTest() {
  const start = Date.now();
  let mainCards = 0;
  while (Date.now() - start < 14000) {
    if (mainWindow && !mainWindow.isDestroyed()) {
      try {
        mainCards = await mainWindow.webContents.executeJavaScript(
          'document.querySelectorAll("[data-testid=\\"comp-card\\"]").length'
        );
        if (mainCards > 0) break;
      } catch {
        // Page still loading
      }
    }
    await new Promise((r) => setTimeout(r, 400));
  }

  if (mainCards <= 0) {
    console.error('SMOKE_TEST_TIMEOUT_MAIN', { rendererErrors });
    app.exit(1);
    return;
  }

  // Pin a MetaTFT Set 19 comp that has unlockRules & carryBuilds & verify both Main + Overlay
  const snap = await aggregator.getSnapshot();
  const metaComp =
    (snap?.comps || []).find(
      (c) => c.source === 'MetaTFT' && (c.carryBuilds || []).length > 0 && (c.unlockRules || []).length > 0
    ) ||
    (snap?.comps || []).find((c) => c.source === 'MetaTFT') ||
    snap?.comps?.[0] ||
    null;
  const safe = sanitizeForInGameOverlay({ pinnedComp: setPinnedComp(metaComp) }).pinnedComp;

  // Select that MetaTFT comp in mainWindow (expands dropdown) and capture smoke-main.png
  await mainWindow.webContents.executeJavaScript(`
    const cards = [...document.querySelectorAll('[data-testid="comp-card"]')];
    const target = cards.find(el => el.textContent.includes('MetaTFT'));
    if (target) target.click();
  `);
  await new Promise((r) => setTimeout(r, 700));
  const expandedPanels = await mainWindow.webContents.executeJavaScript(
    'document.querySelectorAll("[data-testid=\\"comp-expanded-panel\\"]").length'
  );
  const mainImg = await mainWindow.webContents.capturePage();
  const mainShotPath = path.resolve(process.cwd(), 'smoke-main.png');
  fs.writeFileSync(mainShotPath, mainImg.toPNG());

  const ovWin = createOverlayWindow();
  ovWin.showInactive();

  let overlayBoardCount = 0;
  const ovStart = Date.now();
  while (Date.now() - ovStart < 10000) {
    try {
      if (ovWin && !ovWin.isDestroyed()) {
        await ovWin.webContents.executeJavaScript('Boolean(document.querySelector("[data-testid=\\"overlay-root\\"]"))');
        ovWin.webContents.send('overlay:pinnedUpdated', safe);
        overlayBoardCount = await ovWin.webContents.executeJavaScript(
          'document.querySelectorAll("[data-testid=\\"overlay-board\\"]").length'
        );
        if (overlayBoardCount > 0) break;
      }
    } catch {
      // Overlay still loading
    }
    await new Promise((r) => setTimeout(r, 350));
  }

  // Verify AugmentOverlayApp renders cleanly
  lastAugmentSlots = [
    { slot: 0, detectedText: 'Ngoc Chi Mang', matchedName: 'Ngọc Chí Mạng', rank: 'S', source: 'CoachingTFT' },
    { slot: 1, detectedText: 'Riu Khuc Tot Dinh', matchedName: 'Rìu Khúc Tột Đỉnh', rank: 'A', source: 'CoachingTFT' },
    { slot: 2, detectedText: 'Cuoc Vien Chinh', matchedName: 'Cuộc Viễn Chinh', rank: 'B', source: 'CoachingTFT' },
  ];
  const augWin = createAugmentOverlayWindow();
  await new Promise((r) => setTimeout(r, 600));
  const augBadgeCount = await augWin.webContents.executeJavaScript(
    'document.querySelectorAll("[data-testid=\\"augment-overlay-root\\"]").length'
  );

  await new Promise((r) => setTimeout(r, 400));
  // Click "Trang bị" tab in overlay to capture & visually verify champion + item icons
  await ovWin.webContents.executeJavaScript(`
    const btn = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Trang bị');
    if (btn) btn.click();
  `);
  await new Promise((r) => setTimeout(r, 400));
  const ovImg = await ovWin.webContents.capturePage();
  const ovShotPath = path.resolve(process.cwd(), 'smoke-overlay.png');
  fs.writeFileSync(ovShotPath, ovImg.toPNG());

  const res = await fetch(`http://127.0.0.1:${activeServerPort}/api/compliance`);
  const audit = await res.json();
  const totalErrors = rendererErrors.length + overlayErrors.length;
  console.log('SMOKE_TEST_OK', {
    compliant: audit.compliant,
    compCards: mainCards,
    expandedPanels,
    overlayBoardCount,
    augBadgeCount,
    rendererErrors: rendererErrors.length,
    overlayErrors: overlayErrors.length,
    mainScreenshot: mainShotPath,
    overlayScreenshot: ovShotPath,
  });
  app.exit(totalErrors > 0 || expandedPanels <= 0 || overlayBoardCount <= 0 || augBadgeCount <= 0 ? 1 : 0);
}

app.whenReady().then(async () => {
  const srv = await startLocalApiServer(IS_SMOKE_TEST ? 0 : 47821).catch(() => ({ port: 0 }));
  activeServerPort = srv.port || 47821;
  registerIpc();
  createMainWindow();

  if (!IS_SMOKE_TEST) {
    registerHotkeys();
    startAutoAugmentLoop();
    aggregator.startAutoSync(30);
    aggregator.onUpdate((snap) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('meta:updated', snap);
      }
      if (overlayWindow && !overlayWindow.isDestroyed()) {
        overlayWindow.webContents.send('meta:updated', sanitizeForInGameOverlay(snap));
      }
    });
    const cached = aggregator.snapshot;
    const stale = !cached || Date.now() - Date.parse(cached.syncedAt || 0) > 30 * 60 * 1000;
    if (stale) {
      aggregator.syncNow().catch(() => {});
    }
  } else {
    runSmokeTest().catch((err) => {
      console.error('SMOKE_TEST_FAIL', err);
      app.exit(1);
    });
  }
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  if (autoAugmentTimer) clearInterval(autoAugmentTimer);
  if (augmentHideTimer) clearTimeout(augmentHideTimer);
  shutdownScanner();
  aggregator.stopAutoSync();
  stopLocalApiServer().catch(() => {});
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
