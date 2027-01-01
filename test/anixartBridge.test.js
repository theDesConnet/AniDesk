const test = require('node:test');
const assert = require('node:assert/strict');

const {
  apiHosts,
  defaultApiHost,
  createEndpoints,
  isBoolean,
  isText,
  isRecord,
  validArguments,
} = require('../src/anixartBridge');

test('primitive validators reject coerced and non-plain values', () => {
  assert.equal(isBoolean(true), true);
  assert.equal(isBoolean(1), false);
  assert.equal(isText('text', 4), true);
  assert.equal(isText('text', 3), false);
  assert.equal(isRecord({}), true);
  assert.equal(isRecord([]), false);
  assert.equal(isRecord(Object.create(null)), false);
});

test('API host defaults remain in the allowlist', () => {
  assert.equal(apiHosts.includes(defaultApiHost), true);
  assert.equal(new Set(apiHosts).size, apiHosts.length);
});

test('argument validation rejects unknown and malformed requests', () => {
  assert.equal(validArguments('release', 'get', [1]), true);
  assert.equal(validArguments('release', 'get', [1, true]), true);
  assert.equal(validArguments('release', 'get', [-1]), false);
  assert.equal(validArguments('release', 'get', [1, true, 'extra']), false);
  assert.equal(validArguments('release', 'constructor', []), false);
  assert.equal(validArguments('constructor', 'get', []), false);
  assert.equal(validArguments('release', 'get', {}), false);
});

test('endpoint facade forwards group, method, and arguments', async () => {
  const calls = [];
  const endpoints = createEndpoints((group, method, args) => {
    calls.push({ group, method, args });
    return 'result';
  });
  assert.equal(endpoints.release.get(42, true), 'result');
  assert.deepEqual(calls, [{ group: 'release', method: 'get', args: [42, true] }]);
});
