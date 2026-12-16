// test/boot.test.js — startup logic, checked with a fake database pool.
const { test } = require('node:test');
const assert = require('node:assert');
const os = require('os');
const { once } = require('events');
const { start, shutdown, boot, dbErrorText } = require('../tools/server');

test('boot creates the table and starts when a database is configured', async () => {
  const sql = [];
  const makePool = () => ({
    query: async (q) => { sql.push(q); return { rows: [] }; },
    end: async () => sql.push('END'),
  });
  const config = { port: 0, siteDir: os.tmpdir(), appEnv: 'test', dbUrl: 'postgres://x' };
  const { server, counter } = await boot(config, makePool);
  assert.match(sql[0], /CREATE TABLE IF NOT EXISTS visits/);
  shutdown(server, 'test', counter);
  await once(server, 'close');
  assert.strictEqual(sql.at(-1), 'END');
});

test('boot without a database starts with no counter', async () => {
  const config = { port: 0, siteDir: os.tmpdir(), appEnv: 'test', dbUrl: null };
  const { server, counter } = await boot(config, () => { throw new Error('no pool expected'); });
  assert.strictEqual(counter, null);
  shutdown(server, 'test');
  await once(server, 'close');
});

test('boot fails when the database cannot be reached', async () => {
  const makePool = () => ({ query: async () => { throw new Error('refused'); } });
  const config = { port: 0, siteDir: os.tmpdir(), appEnv: 'test', dbUrl: 'postgres://x' };
  await assert.rejects(boot(config, makePool), /refused/);
});

test('dbErrorText joins the error of every address', () => {
  const both = Object.assign(new Error('x'), { errors: [new Error('a'), new Error('b')] });
  assert.strictEqual(dbErrorText(both), 'a, b');
  assert.strictEqual(dbErrorText(new Error('c')), 'c');
});

test('shutdown closes the database counter too', async () => {
  const s = start({ port: 0, siteDir: os.tmpdir(), appEnv: 'test' });
  await once(s, 'listening');
  let ended = false;
  shutdown(s, 'test', { end: () => { ended = true; } });
  await once(s, 'close');
  assert.ok(ended);
});
