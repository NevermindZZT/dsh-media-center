import test from 'node:test';
import assert from 'node:assert/strict';
import {
  identityFromStat,
  identityMatches,
  numericIdentityFromStat,
  parseIdentity,
  pathKey,
  remoteIdentityMatches,
  sameIdentity
} from '../src/host/core/source-identity.js';

const stat = (overrides = {}) => ({
  dev: 2049, ino: 1201, size: 4096,
  mtimeMs: 1700000000000, ctimeMs: 1700000000000,
  ...overrides
});

test('local paths require the complete identity to match', () => {
  const imported = numericIdentityFromStat(stat());
  const remounted = numericIdentityFromStat(stat({ ino: 9999 }));
  assert.equal(identityMatches(imported, remounted, 'D:\\footage\\a.mp4'), false);
});

test('network shares survive a remount that changes ino, dev and ctime', () => {
  const imported = numericIdentityFromStat(stat());
  // SMB 重新挂载后 ino/dev/ctime 变化，size 与 mtime 不变
  const remounted = numericIdentityFromStat(stat({ ino: 4242, dev: 77, ctimeMs: 1700000999000 }));
  assert.equal(identityMatches(imported, remounted, '\\\\Z4proplus-d9ao\\share\\a.mp4'), true);
});

test('network shares still detect a real content change', () => {
  const imported = numericIdentityFromStat(stat());
  const changed = numericIdentityFromStat(stat({ size: 8192 }));
  assert.equal(identityMatches(imported, changed, '\\\\nas\\share\\a.mp4'), false);
  const rewritten = numericIdentityFromStat(stat({ mtimeMs: 1700000500000 }));
  assert.equal(identityMatches(imported, rewritten, '\\\\nas\\share\\a.mp4'), false);
});

test('network comparison tolerates sub-millisecond jitter only', () => {
  const imported = numericIdentityFromStat(stat());
  assert.equal(remoteIdentityMatches(imported, numericIdentityFromStat(stat({ mtimeMs: 1700000000001 }))), true);
  assert.equal(remoteIdentityMatches(imported, numericIdentityFromStat(stat({ mtimeMs: 1700000000002 }))), false);
});

test('legacy numeric identities and new bigint identities compare across shapes', () => {
  const legacy = numericIdentityFromStat(stat());
  const fresh = identityFromStat({ ...stat(), mtimeNs: 1700000000000000000n, ctimeNs: 1700000000000000000n });
  assert.equal(String(fresh.size), String(legacy.size));
  assert.equal(sameIdentity(legacy, { ...legacy }), true);
  assert.equal(sameIdentity(legacy, { size: String(legacy.size), dev: String(legacy.dev), ino: String(legacy.ino) }), true);
});

test('partial identities compare only on the fields both sides carry', () => {
  assert.equal(sameIdentity({ size: '10', dev: '1', ino: '2' }, { size: 10, dev: 1, ino: 2 }), true);
  assert.equal(sameIdentity({ size: '10' }, { size: 11 }), false);
  assert.equal(sameIdentity(null, { size: 1 }), false);
  assert.equal(sameIdentity({}, {}), false);
});

test('bigint stats keep the historical video identity shape', () => {
  const identity = identityFromStat({ dev: 1n, ino: 2n, size: 3n, mtimeNs: 4n, ctimeNs: 5n });
  assert.deepEqual(identity, { size: '3', dev: '1', ino: '2', mtimeNs: '4', ctimeNs: '5' });
});

test('parseIdentity tolerates corrupt and non-object payloads', () => {
  assert.equal(parseIdentity('not json'), null);
  assert.equal(parseIdentity('[1,2]'), null);
  assert.equal(parseIdentity('null'), null);
  assert.deepEqual(parseIdentity('{"size":1}'), { size: 1 });
});

test('pathKey normalises separators and case on Windows', () => {
  const key = pathKey('D:\\Footage\\Sub\\..\\a.mp4');
  assert.equal(key, process.platform === 'win32' ? 'd:\\footage\\a.mp4' : key);
});
