const test = require('node:test');
const assert = require('node:assert/strict');

const {
  DefaultSettings,
  settingsValidators,
  isAppUrl,
  httpsUrl,
  isActivity,
  isKodikRequestAllowed,
  isSibnetRequestAllowed,
  isAniLibriaRequestAllowed,
} = require('../src/mainValidation');

test('default settings pass their validators', () => {
  assert.deepEqual(DefaultSettings, {
    AutoUpdate: true,
    EnableAnalytics: false,
    EnableRPC: false,
    EnableDevTools: false,
  });
  for (const [key, value] of Object.entries(DefaultSettings)) {
    assert.equal(settingsValidators[key](value), true);
  }
});

test('volume validator accepts only finite values from zero to one', () => {
  const validate = settingsValidators.PlayerLastVolume;
  for (const value of [0, 0.5, 1]) assert.equal(validate(value), true);
  for (const value of [-0.1, 1.1, NaN, Infinity, '0.5', null]) assert.equal(validate(value), false);
});

test('application URLs are restricted by environment and origin', () => {
  assert.equal(isAppUrl('http://localhost:8080/path?x=1', true), true);
  assert.equal(isAppUrl('http://127.0.0.1:8080/', true), false);
  assert.equal(isAppUrl('http://user@localhost:8080/', true), false);
  assert.equal(isAppUrl('app://-/index.html', false), true);
  assert.equal(isAppUrl('app://other/index.html', false), false);
  assert.equal(isAppUrl('not a URL', false), false);
});

test('HTTPS URL validation rejects credentials and other protocols', () => {
  assert.equal(httpsUrl('https://example.com/path').href, 'https://example.com/path');
  assert.equal(httpsUrl('http://example.com'), null);
  assert.equal(httpsUrl('https://user@example.com'), null);
  assert.equal(httpsUrl(null), null);
});

test('Discord activity validation enforces fields and limits', () => {
  assert.equal(isActivity({ type: 3 }), true);
  assert.equal(isActivity({ type: 3, state: 'a'.repeat(128), instance: true }), true);
  assert.equal(isActivity({ type: 3, state: 'a'.repeat(129) }), false);
  assert.equal(isActivity({ type: 3, unknown: true }), false);
  assert.equal(isActivity({ type: 3, buttons: [
    { label: 'Website', url: 'https://example.com' },
    { label: 'Docs', url: 'https://example.com/docs' },
  ] }), true);
  assert.equal(isActivity({ type: 3, buttons: [
    { label: 'One', url: 'https://example.com' },
    { label: 'Two', url: 'https://example.com' },
    { label: 'Three', url: 'https://example.com' },
  ] }), false);
  assert.equal(isActivity({ type: 3, buttons: [{ label: 'Site', url: 'http://example.com' }] }), false);
});

test('Kodik request policy allows only known initial and follow-up paths', () => {
  const page = new URL('https://kodikplayer.com/serial/a/b/1080p');
  assert.equal(isKodikRequestAllowed(page, page), true);
  assert.equal(isKodikRequestAllowed(new URL('https://kodikplayer.com/ftor'), page), true);
  assert.equal(isKodikRequestAllowed(new URL('https://kodikplayer.com/ftor/'), page), false);
  assert.equal(isKodikRequestAllowed(new URL('https://example.com/ftor'), page), false);
});

test('Sibnet request policy stays on the expected origin and paths', () => {
  const page = new URL('https://video.sibnet.ru/shell.php?videoid=1');
  assert.equal(isSibnetRequestAllowed(page, page), true);
  assert.equal(isSibnetRequestAllowed(new URL('https://video.sibnet.ru/v/abc.mp4'), page), true);
  assert.equal(isSibnetRequestAllowed(new URL('https://video.sibnet.ru/video/abc.mp4'), page), false);
});

test('AniLiberty request policy accepts numeric release IDs only', () => {
  assert.equal(isAniLibriaRequestAllowed(new URL('https://aniliberty.top/api/v1/anime/releases/42')), true);
  assert.equal(isAniLibriaRequestAllowed(new URL('https://aniliberty.top/api/v1/anime/releases/-1')), false);
  assert.equal(isAniLibriaRequestAllowed(new URL('https://example.com/api/v1/anime/releases/42')), false);
});
