const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('node:path');
let autoUpdater = null;
try {
  ({ autoUpdater } = require('electron-updater'));
} catch (err) {
  console.warn('[desktop] Auto-updater unavailable:', err?.message || err);
}

const APP_URL = 'https://nikaweratiyacoop-system.github.io/members-erp/login';
const ALLOWED_ORIGINS = new Set([
  'https://nikaweratiyacoop-system.github.io',
  'https://ekxrkiglxkxkjmshmwtm.supabase.co',
]);

let mainWindow = null;
let splashWindow = null;

function createSplash() {
  splashWindow = new BrowserWindow({
    width: 440,
    height: 300,
    frame: false,
    transparent: false,
    resizable: false,
    alwaysOnTop: true,
    backgroundColor: '#CC0000',
    icon: path.join(__dirname, '../public/assets/official-emblem.png'),
  });

  const html = `<!doctype html><html><body style="margin:0;font-family:Segoe UI,sans-serif;background:linear-gradient(135deg,#CC0000,#800000);color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;height:100vh;text-align:center;">
    <div style="font-size:20px;font-weight:700;margin-bottom:8px;">Nikaweratiya Coop Management System</div>
    <div style="font-size:13px;opacity:0.9;">Enterprise Desktop Edition v${app.getVersion()}</div>
    <div style="margin-top:20px;font-size:12px;opacity:0.8;">Connecting to Cooperative Cloud...</div>
  </body></html>`;
  splashWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1366,
    height: 860,
    minWidth: 1024,
    minHeight: 700,
    show: false,
    title: 'Nikaweratiya Coop Management System',
    icon: path.join(__dirname, '../public/assets/official-emblem.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });

  mainWindow.setMenuBarVisibility(false);

  // Restrict navigation to trusted origins only
  mainWindow.webContents.on('will-navigate', (event, url) => {
    try {
      const origin = new URL(url).origin;
      if (!ALLOWED_ORIGINS.has(origin)) {
        event.preventDefault();
      }
    } catch {
      event.preventDefault();
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const origin = new URL(url).origin;
      if (ALLOWED_ORIGINS.has(origin)) {
        return { action: 'allow' };
      }
      shell.openExternal(url);
    } catch {
      // ignore invalid URLs
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('did-fail-load', () => {
    const offlineHtml = `<!doctype html><html><body style="font-family:Segoe UI,sans-serif;display:flex;flex-direction:column;align-items:center;justify-content:center;height:100vh;background:#f8fafc;color:#1e293b;text-align:center;padding:24px;">
      <h2 style="color:#CC0000;margin-bottom:8px;">Connection Unavailable</h2>
      <p style="max-width:420px;font-size:14px;color:#475569;">Unable to reach Nikaweratiya Cooperative Cloud. Please check your internet connection and click Retry.</p>
      <button onclick="window.location.href='${APP_URL}'" style="margin-top:16px;padding:10px 20px;background:#16A34A;color:#fff;border:none;border-radius:8px;font-weight:600;cursor:pointer;">Retry Connection</button>
    </body></html>`;
    mainWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(offlineHtml)}`);
  });

  mainWindow.once('ready-to-show', () => {
    if (splashWindow && !splashWindow.isDestroyed()) {
      splashWindow.close();
    }
    mainWindow.show();
    if (autoUpdater) {
      try {
        autoUpdater.autoDownload = false;
        autoUpdater.checkForUpdates().catch(() => {});
      } catch {
        // ignore updater startup errors
      }
    }
  });

  mainWindow.loadURL(APP_URL);
}

ipcMain.handle('app:get-version', () => app.getVersion());
ipcMain.handle('app:check-updates', async () => {
  if (!autoUpdater) {
    return { updateAvailable: false, version: app.getVersion(), error: 'Updater unavailable' };
  }
  try {
    const res = await autoUpdater.checkForUpdates();
    return { updateAvailable: Boolean(res?.updateInfo?.version && res.updateInfo.version !== app.getVersion()), version: res?.updateInfo?.version || app.getVersion() };
  } catch (err) {
    return { updateAvailable: false, error: err?.message || 'Update check failed' };
  }
});

app.whenReady().then(() => {
  createSplash();
  createMainWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
