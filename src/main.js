const { app, BrowserWindow, ipcMain, net, autoUpdater, dialog } = require('electron')
const path = require('node:path')
const o = require('openurl');
const serve = require('electron-serve').default;
const loadURL = serve({ directory: './public' });
const fs = require('fs');
const rpc = require("@xhayper/discord-rpc");
const { initialize, trackEvent } = require("./aptabase/main");
const { Anixart, SibnetParser } = require('anixartjs');
const { apiHosts, methods } = require('./anixartBridge');
/**
 * @type {BrowserWindow}
 */
let mainWindow;
let anixartConnection;

const server = 'https://update.electronjs.org'
const feed = `${server}/theDesConnet/AniDesk/${process.platform}-${process.arch}/${app.getVersion()}`
const UserAgent = "AnixartApp/10.0-26090418 (Android 14; SDK 34; x86_64; OnePlus NE2210; ru)";
const rpcClientId = '1372649290438148137';
const SettingsPath = path.join(app.getPath("userData"), "settings.json");
const DefaultSettings = {
  AutoUpdate: true,
  EnableAnalytics: true,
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
  transport: 'ipc'
})

discordRpcClient.on('ready', () => {
  console.log("[RPC] Hooked!");
});

const SettingsFirst = fs.existsSync(SettingsPath) ? JSON.parse(fs.readFileSync(SettingsPath)) : DefaultSettings;

if (SettingsFirst.AutoUpdate) {
  autoUpdater.on("checking-for-update", () => {
    console.log("checking-for-update");
  });

  autoUpdater.on("update-available", () => {
    console.log("update-available");
  });

  autoUpdater.on("update-not-available", () => {
    console.log("update-not-available");
  });

  autoUpdater.on('error', (message) => {
    console.error('There was a problem updating the application')
    console.error(message)
  })

  autoUpdater.on('update-downloaded', (event, releaseNotes, releaseName) => {
    const dialogOpts = {
      type: 'info',
      buttons: ['Перезапустить', 'Позже'],
      title: 'Обновление AniDesk',
      message: process.platform === 'win32' ? releaseNotes : releaseName,
      detail:
        'Новая версия была скачана, перезапустите приложение для установки.'
    }

    dialog.showMessageBox(dialogOpts).then((returnValue) => {
      if (returnValue.response === 0) autoUpdater.quitAndInstall()
    })
  })

  autoUpdater.setFeedURL(feed);
  autoUpdater.checkForUpdates();
}

if (require('electron-squirrel-startup')) app.quit();

const isFirstInstance = app.requestSingleInstanceLock();

if (!isFirstInstance) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

if (SettingsFirst.EnableRPC) discordRpcClient.login().catch(console.error);

if (SettingsFirst.EnableAnalytics) {
  initialize("A-EU-5850138901");
  trackEvent("app_started");
}

function isDev() {
  return !app.isPackaged;
}

function UpsertKeyValue(obj, keyToChange, value) {
  const keyToChangeLower = keyToChange.toLowerCase();
  for (const key of Object.keys(obj)) {
    if (key.toLowerCase() === keyToChangeLower) {
      obj[key] = value;
      return;
    }
  }

  obj[keyToChange] = value;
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
      sandbox: true,
      devTools: SettingsFirst.EnableDevTools,
      additionalArguments: SettingsFirst.EnableDevTools ? ['--anidesk-log-api'] : [],
    },
    icon: "./public/assets/icons/anidesk-icon.png",
    show: false,
  });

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

  mainWindow.webContents.session.webRequest.onBeforeSendHeaders(
    (details, callback) => {
      const { url, requestHeaders } = details;
      const host = new URL(url).host;

      UpsertKeyValue(requestHeaders, 'Referer', null);
      UpsertKeyValue(requestHeaders, 'Access-Control-Allow-Origin', ['*']);

      if (host == "video.sibnet.ru") {
        UpsertKeyValue(requestHeaders, 'Referer', url);
      }

      if (host !== "kodikplayer.com" && host !== "video.sibnet.ru") {
        UpsertKeyValue(requestHeaders, 'sec-ch-ua-platform', "Android");
        UpsertKeyValue(requestHeaders, 'sec-ch-ua-mobile', "?1");
        UpsertKeyValue(requestHeaders, 'sec-ch-ua', "AnixartApp");
        UpsertKeyValue(requestHeaders, 'User-Agent', UserAgent)
      };
      callback({ requestHeaders });
    },
  );

  mainWindow.webContents.session.webRequest.onHeadersReceived((details, callback) => {
    const { responseHeaders } = details;
    UpsertKeyValue(responseHeaders, 'Access-Control-Allow-Origin', ['*']);
    UpsertKeyValue(responseHeaders, 'Access-Control-Allow-Headers', ['*']);
    callback({
      responseHeaders,
    });
  });
}

app.on('ready', createWindow);

app.on('window-all-closed', function () {
  if (process.platform !== 'darwin') app.quit()
});

app.on('activate', function () {
  if (mainWindow === null) createWindow()
});

app.on('certificate-error', (event, webContents, url, error, certificate, callback) => {
  event.preventDefault();
  callback(true);
})

ipcMain.handle("analytics:trackEvent", (_, eventName, props) => {
  trackEvent(eventName, props);
})
ipcMain.handle("settings:get", (_, key) => {
  const settings = fs.existsSync(SettingsPath) ? JSON.parse(fs.readFileSync(SettingsPath)) : DefaultSettings;

  return settings?.[key] ?? null;
})

ipcMain.handle("settings:set", (_, key, value) => {
  const settings = fs.existsSync(SettingsPath) ? JSON.parse(fs.readFileSync(SettingsPath)) : DefaultSettings;

  settings[key] = value;
  fs.writeFileSync(SettingsPath, JSON.stringify(settings));
})

ipcMain.handle("settings:getAll", (_) => {
  return fs.existsSync(SettingsPath) ? JSON.parse(fs.readFileSync(SettingsPath)) : DefaultSettings;
})

ipcMain.handle("window:minimize", (_) => {
  mainWindow.minimize();
});

ipcMain.handle("window:maximize", (_) => {
  if (mainWindow.isMaximized()) {
    mainWindow.unmaximize();
  } else {
    mainWindow.maximize();
  }
});

ipcMain.handle("window:close", (_) => {
  mainWindow.close();
});

ipcMain.handle("window:getSize", (_) => {
  return mainWindow.getSize();
});

ipcMain.handle("window:enterFullScreen", (_) => {
  mainWindow.setFullScreen(true);
})

ipcMain.handle("window:leaveFullScreen", (_) => {
  mainWindow.setFullScreen(false);
})

ipcMain.handle("anixart:request", async (event, host, token, group, method, args) => {
  const contents = mainWindow?.webContents;
  const frame = event.senderFrame;
  const appUrl = isDev() ? "http://localhost:8080/" : "app://-/";
  if (!contents || event.sender !== contents || frame !== contents.mainFrame ||
      !frame.url.startsWith(appUrl)) {
    throw new Error("Invalid Anixart request sender");
  }

  if (!apiHosts.includes(host) || (token != null && typeof token !== "string") ||
      !Object.hasOwn(methods, group) || !Object.hasOwn(methods[group], method) ||
      !Array.isArray(args) || args.length > methods[group][method] ||
      (group === "episode" && method === "watch" && args[2] != null && typeof args[2] !== "number")) {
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

ipcMain.handle("sibnet:parse", async (_, link) => {
  const links = await SibnetParser.getDirectLinks(link);
  return links?.unknown?.[0]?.src ?? null;
})

ipcMain.handle("winApi:openLink", (_, link) => {
  o.open(link);
});

ipcMain.handle("discordRPC:setActivity", (_, activity) => {
  if (SettingsFirst.EnableRPC) discordRpcClient.user?.setActivity(activity).then(() => console.log("[RPC] Activity set!")).catch(console.error);
  else console.log("[RPC] Disabled");
});

ipcMain.handle("prc:getVersions", (_) => {
  return {
    chrome: process.versions.chrome,
    electron: process.versions.electron,
    anidesk: app.getVersion(),
    node: process.versions.node
  };
})
