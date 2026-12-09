const { app, BrowserWindow, ipcMain, shell, autoUpdater, dialog } = require('electron')
const path = require('node:path')
const fs = require('fs');

const isSquirrelInstall = process.platform === 'win32' && app.isPackaged &&
  fs.existsSync(path.resolve(path.dirname(process.execPath), '..', 'Update.exe'));
if (isSquirrelInstall && require('electron-squirrel-startup')) return;

const { randomUUID } = require('node:crypto');
const serve = require('electron-serve').default;
const loadURL = serve({ directory: './public' });
const rpc = require("@xhayper/discord-rpc");
const { setAnalyticsEnabled, trackEvent } = require("./aptabase/main");
const { Anixart, KodikParser, SibnetParser, AniLibriaParser } = require('anixartjs');
const [sdkMajor, sdkMinor, sdkPatch] = require('anixartjs/package.json').version.split('.').map(Number);
const { isBoolean, isText, isRecord, apiHosts, validArguments } = require('./anixartBridge');
/**
 * @type {BrowserWindow}
 */
let mainWindow;
let anixartConnection;

const rpcClientId = '1372649290438148137';
const SettingsPath = path.join(app.getPath("userData"), "settings.json");
const DefaultSettings = {
  AutoUpdate: true,
  EnableAnalytics: false,
  EnableRPC: false,
  EnableDevTools: false
};

// Linux WebGPU/ANGLE can be unstable with only `enable-unsafe-webgpu`,
// especially on AMDGPU. Prefer the Vulkan ANGLE path explicitly.
if (process.platform === 'linux') {
  app.commandLine.appendSwitch('use-gl', 'angle');
  app.commandLine.appendSwitch('use-angle', 'vulkan');
  app.commandLine.appendSwitch(
    'enable-features',
    'Vulkan,VulkanFromANGLE,DefaultANGLEVulkan',
  );
  app.commandLine.appendSwitch('enable-unsafe-webgpu');
}

const discordRpcClient = new rpc.Client({
  clientId: rpcClientId,
  transport: { type: 'ipc' }
})

discordRpcClient.on('ready', () => {
  console.log("[RPC] Hooked!");
});

const settingsValidators = {
  ...Object.fromEntries(Object.keys(DefaultSettings).map(key => [key, isBoolean])),
  PlayerSaveUserVolumeEnabled: isBoolean,
  PlayerLastVolume: value => Number.isFinite(value) && value >= 0 && value <= 1,
};

let invalidSettingsFile = false;
let settingsReadFailed = false;

function readSettings() {
  const values = { ...DefaultSettings };
  try {
    const saved = JSON.parse(fs.readFileSync(SettingsPath, 'utf8').replace(/^\uFEFF/, ''));
    if (!isRecord(saved)) throw new SyntaxError("Invalid settings format");
    for (const [key, validate] of Object.entries(settingsValidators)) {
      if (validate(saved[key])) values[key] = saved[key];
    }
  } catch (error) {
    if (error.code === 'ENOENT') return values;
    if (error instanceof SyntaxError) {
      invalidSettingsFile = true;
      console.warn("[Settings] Invalid settings file. Using defaults");
    } else {
      settingsReadFailed = true;
      console.warn("[Settings] Could not read settings");
    }
  }
  return values;
}

function writeSettings(values) {
  if (settingsReadFailed) throw new Error("Settings file could not be read");
  const temporaryPath = SettingsPath + "." + randomUUID() + ".tmp";
  let temporaryCreated = false;
  try {
    fs.mkdirSync(path.dirname(SettingsPath), { recursive: true });
    const fd = fs.openSync(temporaryPath, 'wx', 0o600);
    temporaryCreated = true;
    try {
      fs.writeFileSync(fd, JSON.stringify(values));
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    if (invalidSettingsFile) {
      fs.copyFileSync(SettingsPath, SettingsPath + "." + randomUUID() + ".corrupt", fs.constants.COPYFILE_EXCL);
    }
    fs.renameSync(temporaryPath, SettingsPath);
    invalidSettingsFile = false;
  } finally {
    if (temporaryCreated) fs.rmSync(temporaryPath, { force: true });
  }
}

let settings = readSettings();
const SettingsFirst = settings;

function checkForUpdates() {
  // Squirrel still holds its installation lock on the first launch.
  if (!isSquirrelInstall || !SettingsFirst.AutoUpdate || process.argv.includes('--squirrel-firstrun')) return;

  autoUpdater.on('update-available', () => console.log('[Update] Downloading update'));
  autoUpdater.on('update-not-available', () => console.log('[Update] No update available'));
  autoUpdater.on('error', () => console.warn('[Update] Update check or download failed'));

  autoUpdater.once('update-downloaded', async (_event, _releaseNotes, releaseName) => {
    try {
      const { response } = await dialog.showMessageBox({
        type: 'info',
        buttons: ['Перезапустить', 'Позже'],
        title: 'Обновление AniDesk',
        message: releaseName || 'Доступна новая версия',
        detail: 'Новая версия была скачана, перезапустите приложение для установки.',
      });
      if (response === 0) autoUpdater.quitAndInstall();
    } catch {
      console.warn('[Update] Could not prompt for or install the update');
    }
  });

  try {
    autoUpdater.setFeedURL({
      url: 'https://update.electronjs.org/theDesConnet/AniDesk/win32-' + process.arch + '/' + app.getVersion(),
    });
    autoUpdater.checkForUpdates();
  } catch {
    console.warn('[Update] Could not start update check');
  }
}

const isFirstInstance = app.requestSingleInstanceLock();

if (!isFirstInstance) {
  app.quit();
} else {
  app.whenReady().then(checkForUpdates);
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

if (SettingsFirst.EnableRPC) {
  discordRpcClient.login().catch(() => console.warn("[RPC] Discord is unavailable"));
}

setAnalyticsEnabled(SettingsFirst.EnableAnalytics);
trackEvent("app_started");

function isDev() {
  return !app.isPackaged;
}

function isAppUrl(value) {
  const url = URL.canParse(value) && new URL(value);
  return url && !url.username && !url.password && (isDev()
    ? url.protocol === 'http:' && url.origin === 'http://localhost:8080'
    : url.protocol === 'app:' && url.host === '-');
}

function handle(channel, callback) {
  ipcMain.handle(channel, (event, ...args) => {
    const contents = mainWindow?.webContents;
    const frame = event.senderFrame;
    if (!contents || !frame || event.sender !== contents || frame !== contents.mainFrame ||
        !isAppUrl(frame.url)) {
      throw new Error("Invalid IPC sender");
    }
    return callback(...args);
  });
}

function httpsUrl(value) {
  if (!isText(value, 2081) || !URL.canParse(value)) return null;
  const url = new URL(value);
  return url.protocol === 'https:' && !url.username && !url.password ? url : null;
}

function isActivity(activity) {
  if (!isRecord(activity) || activity.type !== 3) return false;
  return Object.entries(activity).every(([key, value]) => {
    switch (key) {
      case 'type': return value === 3;
      case 'state':
      case 'details':
      case 'largeImageKey':
      case 'largeImageText': return isText(value, 128);
      case 'instance': return isBoolean(value);
      case 'startTimestamp':
      case 'endTimestamp': return Number.isFinite(value) && value >= 0 && value <= 8640000000000000;
      case 'buttons': return Array.isArray(value) && value.length <= 2 && value.every(button =>
        isRecord(button) && Object.keys(button).length === 2 &&
        isText(button.label, 32) && isText(button.url, 512) && httpsUrl(button.url));
      default: return false;
    }
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    titleBarStyle: 'hidden',
    width: 1280,
    height: 720,
    minHeight: 720,
    minWidth: 1280,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      sandbox: true,
      devTools: SettingsFirst.EnableDevTools,
      additionalArguments: SettingsFirst.EnableDevTools ? ['--anidesk-log-api'] : [],
    },
    icon: "./public/assets/icons/anidesk-icon.png",
    show: false,
  });

  const contents = mainWindow.webContents;
  function restrictNavigation(event) {
    if (!isAppUrl(event.url)) event.preventDefault();
  }
  contents.on('will-frame-navigate', restrictNavigation);
  contents.on('will-redirect', restrictNavigation);
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));

  if (isDev()) {
    mainWindow.loadURL('http://localhost:8080/');
  } else {
    loadURL(mainWindow);
  }

  mainWindow.on('closed', function () {
    mainWindow = null
  });

  mainWindow.once('ready-to-show', async () => {
    mainWindow.show()
  });
}

app.on('ready', createWindow);

app.on('window-all-closed', function () {
  if (process.platform !== 'darwin') app.quit()
});

app.on('activate', function () {
  if (mainWindow === null) createWindow()
});

handle("analytics:trackEvent", trackEvent);

handle("settings:get", (key) => {
  if (typeof key !== "string" || !Object.hasOwn(settingsValidators, key)) throw new Error("Invalid setting");
  return settings[key] ?? null;
});

handle("settings:set", (key, value) => {
  if (typeof key !== "string" || !Object.hasOwn(settingsValidators, key) || !settingsValidators[key](value)) {
    throw new Error("Invalid setting");
  }
  const next = { ...settings, [key]: value };
  try {
    writeSettings(next);
  } catch {
    throw new Error("Could not save settings");
  }
  settings = next;
  if (key === "EnableAnalytics") setAnalyticsEnabled(value);
});

handle("settings:getAll", () => settings);

handle("window:minimize", () => {
  mainWindow.minimize();
});

handle("window:maximize", () => {
  if (mainWindow.isMaximized()) {
    mainWindow.unmaximize();
  } else {
    mainWindow.maximize();
  }
});

handle("window:close", () => {
  mainWindow.close();
});

handle("window:getSize", () => {
  return mainWindow.getSize();
});

handle("window:enterFullScreen", () => {
  mainWindow.setFullScreen(true);
})

handle("window:leaveFullScreen", () => {
  mainWindow.setFullScreen(false);
})

handle("anixart:request", async (host, token, group, method, args) => {
  if (!apiHosts.includes(host) || (token != null && !isText(token, 4096)) ||
      !validArguments(group, method, args)) {
    throw new Error("Invalid Anixart request");
  }

  const sessionToken = token ?? undefined;
  if (anixartConnection?.host !== host || anixartConnection.token !== sessionToken) {
    anixartConnection = {
      host,
      token: sessionToken,
      client: new Anixart({
        baseUrl: `https://${host}`,
        token: sessionToken,
        throwOnAnixartError: false,
      }),
    };
  }
  try {
    return await anixartConnection.client.endpoints[group][method](...args);
  } catch (error) {
    // Electron logs rejected IPC errors. SDK errors can include the response body.
    const status = error?.status;
    if (Number.isInteger(status)) {
      const message = status >= 400 ? "Anixart HTTP error" : "Invalid Anixart response";
      throw new Error(`${message} (HTTP ${status})`);
    }
    throw new Error("Anixart network request failed");
  }
});

let activeMediaRequests = 0;

function handleMediaParser(channel, parser, allowRequest, allowRedirects = false) {
  handle(channel, async (link) => {
    // Older SDKs ignore options.fetch and would issue unchecked requests.
    if (!(sdkMajor === 1 && (sdkMinor > 3 || (sdkMinor === 3 && sdkPatch >= 1)))) {
      throw new Error("Media parsing requires AnixartJS 1.3.1 or later in the 1.x series");
    }
    const page = httpsUrl(link);
    if (!page) throw new Error("Invalid media URL");
    if (activeMediaRequests >= 4) throw new Error("Too many media requests");

    activeMediaRequests++;
    try {
      return await parser.getDirectLinks(page.href, {
        timeoutMs: 8000,
        fetch: async (input, init) => {
          let url = new URL(input);
          for (let redirects = 0; ; redirects++) {
            init?.signal?.throwIfAborted();
            if (url.username || url.password || !allowRequest(url, page)) {
              throw new Error("Invalid media request URL");
            }

            const response = await fetch(url, { ...init, redirect: allowRedirects ? 'manual' : 'error' });
            if (!allowRedirects || ![301, 302, 303, 307, 308].includes(response.status)) return response;

            const location = response.headers.get('location');
            await response.body?.cancel();
            if (!location || redirects === 2) throw new Error("Invalid media redirect");
            url = new URL(location, url);
          }
        },
      });
    } catch (error) {
      if (Number.isInteger(error?.status)) throw new Error("Media request returned HTTP " + error.status);
      throw new Error("Could not resolve media links");
    } finally {
      activeMediaRequests--;
    }
  });
}

handleMediaParser("mediaParser:kodik", KodikParser, (url, page) =>
  url.origin === 'https://kodikplayer.com' &&
  (url.href === page.href
    ? /^\/(?:seria|serial|video)\/[^/]+\/[^/]+\/\d+p\/?$/.test(url.pathname)
    : url.pathname === '/ftor'));

handleMediaParser("mediaParser:sibnet", SibnetParser, (url, page) =>
  url.origin === 'https://video.sibnet.ru' && page.origin === url.origin &&
  page.pathname === '/shell.php' &&
  (url.href === page.href || url.pathname.startsWith('/v/')), true);

handleMediaParser("mediaParser:libria", AniLibriaParser, url =>
  url.origin === 'https://aniliberty.top' && /^\/api\/v1\/anime\/releases\/\d+$/.test(url.pathname));

handle("winApi:openLink", async (link) => {
  const url = httpsUrl(link);
  if (!url) throw new Error("Invalid external URL");
  try {
    await shell.openExternal(url.href);
  } catch {
    throw new Error("Could not open external URL");
  }
});

handle("discordRPC:setActivity", async (activity) => {
  if (!SettingsFirst.EnableRPC || !discordRpcClient.isConnected || !discordRpcClient.user) return false;
  if (!isActivity(activity)) {
    console.warn("[RPC] Invalid activity");
    return false;
  }
  try {
    await discordRpcClient.user.setActivity(activity);
    return true;
  } catch {
    console.warn("[RPC] Could not update activity");
    return false;
  }
});

handle("prc:getVersions", () => {
  return {
    chrome: process.versions.chrome,
    electron: process.versions.electron,
    anidesk: app.getVersion(),
    node: process.versions.node
  };
})
