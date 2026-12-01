import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('صفحه اصلی و ورودی برنامه وجود دارند', async () => {
  const html=await readFile(new URL('../index.html',import.meta.url),'utf8');
  const js=await readFile(new URL('../src/main.js',import.meta.url),'utf8');
  assert.match(html,/id="app"/);
  assert.match(html,/type="module"/);
  assert.match(js,/function render/);
  assert.match(js,/chat-form/);
});
test('ورودی کاربر قبل از نمایش escape می‌شود', async () => {
  const js=await readFile(new URL('../src/main.js',import.meta.url),'utf8');
  assert.match(js,/escapeHTML/);
  assert.match(js,/replace\(\/\[&<>"'\]/);
});

test('پیش‌نویس پیام هنگام انتظار برای پاسخ حفظ می‌شود', async () => {
  const js=await readFile(new URL('../src/main.js',import.meta.url),'utf8');
  assert.ok(js.includes("draft: ''"));
  assert.ok(js.includes('${escapeHTML(state.draft)}'));
  assert.ok(js.includes("prompt.addEventListener('input',()=>{state.draft=prompt.value;resize();});"));
  const clearDraftIndex = js.indexOf("state.draft='';");
  const chooseModeIndex = js.indexOf("const learningMode = state.mode === 'auto' ? recommendLearningMode(text) : state.mode;");
  const pushMessageIndex = js.indexOf("state.messages.push({role:'user',text});");
  assert.ok(clearDraftIndex >= 0 && chooseModeIndex > clearDraftIndex && pushMessageIndex > chooseModeIndex);
});


test('scrolling chat respects the reduced-motion accessibility preference', async () => {
  const js=await readFile(new URL('../src/main.js',import.meta.url),'utf8');
  assert.match(js,/prefers-reduced-motion/);
  assert.match(js,/behavior: prefersReducedMotion \? 'auto' : 'smooth'/);
  assert.ok(js.includes('scrollChat();'));
});

test('سند اصلی زبان فارسی و جهت راست‌به‌چپ را اعلام می‌کند', async () => {
  const html=await readFile(new URL('../index.html',import.meta.url),'utf8');
  const htmlTag=html.split('\n').find(line=>line.includes('<html')) || '';
  assert.ok(htmlTag.includes('lang="fa"'));
  assert.ok(htmlTag.includes('dir="rtl"'));
});


test('workspace is connected to the home screen and keeps saved data local', async () => {
 const js=await readFile(new URL('../src/workspace.js',import.meta.url),'utf8');
 const main=await readFile(new URL('../src/main.js',import.meta.url),'utf8');
 assert.match(main,/initWorkspace/);
 assert.match(main,/workspace-open/);
 assert.match(js,/houshyar\.workspace\.history\.v1/);
 assert.match(js,/houshyar\.workspace\.projects\.v1/);
 assert.match(js,/localStorage/);
 assert.match(js,/workspaceSaveChat/);
});


test('workspace module is wired to the home screen and stores user data locally', async () => {
 const js=await readFile(new URL('../src/workspace.js',import.meta.url),'utf8');
 const main=await readFile(new URL('../src/main.js',import.meta.url),'utf8');
 assert.match(main,/initWorkspace/);
 assert.match(main,/workspace-open/);
 assert.match(js,/houshyar\.workspace\.history\.v1/);
 assert.match(js,/houshyar\.workspace\.projects\.v1/);
 assert.match(js,/localStorage/);
 assert.match(js,/workspaceSaveChat/);
});


test('response profile selector is wired to the chat request', async () => {
 const js=await readFile(new URL('../src/main.js',import.meta.url),'utf8');
 const api=await readFile(new URL('../functions/api/chat.js',import.meta.url),'utf8');
 assert.match(js,/id="response-mode"/); assert.match(js,/mode:learningMode/);
 assert.match(js,/state\.mode === 'auto'/);
 assert.match(api,/GROQ_MODEL_FAST/); assert.match(api,/GROQ_MODEL_DEEP/); assert.match(api,/GROQ_MODEL_CREATIVE/);
});


test('two-model comparison option is wired to the chat API', async () => {
 const js=await readFile(new URL('../src/main.js',import.meta.url),'utf8');
 const api=await readFile(new URL('../functions/api/chat.js',import.meta.url),'utf8');
 assert.match(js,/id="compare-models"/); assert.match(js,/compare:state\.compare/);
 assert.match(api,/GROQ_MODEL_COMPARE_A/); assert.match(api,/GROQ_MODEL_COMPARE_B/);
});


test('adaptive learning core uses explicit feedback and recommends a mode only after sufficient evidence', async () => {
 const learning=await import('../src/learning-core.js');
 const values=new Map();
 const storage={getItem:key=>values.get(key)||null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)};
 assert.equal(learning.classifyLearningTask('این کد JavaScript را debug کن'),'developer');
 assert.equal(learning.recommendLearningMode('کد JavaScript را debug کن',storage),'balanced');
 for(let i=0;i<2;i++) assert.equal(learning.recordLearningFeedback({responseId:'deep-'+i,category:'developer',mode:'deep',rating:1},storage),true);
 // Two samples are not enough to cross the three-feedback minimum.
 assert.equal(learning.recommendLearningMode('کد JavaScript را debug کن',storage),'balanced');
 assert.equal(learning.recordLearningFeedback({responseId:'fast-1',category:'developer',mode:'fast',rating:0},storage),true);
 // At three total samples, the mode with at least two samples and the better rate wins.
 assert.equal(learning.recommendLearningMode('کد JavaScript را debug کن',storage),'deep');
 assert.equal(learning.getLearningStats('developer',storage).positive,2);
 assert.equal(learning.recordLearningFeedback({responseId:'bad id',category:'developer',mode:'deep',rating:1},storage),false);
 assert.equal(learning.clearLearningFeedback(storage),true);
 assert.equal(learning.getLearningStats('developer',storage).total,0);
});

test('adaptive mode and explicit response feedback are connected to the chat UI', async () => {
 const js=await readFile(new URL('../src/main.js',import.meta.url),'utf8');
 const ui=await readFile(new URL('../src/learning-ui.js',import.meta.url),'utf8');
 assert.match(js,/recommendLearningMode/);
 assert.match(js,/mode === 'auto'/);
 assert.match(js,/attachLearningFeedback/);
 assert.match(ui,/recordLearningFeedback/);
 assert.match(ui,/Helpful/);
});


test('Google Search grounding is limited to Gemini and renders sanitized source links', async () => {
 const js=await readFile(new URL('../src/main.js',import.meta.url),'utf8');
 const api=await readFile(new URL('../functions/api/chat.js',import.meta.url),'utf8');
 const providers=await readFile(new URL('../functions/api/_lib/model-providers.js',import.meta.url),'utf8');
 assert.match(js,/id="google-web-search"/);
 assert.match(js,/state\.provider === "google"/);
 assert.match(js,/webSearch:state\.webSearch/);
 assert.match(js,/renderSources\(m\.sources,locale\)/);
 assert.match(js,/rel="noopener noreferrer"/);
 assert.match(api,/body\.webSearch === true && providerChoice\.provider === "google"/);
 assert.match(providers,/google_search: \{\}/);
 assert.match(providers,/groundingMetadata/);
 assert.match(providers,/startsWith\("https:\/\/"\)/);
});


test('mobile navigation initialization never binds events to a missing workspace tab', async () => {
  const js = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.match(js, /id="mobile-tabbar"/);
  assert.doesNotMatch(js, /app\.querySelector\(['"]#mobile-workspace['"]\)\.addEventListener/);
  assert.match(js, /id="mobile-account"/);
});


test('mobile chat composer keeps a readable 16px input size on small screens', async () => {
  const css = await readFile(new URL('../src/style.css', import.meta.url), 'utf8');
  assert.ok(css.includes('main[data-view="chat"] #chat-form textarea{min-height:52px!important;font-size:16px!important}'));
});


test('chat UI hides raw browser network errors behind the localized generic message', async () => {
 const js=await readFile(new URL('../src/main.js',import.meta.url),'utf8');
 assert.match(js,/else if\(error instanceof TypeError\) state\.messages\.push\(\{role:'assistant',text:t\('errorGeneric',getLocale\(\)\)\}\)/);
});


test('comparison timeout and provider failures have localized chat feedback', async () => {
 const main = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');
 const i18n = await import('../src/i18n.js');
 assert.match(main, /UPSTREAM_TIMEOUT:'errorUpstreamTimeout'/);
 assert.match(main, /COMPARISON_FAILED:'errorUpstreamUnavailable'/);
 for (const locale of ['fa','en','de','ar','tr','es','fr','ru','zh','hi','ur','pt']) {
  assert.notEqual(i18n.translate('errorUpstreamTimeout', locale), 'errorUpstreamTimeout', locale);
  assert.notEqual(i18n.translate('errorUpstreamUnavailable', locale), 'errorUpstreamUnavailable', locale);
 }
});
