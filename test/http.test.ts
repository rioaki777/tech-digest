import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fetchSource } from '../src/http.ts';
import type { FetchImpl } from '../src/http.ts';
import { makeSource } from './helpers.ts';

const RSS = '<rss><channel><item><title>A</title><link>https://a.example/1</link></item><item><title>B</title><link>https://a.example/2</link></item></channel></rss>';

const respond = (body: string, status = 200): FetchImpl => (async () => new Response(body, { status })) as FetchImpl;

test('fetchSource は 200 のフィードを解析する', async () => {
  const r = await fetchSource(makeSource(), { fetchImpl: respond(RSS) });
  assert.equal(r.ok, true);
  assert.equal(r.ok && r.items.length, 2);
});

test('fetchSource は 404 を HTTP 404 として返す', async () => {
  const r = await fetchSource(makeSource(), { fetchImpl: respond('not found', 404) });
  assert.deepEqual({ ok: r.ok, error: !r.ok && r.error }, { ok: false, error: 'HTTP 404' });
});

test('fetchSource は 200 で HTML を返した情報源を parse error にする', async () => {
  const r = await fetchSource(makeSource(), { fetchImpl: respond('<!DOCTYPE html><html><body>maintenance</body></html>') });
  assert.equal(r.ok, false);
  assert.match(!r.ok ? r.error : '', /^parse error: /);
});

test('fetchSource は timeoutMs を過ぎたら timeout を返す', async () => {
  const hang: FetchImpl = ((_url: string, init?: RequestInit) =>
    new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(init.signal!.reason));
    })) as FetchImpl;
  const r = await fetchSource(makeSource(), { fetchImpl: hang, timeoutMs: 50 });
  assert.deepEqual({ ok: r.ok, error: !r.ok && r.error }, { ok: false, error: 'timeout' });
});

test('fetchSource はネットワークエラーを network error として返す', async () => {
  const fail: FetchImpl = (async () => {
    throw new TypeError('fetch failed');
  }) as FetchImpl;
  const r = await fetchSource(makeSource(), { fetchImpl: fail });
  assert.equal(!r.ok && r.error, 'network error: fetch failed');
});

test('fetchSource は User-Agent を送り、qiitaToken があれば qiita_api にだけ Authorization を付ける', async () => {
  const seen: Headers[] = [];
  const capture: FetchImpl = (async (_url: string, init?: RequestInit) => {
    seen.push(new Headers(init?.headers));
    return new Response('[]');
  }) as FetchImpl;
  await fetchSource(makeSource({ type: 'qiita_api' }), { fetchImpl: capture, qiitaToken: 'tok' });
  await fetchSource(makeSource({ type: 'devto_api' }), { fetchImpl: capture, qiitaToken: 'tok' });
  assert.equal(seen[0].get('user-agent'), 'tech-digest/1.0');
  assert.equal(seen[0].get('authorization'), 'Bearer tok');
  assert.equal(seen[1].get('authorization'), null);
});

test('fetchSource は項目が 1 件もないフィードを empty feed として失敗にする', async () => {
  const r = await fetchSource(makeSource(), { fetchImpl: respond('<rss><channel><title>x</title></channel></rss>') });
  assert.deepEqual({ ok: r.ok, error: !r.ok && r.error }, { ok: false, error: 'empty feed' });
});

test('fetchSource は API の空の配列を失敗にしない', async () => {
  const r = await fetchSource(makeSource({ type: 'qiita_api' }), { fetchImpl: respond('[]') });
  assert.equal(r.ok, true);
});
