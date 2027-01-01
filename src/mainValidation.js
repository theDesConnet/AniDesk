const { isBoolean, isText, isRecord } = require('./anixartBridge');

const DefaultSettings = {
  AutoUpdate: true,
  EnableAnalytics: false,
  EnableRPC: false,
  EnableDevTools: false,
};

const settingsValidators = {
  ...Object.fromEntries(Object.keys(DefaultSettings).map(key => [key, isBoolean])),
  PlayerSaveUserVolumeEnabled: isBoolean,
  PlayerLastVolume: value => Number.isFinite(value) && value >= 0 && value <= 1,
};

function isAppUrl(value, isDevelopment) {
  const url = URL.canParse(value) && new URL(value);
  return Boolean(url && !url.username && !url.password && (isDevelopment
    ? url.protocol === 'http:' && url.origin === 'http://localhost:8080'
    : url.protocol === 'app:' && url.host === '-'));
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

function isKodikRequestAllowed(url, page) {
  return url.origin === 'https://kodikplayer.com' && (url.href === page.href
    ? /^\/(?:seria|serial|video)\/[^/]+\/[^/]+\/\d+p\/?$/.test(url.pathname)
    : url.pathname === '/ftor');
}

function isSibnetRequestAllowed(url, page) {
  return url.origin === 'https://video.sibnet.ru' && page.origin === url.origin &&
    page.pathname === '/shell.php' && (url.href === page.href || url.pathname.startsWith('/v/'));
}

function isAniLibriaRequestAllowed(url) {
  return url.origin === 'https://aniliberty.top' &&
    /^\/api\/v1\/anime\/releases\/\d+$/.test(url.pathname);
}

module.exports = {
  DefaultSettings,
  settingsValidators,
  isAppUrl,
  httpsUrl,
  isActivity,
  isKodikRequestAllowed,
  isSibnetRequestAllowed,
  isAniLibriaRequestAllowed,
};
