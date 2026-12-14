import assert from 'node:assert/strict';
import { createHash, getRandomValues, randomBytes } from 'node:crypto';
import { cryptoPolyfillScript } from '../lib/crypto-polyfill';
const fake: any = { getRandomValues: (a: Uint8Array) => getRandomValues(a) };
new Function('window', cryptoPolyfillScript)({ crypto: fake });
const id = fake.randomUUID();
assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
for (const len of [0, 1, 55, 56, 63, 64, 65, 1000, 123457]) {
  const data = new Uint8Array(randomBytes(len));
  const got = Buffer.from(await fake.subtle.digest('SHA-256', data)).toString('hex');
  assert.equal(got, createHash('sha256').update(data).digest('hex'), 'len ' + len);
  const got2 = Buffer.from(await fake.subtle.digest('SHA-256', data.buffer)).toString('hex');
  assert.equal(got2, got);
}
// meglévő funkciót nem ír felül
const real: any = { getRandomValues: fake.getRandomValues, randomUUID: () => 'eredeti', subtle: { x: 1 } };
new Function('window', cryptoPolyfillScript)({ crypto: real });
assert.equal(real.randomUUID(), 'eredeti'); assert.equal(real.subtle.x, 1);
console.log('PASS: crypto polyfill – randomUUID v4 format, SHA-256 equals node for 0..123457 bytes (ArrayBuffer and view), existing APIs untouched.');
