import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import worker, { TOPICS } from '../src/worker.js';

const good = { name: 'Ana Díaz', email: 'ana@example.com', company: 'Acme', topic: 'Cyber insurance', message: 'Line one\r\nLine two' };
function setup({ allow = true, sendError } = {}) {
  const sent = [];
  return { sent, env: {
    CONTACT_LIMIT: { limit: async () => ({ success: allow }) },
    EMAIL: { send: async (m) => { if (sendError) throw sendError; sent.push(m); return { messageId: '1' }; } },
    ASSETS: { fetch: async (r) => new Response(new URL(r.url).pathname) },
  } };
}
function post(fields, headers = {}, body) {
  return new Request('https://site.test/api/contact', { method: 'POST', body: body ?? new URLSearchParams(fields).toString(),
    headers: { Origin: 'https://site.test', Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded', ...headers } });
}

test('sends a valid message to the inbox with the visitor as reply-to', async () => {
  const { env, sent } = setup();
  const res = await worker.fetch(post(good), env);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, 'info@sysreaperlabs.com');
  assert.equal(sent[0].from.email, 'website@forms.sysreaperlabs.com');
  assert.equal(sent[0].replyTo, 'ana@example.com');
  assert.match(sent[0].text, /Line one\nLine two/);
});
test('line breaks in single-line fields cannot inject headers', async () => {
  const { env, sent } = setup();
  await worker.fetch(post({ ...good, name: 'A\r\nBcc: x@evil.test' }), env);
  assert.match(sent[0].text, /^Name: A Bcc: x@evil\.test\n/);
  const bad = await worker.fetch(post({ ...good, email: 'a@example.com\r\nBcc: x@evil.test' }), env);
  assert.equal(bad.status, 400);
  assert.equal(sent.length, 1);
});
for (const [label, change] of Object.entries({
  'missing name': { name: ' ' }, 'bad email': { email: 'nope' }, 'two emails': { email: 'a@b.co,c@d.co' },
  'unknown topic': { topic: 'Free money' }, 'empty message': { message: '' }, 'long message': { message: 'x'.repeat(4001) },
})) test(`rejects ${label}`, async () => {
  const { env, sent } = setup();
  assert.equal((await worker.fetch(post({ ...good, ...change }), env)).status, 400);
  assert.equal(sent.length, 0);
});
test('rejects other origins, wrong types, wrong methods and oversized bodies', async () => {
  const { env, sent } = setup();
  assert.equal((await worker.fetch(post(good, { Origin: 'https://evil.test' }), env)).status, 403);
  assert.equal((await worker.fetch(post(good, { 'Content-Type': 'text/plain' }), env)).status, 415);
  assert.equal((await worker.fetch(new Request('https://site.test/api/contact'), env)).status, 405);
  assert.equal((await worker.fetch(post(null, {}, 'message=' + 'x'.repeat(20000)), env)).status, 413);
  assert.equal(sent.length, 0);
});
test('drops bot submissions quietly', async () => {
  const { env, sent } = setup();
  assert.equal((await worker.fetch(post({ ...good, website: 'http://spam' }), env)).status, 200);
  assert.equal(sent.length, 0);
});
test('rate limits', async () => {
  const { env, sent } = setup({ allow: false });
  assert.equal((await worker.fetch(post(good), env)).status, 429);
  assert.equal(sent.length, 0);
});
test('a failed send is reported and never logged with visitor details', async (t) => {
  const log = t.mock.method(console, 'error', () => {});
  const { env } = setup({ sendError: Object.assign(new Error('ana@example.com'), { code: 'E_X' }) });
  const res = await worker.fetch(post(good), env);
  assert.equal(res.status, 502);
  assert.equal((await res.json()).ok, false);
  assert.deepEqual(log.mock.calls[0].arguments, ['contact email failed', 'E_X']);
});
test('works without JavaScript through redirects', async () => {
  const ok = await worker.fetch(post(good, { Accept: 'text/html' }), setup().env);
  assert.equal(ok.status, 303);
  assert.equal(ok.headers.get('Location'), '/message-sent.html');
  const bad = await worker.fetch(post({}, { Accept: 'text/html' }), setup().env);
  assert.equal(bad.headers.get('Location'), '/message-failed.html');
});
test('homepage and topic list match the pages', async () => {
  assert.equal(await (await worker.fetch(new Request('https://site.test/'), setup().env)).text(), '/index.html');
  const html = readFileSync(new URL('../public/contact.html', import.meta.url), 'utf8');
  assert.deepEqual([...html.matchAll(/<option>(.*?)<\/option>/g)].map((m) => m[1]), TOPICS);
});
test('security policy allows only our scripts and the Cloudflare analytics beacon', () => {
  const headers = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8');
  const policy = headers.match(/Content-Security-Policy: (.*)/)[1];
  const beacon = 'https://static.cloudflareinsights.com/beacon.min.js';
  assert.equal(policy.match(/script-src ([^;]*)/)[1], `'self' ${beacon} ${beacon}/`);
  assert.match(policy, /connect-src 'self';/);
  assert.doesNotMatch(policy, /unsafe-inline|unsafe-eval|\*/);
});
