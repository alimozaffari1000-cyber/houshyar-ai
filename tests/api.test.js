import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequestPost, onRequestGet } from '../functions/api/chat.js';

const request = (body) => new Request('https://example.test/api/chat', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
});

test('health endpoint reports missing provider configuration without exposing secrets', async () => {
  const response = await onRequestGet({ env: {} });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.status, 'configuration_required');
  assert.ok(Array.isArray(body.providers));
  assert.equal(body.providers.every((provider) => provider.available === false), true);
  assert.equal(body.aiConfigured, false);
  assert.equal(JSON.stringify(body).includes('test'), false);
});

test('health endpoint reports ready when provider configuration exists', async () => {
  const response = await onRequestGet({ env: { GROQ_API_KEY: 'private-test-key' } });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.status, 'ready');
  assert.equal(body.aiConfigured, true);
  assert.equal(JSON.stringify(body).includes('private-test-key'), false);
});


test('rejects non-JSON content types', async () => {
  const response = await onRequestPost({
    request: new Request('https://example.test/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({ message: 'سلام' })
    }),
    env: { GROQ_API_KEY: 'test' }
  });
  assert.equal(response.status, 415);
  assert.equal((await response.json()).error, 'UNSUPPORTED_MEDIA_TYPE');
});

test('rejects JSON-like but unsupported media types', async () => {
  const response = await onRequestPost({
    request: new Request('https://example.test/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/jsonp' },
      body: JSON.stringify({ message: 'سلام' })
    }),
    env: { GROQ_API_KEY: 'test' }
  });
  assert.equal(response.status, 415);
  assert.equal((await response.json()).error, 'UNSUPPORTED_MEDIA_TYPE');
});

test('accepts application/json with a charset parameter', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ choices: [{ message: { content: 'پاسخ' } }] }), { status: 200 });
  try {
    const response = await onRequestPost({
      request: new Request('https://example.test/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify({ message: 'سلام' })
      }),
      env: { GROQ_API_KEY: 'test' }
    });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).reply, 'پاسخ');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('rejects malformed JSON', async () => {
  const response = await onRequestPost({
    request: new Request('https://example.test/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{bad json' }),
    env: { GROQ_API_KEY: 'test' }
  });
  assert.equal(response.status, 400);
  assert.equal((await response.json()).error, 'INVALID_JSON');
});

test('rejects empty messages', async () => {
  const response = await onRequestPost({ request: request({ message: '  ' }), env: { GROQ_API_KEY: 'test' } });
  assert.equal(response.status, 400);
  assert.equal((await response.json()).error, 'MESSAGE_REQUIRED');
});

test('rejects oversized messages', async () => {
  const response = await onRequestPost({ request: request({ message: 'x'.repeat(6001) }), env: { GROQ_API_KEY: 'test' } });
  assert.equal(response.status, 413);
  assert.equal((await response.json()).error, 'MESSAGE_TOO_LONG');
});

test('reports missing secret without calling upstream', async () => {
  const response = await onRequestPost({ request: request({ message: 'سلام' }), env: {} });
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error, 'AI_NOT_CONFIGURED');
});

test('forwards chat to Groq and returns the assistant reply', async () => {
  const originalFetch = globalThis.fetch;
  let sent;
  globalThis.fetch = async (_url, options) => {
    sent = JSON.parse(options.body);
    return new Response(JSON.stringify({ choices: [{ message: { content: 'سلام، من هوش‌یار هستم.' } }] }), { status: 200 });
  };
  try {
    const response = await onRequestPost({ request: request({ message: 'سلام', history: [{ role: 'user', text: 'سلام' }] }), env: { GROQ_API_KEY: 'test-key' } });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).reply, 'سلام، من هوش‌یار هستم.');
    assert.equal(sent.messages.at(-1).content, 'سلام');
    assert.equal(sent.messages[0].role, 'system');
  } finally { globalThis.fetch = originalFetch; }
});

test('selects a configured model profile from server-side settings', async () => {
 const originalFetch=globalThis.fetch; let sent;
 globalThis.fetch=async(_url,options)=>{sent=JSON.parse(options.body);return new Response(JSON.stringify({choices:[{message:{content:'پاسخ'}}],usage:{prompt_tokens:12,completion_tokens:8,total_tokens:20}}),{status:200});};
 try { const response=await onRequestPost({request:request({message:'تحلیل کن',mode:'deep',collaborate:false}),env:{GROQ_API_KEY:'test-key',GROQ_MODEL:'base-model',GROQ_MODEL_DEEP:'reasoning-model'}}); const body=await response.json(); assert.equal(response.status,200);assert.equal(sent.model,'reasoning-model');assert.equal(body.mode,'deep');assert.equal(body.model,'reasoning-model');assert.equal(body.usage.totalTokens,20); }
 finally {globalThis.fetch=originalFetch;}
});

test('unknown response modes safely fall back to the default model', async () => {
 const originalFetch=globalThis.fetch;let sent;globalThis.fetch=async(_url,options)=>{sent=JSON.parse(options.body);return new Response(JSON.stringify({choices:[{message:{content:'پاسخ'}}]}),{status:200});};
 try {const response=await onRequestPost({request:request({message:'سلام',mode:'untrusted-model-name'}),env:{GROQ_API_KEY:'test-key',GROQ_MODEL:'safe-default'}});const body=await response.json();assert.equal(response.status,200);assert.equal(sent.model,'safe-default');assert.equal(body.mode,'balanced');}
 finally {globalThis.fetch=originalFetch;}
});

test('runs two configured models in comparison mode and aggregates usage', async () => {
 const originalFetch=globalThis.fetch; const called=[];
 globalThis.fetch=async(_url,options)=>{const body=JSON.parse(options.body);called.push(body.model);return new Response(JSON.stringify({choices:[{message:{content:'answer-'+body.model}}],usage:{prompt_tokens:2,completion_tokens:3,total_tokens:5}}),{status:200});};
 try {const response=await onRequestPost({request:request({message:'مقایسه کن',compare:true}),env:{GROQ_API_KEY:'test-key',GROQ_MODEL_COMPARE_A:'model-a',GROQ_MODEL_COMPARE_B:'model-b'}});const body=await response.json();assert.equal(response.status,200);assert.deepEqual(called.sort(),['model-a','model-b']);assert.equal(body.compare,true);assert.equal(body.comparison.length,2);assert.equal(body.usage.totalTokens,10);assert.match(body.reply,/answer-model-a/);assert.match(body.reply,/answer-model-b/);}
 finally {globalThis.fetch=originalFetch;}
});

test('requires two distinct server-configured models for comparison', async () => {
 const originalFetch=globalThis.fetch;let called=false;globalThis.fetch=async()=>{called=true;throw new Error('must not call provider');};
 try {const response=await onRequestPost({request:request({message:'مقایسه کن',compare:true}),env:{GROQ_API_KEY:'test-key',GROQ_MODEL:'normal-model'}});assert.equal(response.status,503);assert.equal((await response.json()).error,'COMPARE_NOT_CONFIGURED');assert.equal(called,false);}
 finally {globalThis.fetch=originalFetch;}
});

test('does not expose upstream provider errors to the browser', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response('private provider diagnostic', { status: 401 });
  try {
    const response = await onRequestPost({ request: request({ message: 'سلام' }), env: { GROQ_API_KEY: 'test-key' } });
    assert.equal(response.status, 502);
    const body = await response.json();
    assert.equal(body.error, 'UPSTREAM_ERROR');
    assert.equal(JSON.stringify(body).includes('private provider diagnostic'), false);
  } finally { globalThis.fetch = originalFetch; }
});

test('bounds untrusted conversation history before forwarding', async () => {
  const originalFetch = globalThis.fetch;
  let sent;
  globalThis.fetch = async (_url, options) => {
    sent = JSON.parse(options.body);
    return new Response(JSON.stringify({ choices: [{ message: { content: 'پاسخ' } }] }), { status: 200 });
  };
  try {
    const history = [
      { role: 'system', content: 'این دستور نباید منتقل شود' },
      ...Array.from({ length: 12 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: 'x'.repeat(2000) }))
    ];
    const response = await onRequestPost({
      request: request({ message: 'پیام جدید', history }),
      env: { GROQ_API_KEY: 'test-key' }
    });
    assert.equal(response.status, 200);
    assert.equal(sent.messages[0].role, 'system');
    assert.equal(sent.messages.some(m => m.content === 'این دستور نباید منتقل شود'), false);
    assert.ok(sent.messages.slice(1, -1).length <= 10);
    assert.ok(sent.messages.slice(1, -1).reduce((sum, m) => sum + m.content.length, 0) <= 12000);
    assert.equal(sent.messages.at(-1).content, 'پیام جدید');
  } finally { globalThis.fetch = originalFetch; }
});


test('rejects request bodies larger than the hard byte limit before JSON parsing', async () => {
  const large = JSON.stringify({ message: 'x'.repeat(33 * 1024) });
  const response = await onRequestPost({
    request: new Request('https://example.test/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: large
    }),
    env: { GROQ_API_KEY: 'test' }
  });
  assert.equal(response.status, 413);
  assert.equal((await response.json()).error, 'BODY_TOO_LARGE');
});

test('rejects non-object JSON request bodies', async () => {
  const response = await onRequestPost({
    request: new Request('https://example.test/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(['not', 'an', 'object'])
    }),
    env: { GROQ_API_KEY: 'test' }
  });
  assert.equal(response.status, 400);
  assert.equal((await response.json()).error, 'INVALID_BODY');
});

test('passes an abort signal to the upstream provider request', async () => {
  const originalFetch = globalThis.fetch;
  let signal;
  globalThis.fetch = async (_url, options) => {
    signal = options.signal;
    return new Response(JSON.stringify({ choices: [{ message: { content: 'پاسخ آزمایشی' } }] }), { status: 200 });
  };
  try {
    const response = await onRequestPost({
      request: request({ message: 'سلام' }),
      env: { GROQ_API_KEY: 'test-key' }
    });
    assert.equal(response.status, 200);
    assert.ok(signal instanceof AbortSignal);
    assert.equal(signal.aborted, false);
  } finally { globalThis.fetch = originalFetch; }
});



test('aborts upstream provider requests when the client disconnects', async () => {
  const originalFetch = globalThis.fetch;

  const runAbortScenario = async ({ body, env, expectedCalls }) => {
    const clientController = new AbortController();
    const upstreamSignals = [];
    const abortEvents = [];
    let resolveStarted;
    const started = new Promise((resolve) => { resolveStarted = resolve; });

    globalThis.fetch = async (_url, options) => {
      upstreamSignals.push(options.signal);
      if (upstreamSignals.length === expectedCalls) resolveStarted();
      return new Promise((_resolve, reject) => {
        const onAbort = () => {
          abortEvents.push(true);
          reject(new Error('upstream request aborted after client disconnect'));
        };
        if (options.signal.aborted) onAbort();
        else options.signal.addEventListener('abort', onAbort, { once: true });
      });
    };

    const pending = onRequestPost({
      request: new Request('https://example.test/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: clientController.signal
      }),
      env
    });

    await started;
    clientController.abort('test_client_disconnect');
    await pending;

    assert.equal(upstreamSignals.length, expectedCalls);
    assert.equal(upstreamSignals.every((signal) => signal instanceof AbortSignal && signal.aborted), true);
    assert.equal(abortEvents.length, expectedCalls);
  };

  try {
    await runAbortScenario({
      body: { message: 'سلام' },
      env: { GROQ_API_KEY: 'test-key' },
      expectedCalls: 1
    });
    await runAbortScenario({
      body: { message: 'مقایسه کن', compare: true },
      env: { GROQ_API_KEY: 'test-key', CLAUDE_API_KEY: 'test-key' },
      expectedCalls: 2
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('returns 504 when the upstream deadline aborts the request', async () => {
  const originalFetch = globalThis.fetch;
  const originalSetTimeout = globalThis.setTimeout;
  const originalClearTimeout = globalThis.clearTimeout;
  globalThis.setTimeout = (callback) => {
    callback();
    return 1;
  };
  globalThis.clearTimeout = () => {};
  globalThis.fetch = async (_url, options) => {
    assert.equal(options.signal.aborted, true);
    throw new Error('request aborted by deadline');
  };
  try {
    const response = await onRequestPost({
      request: request({ message: 'سلام' }),
      env: { GROQ_API_KEY: 'test-key' }
    });
    assert.equal(response.status, 504);
    assert.equal((await response.json()).error, 'UPSTREAM_TIMEOUT');
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.setTimeout = originalSetTimeout;
    globalThis.clearTimeout = originalClearTimeout;
  }
});

test('marks chat API health, error, and successful responses as non-cacheable', async () => {
  const health = await onRequestGet({ env: {} });
  assert.equal(health.headers.get('cache-control'), 'no-store');

  const unavailable = await onRequestPost({
    request: request({ message: 'سلام' }),
    env: {}
  });
  assert.equal(unavailable.status, 503);
  assert.equal(unavailable.headers.get('cache-control'), 'no-store');

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(
    JSON.stringify({ choices: [{ message: { content: 'پاسخ آزمایشی' } }] }),
    { status: 200 }
  );
  try {
    const success = await onRequestPost({
      request: request({ message: 'سلام' }),
      env: { GROQ_API_KEY: 'test-key' }
    });
    assert.equal(success.status, 200);
    assert.equal(success.headers.get('cache-control'), 'no-store');
  } finally {
    globalThis.fetch = originalFetch;
  }
});



test('returns 504 and cancels comparison peers when a provider times out', async () => {
  const originalFetch = globalThis.fetch;
  const originalSetTimeout = globalThis.setTimeout;
  const originalClearTimeout = globalThis.clearTimeout;
  globalThis.setTimeout = (callback) => {
    callback();
    return 1;
  };
  globalThis.clearTimeout = () => {};
  globalThis.fetch = async (_url, options) => {
    assert.equal(options.signal.aborted, true);
    throw new Error('comparison deadline reached');
  };
  try {
    const response = await onRequestPost({
      request: request({ message: 'مقایسه کن', compare: true }),
      env: { GROQ_API_KEY: 'test-groq', CLAUDE_API_KEY: 'test-claude' }
    });
    assert.equal(response.status, 504);
    assert.equal((await response.json()).error, 'UPSTREAM_TIMEOUT');
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.setTimeout = originalSetTimeout;
    globalThis.clearTimeout = originalClearTimeout;
  }
});

test('aborts remaining comparison provider calls after one provider fails', async () => {
  const originalFetch = globalThis.fetch;
  let siblingAborted = false;
  globalThis.fetch = async (url, options) => {
    if (url.includes('api.groq.com')) return new Response('private provider error', { status: 401 });
    return new Promise((resolve, reject) => {
      if (options.signal.aborted) {
        siblingAborted = true;
        reject(new Error('aborted by comparison coordinator'));
        return;
      }
      options.signal.addEventListener('abort', () => {
        siblingAborted = true;
        reject(new Error('aborted by comparison coordinator'));
      }, { once: true });
    });
  };
  try {
    const response = await onRequestPost({
      request: request({ message: 'مقایسه کن', compare: true }),
      env: { GROQ_API_KEY: 'test-groq', CLAUDE_API_KEY: 'test-claude' }
    });
    assert.equal(response.status, 502);
    assert.equal((await response.json()).error, 'COMPARISON_FAILED');
    assert.equal(siblingAborted, true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test('normalizes upstream network failures without exposing internal error details', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('private-network-diagnostic'); };
  try {
    const response = await onRequestPost({ request: request({ message: 'سلام' }), env: { GROQ_API_KEY: 'test-key' } });
    assert.equal(response.status, 502);
    const body = await response.json();
    assert.equal(body.error, 'UPSTREAM_ERROR');
    assert.equal(JSON.stringify(body).includes('private-network-diagnostic'), false);
  } finally { globalThis.fetch = originalFetch; }
});

test('normalizes malformed upstream JSON without exposing parser details', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response('private-malformed-provider-payload', { status: 200 });
  try {
    const response = await onRequestPost({ request: request({ message: 'سلام' }), env: { GROQ_API_KEY: 'test-key' } });
    assert.equal(response.status, 502);
    const body = await response.json();
    assert.equal(body.error, 'UPSTREAM_ERROR');
    assert.equal(JSON.stringify(body).includes('private-malformed-provider-payload'), false);
  } finally { globalThis.fetch = originalFetch; }
});

test('normalizes empty upstream replies without returning provider payloads', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ choices: [{ message: { content: '   ' } }], internal_debug: 'private-provider-detail' }), { status: 200 });
  try {
    const response = await onRequestPost({ request: request({ message: 'سلام' }), env: { GROQ_API_KEY: 'test-key' } });
    assert.equal(response.status, 502);
    const body = await response.json();
    assert.equal(body.error, 'UPSTREAM_ERROR');
    assert.equal(JSON.stringify(body).includes('private-provider-detail'), false);
  } finally { globalThis.fetch = originalFetch; }
});
