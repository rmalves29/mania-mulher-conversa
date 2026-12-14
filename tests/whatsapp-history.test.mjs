import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import vm from 'node:vm';

function setup({ fetchError = false, writeError = false } = {}) {
  const saved = new Map(), processed = [], calls = [];
  const db = { from() {
    let key;
    const q = {
      select() { return q; }, eq(_field, value) { key = value; return q; },
      async maybeSingle() { return { data: saved.get(key) || null, error: null }; },
      async upsert(row, options) {
        if (writeError) return { error: new Error('database unavailable') };
        if (!options?.ignoreDuplicates || !saved.has(row.chave)) saved.set(row.chave, row);
        return { error: null };
      },
    }; return q;
  } };
  const read = path => stripTypeScriptTypes(readFileSync(new URL(path, import.meta.url), 'utf8').replace(/^import .*;\r?\n/gm, '').replace(/export /g, ''));
  const context = vm.createContext({
    console: { log() {}, error() {} }, Date, Map, JSON, Error,
    Deno: { env: { get: () => 'https://test.invalid' } },
    processarEvento: async (_db, event) => { processed.push(event); if (event.message.fail) throw new Error('write failed'); },
    fetch: async (url, init) => {
      calls.push({ url, body: JSON.parse(init.body) });
      if (fetchError) throw new Error('service unavailable');
      return { ok: true, text: async () => JSON.stringify(url.endsWith('/chat/find') ? [] : { request_id: 'next-request' }) };
    },
  });
  vm.runInContext(read('../supabase/functions/_shared/whatsapp-history-result.ts') + '\n' + read('../supabase/functions/_shared/whatsapp-historico.ts') + '\nglobalThis.run = processarHistorico;globalThis.classify = historyResult;', context);
  return { saved, processed, calls, run: p => context.run(db, p, 'connection-a', 'private-token'), classify: context.classify };
}

test('preserves messages older than six months', async () => {
  const s = setup();
  await s.run({ event: 'messages', messages: [{ chatid: '5511111111111@s.whatsapp.net', messageTimestamp: 1500000000 }] });
  assert.equal(s.processed.length, 1);
  assert.equal(s.processed[0].historico, true);
});
test('continues using provider cursor without requiring a local anchor', async () => {
  const s = setup(), cursor = { number: '5511111111111@s.whatsapp.net', messageid: 'not-saved-yet', timestamp: 1500000000000, fromMe: false, count: 50 };
  await s.run({ event: 'status', request_id: 'old', has_more: true, next_request: cursor });
  assert.deepEqual(s.calls[0].body, cursor);
  assert.equal(s.saved.get('historico_resultado:connection-a:next-request').valor.estado, 'aguardando');
});
test('only explicit start-of-conversation confirmation is complete', () => {
  const s = setup();
  assert.equal(s.classify({ has_more: false }), 'completo');
  assert.equal(s.classify({ status: 'completed', has_more: null }), 'inconclusivo');
  assert.equal(s.classify({ status: 'timeout' }), 'inconclusivo');
  assert.equal(s.classify({ batchHistoryStatus: 'complete' }), 'inconclusivo');
});
test('blocked and inaccessible history stop without requesting identical pages', async () => {
  for (const payload of [{ status: 'blocked' }, { history_access: 'unavailable' }, { has_more: false, error: 'database-failure' }]) {
    const s = setup();
    await s.run({ event: 'status', request_id: 'old', next_request: { number: 'x' }, ...payload });
    assert.equal(s.calls.length, 0);
    assert.equal(s.saved.get('historico_resultado:connection-a:old').valor.estado, 'parcial');
  }
});
test('records failed continuation as partial with cursor for diagnosis', async () => {
  const s = setup({ fetchError: true });
  await assert.rejects(s.run({ event: 'status', request_id: 'old', next_request: { number: 'x' } }));
  assert.equal(s.saved.get('historico_resultado:connection-a:old').valor.estado, 'parcial');
});
test('failed message batches remain visible instead of successful acknowledgment', async () => {
  const s = setup();
  await assert.rejects(s.run({ event: 'messages', request_id: 'old', messages: [{ chatid: '5511111111111@s.whatsapp.net', fail: true }] }));
  assert.equal(s.saved.get('historico_falha:connection-a:old').valor.falhas, 1);
});
test('database failure prevents continuation without progress tracking', async () => {
  const s = setup({ writeError: true });
  await assert.rejects(s.run({ event: 'status', request_id: 'old', next_request: { number: 'x' } }));
  assert.equal(s.calls.length, 0);
});
test('group events remain excluded from customer inbox', async () => {
  const s = setup(); await s.run({ event: 'messages', messages: [{ chatid: 'group@g.us' }] });
  assert.equal(s.processed.length, 0);
});

function importer(paused = false) {
  let handler, cursor = null, failMessage = false;
  const seen = [], requests = [];
  const db = {
    auth: { getUser: async () => ({ data: { user: { id: 'admin' } } }) },
    from(table) {
      let key, deleting = false;
      const q = {
        select() { return q; }, eq(_field, value) { key = value; return q; }, update() { return q; }, delete() { deleting = true; return q; },
        then(resolve) { if (deleting) paused = false; return Promise.resolve({ error: null }).then(resolve); },
        async maybeSingle() { return { data: table === 'atendimento_atendentes' ? { ativo: true, papel: 'admin' } : table === 'atendimento_conexoes_tokens' ? { uazapi_token: 'private' } : key?.startsWith('historico_pausado:') ? (paused ? { chave: key } : null) : cursor ? { valor: cursor } : null, error: null }; },
        async upsert(row) { cursor = row.valor; return { error: null }; },
      }; return q;
    },
  };
  const src = stripTypeScriptTypes(readFileSync(new URL('../supabase/functions/atendimento-whatsapp/index.ts', import.meta.url), 'utf8').replace(/^import .*;\r?\n/gm, ''));
  const context = vm.createContext({
    Request, Response, Date, JSON, Error, crypto, console: { log() {}, error() {} },
    Deno: { env: { get: () => 'https://test.invalid' }, serve(fn) { handler = fn; } },
    createClient: () => db, BUCKET: 'unused', baixarMidia() {},
    pedirHistorico: async () => { requests.push('history'); },
    processarEvento: async (_db, event) => { if (failMessage) throw new Error('write failure'); seen.push(event.message.messageid); },
    fetch: async (url, init) => {
      const body = JSON.parse(init.body || '{}'); requests.push({ url, body });
      const data = url.endsWith('/chat/find') ? (body.offset === 0 ? [{ wa_chatid: '5511111111111@s.whatsapp.net' }] : []) : url.endsWith('/message/find') ? (body.offset === 0 ? Array.from({ length: 100 }, (_, i) => ({ messageid: String(i), messageTimestamp: 1500000000 + i })) : [{ messageid: '100' }]) : {};
      return { ok: true, text: async () => JSON.stringify(data) };
    },
  });
  vm.runInContext(src, context);
  return {
    seen, requests, fail() { failMessage = true; }, cursor: () => cursor,
    call: async body => { const res = await handler(new Request('https://test.invalid', { method: 'POST', headers: { Authorization: 'Bearer test' }, body: JSON.stringify({ acao: 'importar', conexao_id: 'connection-a', ...body }) })); return { status: res.status, body: await res.json() }; },
  };
}
test('imports beyond first 50/100 messages and resumes saved page after reopening', async () => {
  const s = importer();
  const first = await s.call({});
  assert.equal(first.body.mensagem_offset, 100);
  assert.equal(first.body.proximo, 0);
  assert.equal(s.requests.includes('history'), false);
  const second = await s.call({});
  assert.equal(second.body.proximo, 1);
  assert.equal(s.seen.length, 101);
  assert.equal(s.requests.includes('history'), true);
  const end = await s.call({});
  assert.equal(end.body.proximo, null);
  assert.equal(end.body.historico_completo, false);
});
test('QR connection requests maximum provider history', async () => {
  const s = importer();
  const result = await s.call({ acao: 'qrcode' });
  assert.equal(result.status, 200);
  assert.equal(s.requests[0].body.history_days, 0);
});
test('failed database message insert never advances discovery cursor', async () => {
  const s = importer(); s.fail();
  const result = await s.call({});
  assert.equal(result.status, 502);
  assert.equal(s.cursor(), null);
  assert.equal(s.requests.includes('history'), false);
});
test('automatic discovery respects pause and explicit import resumes it', async () => {
  const s = importer(true);
  assert.equal((await s.call({})).status, 409);
  assert.equal(s.requests.length, 0);
  assert.equal((await s.call({ retomar: true })).status, 200);
  assert.equal(s.seen.length, 100);
});
