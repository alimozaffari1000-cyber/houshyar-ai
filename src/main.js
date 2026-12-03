import './style.css';
import { initAccountPanel } from './account.js';
import { initAuthFlows } from './auth-flows.js';
import { translate as t, getLocale, setLocale, localeOptions } from './i18n.js';
import { initWorkspace } from './workspace.js';
import { classifyLearningTask, recommendLearningMode } from './learning-core.js';
import { attachLearningFeedback } from './learning-ui.js';
import { initDesignStudio } from './design-studio.js';
import { initMarketplace } from './marketplace.js';
import { initTranslationUI } from './translation-ui.js';
import { loadProviderAvailability } from './provider-availability.js';

const app = document.querySelector('#app');
const RESPONSE_MODE_LABELS = {"fa":["سریع","متعادل","تحلیلی عمیق","خلاق"],"en":["Fast","Balanced","Deep reasoning","Creative"],"de":["Schnell","Ausgewogen","Tiefgehend","Kreativ"],"ar":["سريع","متوازن","استدلال عميق","إبداعي"],"tr":["Hızlı","Dengeli","Derin düşünme","Yaratıcı"],"es":["Rápido","Equilibrado","Razonamiento profundo","Creativo"],"fr":["Rapide","Équilibré","Raisonnement approfondi","Créatif"],"ru":["Быстрый","Сбалансированный","Глубокий анализ","Творческий"],"zh":["快速","均衡","深度推理","创意"],"hi":["तेज़","संतुलित","गहन तर्क","रचनात्मक"],"ur":["تیز","متوازن","گہری سوچ","تخلیقی"],"pt":["Rápido","Equilibrado","Raciocínio profundo","Criativo"]};
const COMPARE_LABELS = {"fa":"مقایسه دو مدل (مصرف بیشتر)","en":"Compare two models (higher usage)","de":"Zwei Modelle vergleichen (mehr Verbrauch)","ar":"مقارنة نموذجين (استهلاك أعلى)","tr":"İki modeli karşılaştır (daha fazla kullanım)","es":"Comparar dos modelos (mayor consumo)","fr":"Comparer deux modèles (consommation accrue)","ru":"Сравнить две модели (больше затрат)","zh":"比较两个模型（消耗更多）","hi":"दो मॉडल तुलना करें (अधिक उपयोग)","ur":"دو ماڈلز کا موازنہ (زیادہ استعمال)","pt":"Comparar dois modelos (maior consumo)"};
const GOOGLE_SEARCH_LABELS = { fa: 'جست‌وجوی وب گوگل و نمایش منابع', en: 'Google web search and sources', de: 'Google-Websuche und Quellen', ar: 'بحث الويب من Google والمصادر', tr: 'Google web araması ve kaynaklar', es: 'Búsqueda web de Google y fuentes', fr: 'Recherche Google et sources', ru: 'Поиск Google и источники', zh: 'Google 网页搜索与来源', hi: 'Google वेब खोज और स्रोत', ur: 'گوگل ویب سرچ اور ذرائع', pt: 'Pesquisa Google e fontes' };
const RESPONSE_MODE_TITLES = {"fa":"حالت پاسخ","en":"Response mode","de":"Antwortmodus","ar":"وضع الاستجابة","tr":"Yanıt modu","es":"Modo de respuesta","fr":"Mode de réponse","ru":"Режим ответа","zh":"回答模式","hi":"उत्तर मोड","ur":"جواب کا انداز","pt":"Modo de resposta"};
const state = { messages: [], busy: false, draft: '', mode: 'auto', compare: false, provider: 'auto', webSearch: false, autoSpeak: false, listening: false, deferredInstallPrompt: null, requestController: null };
const DESIGN_STUDIO_LABELS = {fa:'استودیو طراحی',en:'Design Studio',de:'Designstudio',ar:'استوديو التصميم',tr:'Tasarım Stüdyosu',es:'Estudio de diseño',fr:'Studio de design',ru:'Студия дизайна',zh:'设计工作室',hi:'डिज़ाइन स्टूडियो',ur:'ڈیزائن اسٹوڈیو',pt:'Estúdio de design'};
const AUTO_MODE_LABELS = { fa: 'یادگیری خودکار', en: 'Adaptive auto', de: 'Adaptiv automatisch', ar: 'تلقائي متكيف', tr: 'Uyarlanabilir otomatik', es: 'Automático adaptativo', fr: 'Automatique adaptatif', ru: 'Адаптивный авто', zh: '自适应自动', hi: 'अनुकूली ऑटो', ur: 'خودکار موافق', pt: 'Automático adaptativo' };
const NETWORK_LABELS = {
  fa: { online: 'شبکه متصل', offline: 'بدون اتصال شبکه', install: 'نصب هوش‌یار' },
  en: { online: 'Network connected', offline: 'Offline', install: 'Install Houshyar' },
  de: { online: 'Netzwerk verbunden', offline: 'Offline', install: 'Houshyar installieren' },
  ar: { online: 'الشبكة متصلة', offline: 'غير متصل', install: 'تثبيت هوش‌یار' },
  tr: { online: 'Ağ bağlı', offline: 'Çevrimdışı', install: 'Houshyar’ı yükle' },
  es: { online: 'Red conectada', offline: 'Sin conexión', install: 'Instalar Houshyar' },
  fr: { online: 'Réseau connecté', offline: 'Hors ligne', install: 'Installer Houshyar' },
  ru: { online: 'Сеть подключена', offline: 'Нет сети', install: 'Установить Houshyar' },
  zh: { online: '网络已连接', offline: '网络已断开', install: '安装 Houshyar' },
  hi: { online: 'नेटवर्क जुड़ा है', offline: 'ऑफ़लाइन', install: 'Houshyar इंस्टॉल करें' },
  ur: { online: 'نیٹ ورک منسلک ہے', offline: 'آف لائن', install: 'ہوشیار انسٹال کریں' },
  pt: { online: 'Rede conectada', offline: 'Sem conexão', install: 'Instalar Houshyar' }
};
let networkListenersAttached = false;
function updateNetworkStatus() {
  const el = app.querySelector('#network-status');
  if (!el) return;
  const labels = NETWORK_LABELS[getLocale()] || NETWORK_LABELS.en;
  const online = navigator.onLine !== false;
  el.textContent = online ? labels.online : labels.offline;
  el.classList.toggle('offline', !online);
}

const escapeHTML = (value='') => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const scrollChat = () => {
  const chat = app.querySelector('.chat');
  if (!chat) return;
  const prefersReducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  chat.scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth', block: 'end' });
};

function renderAgentReview(review, locale) {
  if (!review || !["completed", "unavailable"].includes(review.status)) return "";
  const labels = {
    fa: { completed: "بازبینی تخصصی تکمیل شد", unavailable: "بازبینی تخصصی در دسترس نبود" },
    en: { completed: "Specialist review completed", unavailable: "Specialist review unavailable" },
    de: { completed: "Fachprüfung abgeschlossen", unavailable: "Fachprüfung nicht verfügbar" },
    ar: { completed: "اكتملت المراجعة المتخصصة", unavailable: "المراجعة المتخصصة غير متاحة" },
    tr: { completed: "Uzman incelemesi tamamlandı", unavailable: "Uzman incelemesi kullanılamıyor" },
    es: { completed: "Revisión especializada completada", unavailable: "Revisión especializada no disponible" },
    fr: { completed: "Vérification spécialisée terminée", unavailable: "Vérification spécialisée indisponible" },
    ru: { completed: "Специализированная проверка завершена", unavailable: "Специализированная проверка недоступна" },
    zh: { completed: "专业复核已完成", unavailable: "专业复核不可用" },
    hi: { completed: "विशेषज्ञ समीक्षा पूरी हुई", unavailable: "विशेषज्ञ समीक्षा उपलब्ध नहीं" },
    ur: { completed: "ماہرین کا جائزہ مکمل ہوا", unavailable: "ماہرین کا جائزہ دستیاب نہیں" },
    pt: { completed: "Revisão especializada concluída", unavailable: "Revisão especializada indisponível" }
  };
  return '<small class="agent-review-label">' + escapeHTML((labels[locale] || labels.en)[review.status]) + '</small>';
}

function renderSources(sources, locale) {
  if (!Array.isArray(sources) || !sources.length) return "";
  const safe = sources.slice(0, 5).map(source => {
    try {
      const url = new URL(source?.url);
      if (!["http:", "https:"].includes(url.protocol)) return null;
      const title = typeof source.title === "string" ? source.title.trim().slice(0, 160) : "";
      return title ? '<li><a href="' + escapeHTML(url.href) + '" target="_blank" rel="noopener noreferrer">' + escapeHTML(title) + '</a></li>' : null;
    } catch { return null; }
  }).filter(Boolean);
  if (!safe.length) return "";
  const heading = GOOGLE_SEARCH_LABELS[locale] || GOOGLE_SEARCH_LABELS.en;
  return '<aside class="source-list"><strong>' + escapeHTML(heading) + '</strong><ul>' + safe.join("") + '</ul></aside>';
}

function setVoiceStatus(message) { const el = app.querySelector('#voice-status'); if (el) el.textContent = message; }
function speakReply(value) {
 if (!window.speechSynthesis || typeof SpeechSynthesisUtterance === 'undefined') { setVoiceStatus('پخش گفتار در این مرورگر پشتیبانی نمی‌شود.'); return; }
 const map={fa:'fa-IR',en:'en-US',de:'de-DE',ar:'ar-SA',tr:'tr-TR',es:'es-ES',fr:'fr-FR',ru:'ru-RU',zh:'zh-CN',hi:'hi-IN',ur:'ur-PK',pt:'pt-PT'}; const locale=getLocale(), u=new SpeechSynthesisUtterance(String(value).slice(0,12000)); u.lang=map[locale]||'fa-IR';
 const v=window.speechSynthesis.getVoices().find(x=>x.lang.toLowerCase()===u.lang.toLowerCase()); if(v)u.voice=v; u.onstart=()=>setVoiceStatus('هوش‌یار در حال صحبت است…'); u.onend=()=>setVoiceStatus('پخش پاسخ تمام شد.'); u.onerror=()=>setVoiceStatus('پخش صدا ناموفق بود.'); window.speechSynthesis.cancel(); window.speechSynthesis.speak(u);
}
function startVoiceInput() {
 const R=window.SpeechRecognition||window.webkitSpeechRecognition; if(!R){setVoiceStatus('تشخیص گفتار در این مرورگر پشتیبانی نمی‌شود؛ از Chrome به‌روز استفاده کنید.');return;} if(state.listening)return;
 const r=new R(), map={fa:'fa-IR',en:'en-US',de:'de-DE',ar:'ar-SA',tr:'tr-TR',es:'es-ES',fr:'fr-FR',ru:'ru-RU',zh:'zh-CN',hi:'hi-IN',ur:'ur-PK',pt:'pt-PT'}; r.lang=map[getLocale()]||'fa-IR';r.continuous=false;r.interimResults=false;state.listening=true;const btn=app.querySelector('#voice-input');btn.disabled=true;btn.textContent='…';setVoiceStatus('در حال شنیدن؛ صحبت کنید…');
 r.onresult=e=>{const value=e.results?.[0]?.[0]?.transcript?.trim(),input=app.querySelector('#prompt');if(value&&input){input.value=[input.value.trim(),value].filter(Boolean).join(' ');state.draft=input.value;input.dispatchEvent(new Event('input',{bubbles:true}));setVoiceStatus('گفتار به متن تبدیل شد؛ برای ارسال دکمه ارسال را بزنید.');}};
 r.onerror=e=>setVoiceStatus(e.error==='not-allowed'?'اجازه میکروفون داده نشد؛ مجوز میکروفون را فعال کنید.':'خطای تشخیص گفتار: '+e.error);r.onend=()=>{state.listening=false;const x=app.querySelector('#voice-input');if(x){x.disabled=false;x.textContent='🎙️';}};try{r.start();}catch{state.listening=false;btn.disabled=false;btn.textContent='🎙️';setVoiceStatus('شروع میکروفون ناموفق بود.');}
}
function render() {
  const locale = getLocale();
  const navLabels = {
    fa:{aria:'منوی اصلی',home:'خانه',chat:'گفت‌وگو',tools:'ابزارها',translate:'مترجم',workspace:'فضای کار',account:'حساب من',studio:'استودیو طراحی',market:'بازارگاه'},
    en:{aria:'Main menu',home:'Home',chat:'Chat',tools:'Tools',translate:'Translator',workspace:'Workspace',account:'My account',studio:'Design Studio',market:'Marketplace'},
    de:{aria:'Hauptmenü',home:'Start',chat:'Chat',tools:'Werkzeuge',translate:'Übersetzer',workspace:'Arbeitsbereich',account:'Konto',studio:'Designstudio',market:'Marktplatz'},
    ar:{aria:'القائمة الرئيسية',home:'الرئيسية',chat:'محادثة',tools:'الأدوات',translate:'المترجم',workspace:'مساحة العمل',account:'حسابي',studio:'استوديو التصميم',market:'السوق'},
    tr:{aria:'Ana menü',home:'Ana sayfa',chat:'Sohbet',tools:'Araçlar',translate:'Çeviri',workspace:'Çalışma alanı',account:'Hesabım',studio:'Tasarım stüdyosu',market:'Pazar'},
    es:{aria:'Menú principal',home:'Inicio',chat:'Chat',tools:'Herramientas',translate:'Traductor',workspace:'Espacio de trabajo',account:'Mi cuenta',studio:'Estudio de diseño',market:'Mercado'},
    fr:{aria:'Menu principal',home:'Accueil',chat:'Discussion',tools:'Outils',translate:'Traducteur',workspace:'Espace de travail',account:'Mon compte',studio:'Studio de design',market:'Marché'},
    ru:{aria:'Главное меню',home:'Главная',chat:'Чат',tools:'Инструменты',translate:'Переводчик',workspace:'Рабочее пространство',account:'Мой аккаунт',studio:'Студия дизайна',market:'Маркетплейс'},
    zh:{aria:'主菜单',home:'首页',chat:'对话',tools:'工具',translate:'翻译',workspace:'工作区',account:'我的账户',studio:'设计工作室',market:'市场'},
    hi:{aria:'मुख्य मेनू',home:'होम',chat:'चैट',tools:'टूल',translate:'अनुवादक',workspace:'वर्कस्पेस',account:'मेरा खाता',studio:'डिज़ाइन स्टूडियो',market:'मार्केटप्लेस'},
    ur:{aria:'مرکزی مینو',home:'ہوم',chat:'گفتگو',tools:'ٹولز',translate:'مترجم',workspace:'ورک اسپیس',account:'میرا اکاؤنٹ',studio:'ڈیزائن اسٹوڈیو',market:'مارکیٹ'},
    pt:{aria:'Menu principal',home:'Início',chat:'Conversa',tools:'Ferramentas',translate:'Tradutor',workspace:'Área de trabalho',account:'Minha conta',studio:'Estúdio de design',market:'Mercado'}
  }[locale] || {aria:'Main menu',home:'Home',chat:'Chat',tools:'Tools',translate:'Translator',workspace:'Workspace',account:'Account',studio:'Design Studio',market:'Marketplace'};
  setLocale(locale);
  app.innerHTML = `
    <header class="top"><div class="brand"><img class="logo" src="/brand/mark.svg" alt="${t('logoAlt',locale)}" width="44" height="44"><div><strong>هوش‌یار</strong><small>${t('subtitle',locale)}</small></div></div><div class="top-actions"><select id="locale-select" class="locale-select" aria-label="${t('localeSelectLabel',locale)}">${localeOptions.map(item=>'<option value="'+item.code+'" '+(item.code===locale?'selected':'')+'>'+item.name+'</option>').join('')}</select><button id="workspace-open" type="button" class="account-open">${t("workspace",locale)}</button><button id="account-open" type="button" class="account-open">${t('account',locale)}</button><span class="status"><i></i> ${t('beta',locale)}</span><span id="network-status" class="network-status" role="status" aria-live="polite"></span>${state.deferredInstallPrompt ? '<button id="install-app" type="button" class="install-app">'+(NETWORK_LABELS[locale] || NETWORK_LABELS.en).install+'</button>' : ''}</div></header>
    <nav class="app-nav" aria-label="${navLabels.aria}">
      <button type="button" class="nav-item" data-nav="home"><span>⌂</span><b>${navLabels.home}</b></button>
      <button type="button" class="nav-item active" data-nav="chat"><span>✧</span><b>${navLabels.chat}</b></button>
      <button type="button" class="nav-item" data-nav="tools"><span>▦</span><b>${navLabels.tools}</b></button>
      <button type="button" class="nav-item" data-nav="translate"><span>文</span><b>${navLabels.translate}</b></button>
      <button type="button" class="nav-item" id="workspace-nav"><span>▤</span><b>${navLabels.workspace}</b></button>
      <button type="button" class="nav-item" id="account-nav"><span>◉</span><b>${navLabels.account}</b></button>
      <span class="nav-spacer"></span>
      <button type="button" class="nav-item nav-special" data-open-design-studio><span>✦</span><b>${navLabels.studio}</b></button>
      <button type="button" class="nav-item nav-special" data-open-marketplace><span>◇</span><b>${navLabels.market}</b></button>
    </nav>
    <nav class="mobile-tabbar" id="mobile-tabbar" aria-label="${navLabels.aria}">
      <button type="button" class="mobile-tab active" data-nav="chat"><span>✧</span><b>${navLabels.chat}</b></button>
      <button type="button" class="mobile-tab" data-nav="tools"><span>▦</span><b>${navLabels.tools}</b></button>
      <button type="button" class="mobile-tab" data-nav="translate"><span>文</span><b>${navLabels.translate}</b></button>
      <button type="button" class="mobile-tab" id="mobile-account"><span>◉</span><b>${navLabels.account}</b></button>
    </nav>
    <main><section class="welcome" id="home-section"><span class="eyebrow">HOUSHYAR AI</span><h1>${t('greeting',locale)}<br><em>${t('help',locale)}</em></h1><p>${t('intro',locale)}</p></section>
    <section class="toolbox" id="tools-section" aria-labelledby="toolbox-title"><div class="toolbox-heading"><h2 id="toolbox-title">${t('toolboxTitle',locale)}</h2><p>${t('toolboxDesc',locale)}</p></div><div class="toolbox-grid">
      <button type="button" data-prompt="${escapeHTML(t('toolResearchPrompt',locale))}"><span>⌕</span><b>${t('toolResearch',locale)}</b></button>
      <button type="button" data-prompt="${escapeHTML(t('toolBusinessPrompt',locale))}"><span>↗</span><b>${t('toolBusiness',locale)}</b></button>
      <button type="button" data-prompt="${escapeHTML(t('toolCodingPrompt',locale))}"><span>{ }</span><b>${t('toolCoding',locale)}</b></button>
      <button type="button" data-prompt="${escapeHTML(t('toolTranslatePrompt',locale))}"><span>文</span><b>${t('toolTranslate',locale)}</b></button>
      <button type="button" data-prompt="${escapeHTML(t('toolImagePrompt',locale))}"><span>✧</span><b>${t('toolImage',locale)}</b></button>
      <button type="button" data-prompt="${escapeHTML(t('toolStudyPrompt',locale))}"><span>◎</span><b>${t('toolStudy',locale)}</b></button>
      <button type="button" data-open-design-studio><span>✦</span><b>${DESIGN_STUDIO_LABELS[locale] || DESIGN_STUDIO_LABELS.en}</b></button>
      <button type="button" data-open-marketplace><span>▦</span><b>${locale === "fa" ? "بازارگاه" : "Marketplace"}</b></button>
    </div></section>
    <section class="suggestions" aria-label="${t('suggestionsLabel',locale)}">
      <button type="button" data-prompt="${escapeHTML(t('promptIdea',locale))}">💡 ${t('idea',locale)} <small>${t('ideaDesc',locale)}</small></button>
      <button type="button" data-prompt="${escapeHTML(t('promptLearning',locale))}">📚 ${t('learning',locale)} <small>${t('learningDesc',locale)}</small></button>
      <button type="button" data-prompt="${escapeHTML(t('promptContent',locale))}">✍️ ${t('content',locale)} <small>${t('contentDesc',locale)}</small></button>
      <button type="button" data-prompt="${escapeHTML(t('promptPlanning',locale))}">🧭 ${t('planning',locale)} <small>${t('planningDesc',locale)}</small></button>
    </section>
    <div class="chat-tools"><label class="auto-speak"><input id="auto-speak" type="checkbox" ${state.autoSpeak ? "checked" : ""}> ${t('autoSpeak',locale)}</label><span>${t('chat',locale)}</span><button id="clear-chat" type="button" ${state.messages.length || state.draft ? '' : 'disabled'}>${t('clear',locale)}</button></div>
    <section class="chat" id="chat-section" aria-live="polite" aria-label="${t('chatMessagesLabel',locale)}">${state.messages.some(m=>String(m?.text||"").trim()) ? state.messages.filter(m=>String(m?.text||"").trim()).map((m,i)=>`<article class="msg ${m.role}"><div class="msg-head"><b>${m.role==='user'?t('you',locale):t('assistant',locale)}</b>${m.agent?'<small class="agent-label"> · '+escapeHTML(m.agent.label)+'</small>':''}${m.role==='assistant'?renderAgentReview(m.agentReview,locale):''}${m.role==='assistant'?'<span class="reply-actions"><button type="button" class="speak-reply" data-index="'+i+'">🔊 پخش</button><button type="button" class="copy-reply" data-index="'+i+'" aria-label="'+t('copy',locale)+'">'+t('copy',locale)+'</button></span>':''}</div><p>${escapeHTML(m.text)}</p>${renderSources(m.sources,locale)}</article>`).join('') : '<div class="chat-empty-state"><div class="empty-mark">✳</div><h2>امروز چه کاری انجام می‌دهیم؟</h2><p>سؤال بپرس، ترجمه کن، ایده بساز یا برای کارت برنامه‌ریزی کن.</p><div class="chat-starters"><button type="button" data-prompt="'+escapeHTML(t('promptIdea',locale))+'">💡 '+escapeHTML(t('idea',locale))+'</button><button type="button" data-prompt="'+escapeHTML(t('promptLearning',locale))+'">📚 '+escapeHTML(t('learning',locale))+'</button><button type="button" data-prompt="'+escapeHTML(t('promptPlanning',locale))+'">🧭 '+escapeHTML(t('planning',locale))+'</button></div></div>'}${state.busy?'<article class="msg assistant" role="status"><b>'+t('assistant',locale)+'</b><p>'+t('thinking',locale)+'</p></article>':''}</section>
    <details class="chat-settings"><summary>تنظیمات پاسخ و مدل</summary><div class="mode-control"><label for="ai-provider">موتور هوش مصنوعی</label><select id="ai-provider" aria-label="AI provider"><option value="auto" ${state.provider==='auto'?'selected':''}>انتخاب خودکار</option><option value="groq" ${state.provider==='groq'?'selected':''}>Groq</option><option value="anthropic" ${state.provider==='anthropic'?'selected':''}>Claude (Anthropic)</option><option value="google" ${state.provider==='google'?'selected':''}>Google Gemini</option><option value="deepseek" ${state.provider==='deepseek'?'selected':''}>DeepSeek</option><option value="openrouter" ${state.provider==='openrouter'?'selected':''}>OpenRouter (چندمدلی)</option><option value="cloudflare_ai" ${state.provider==='cloudflare_ai'?'selected':''}>Cloudflare AI (سهمیه رایگان)</option><option value="houshyar_local" ${state.provider==='houshyar_local'?'selected':''}>مدل اختصاصی هوش‌یار</option></select><label class="compare-toggle"><input id="compare-models" type="checkbox" ${state.compare ? "checked" : ""} ${state.webSearch || state.provider === "cloudflare_ai" || state.provider === "houshyar_local" || state.provider === "openrouter" ? "disabled" : ""}> ${COMPARE_LABELS[locale] || COMPARE_LABELS.en}</label><label class="web-search-toggle"><input id="google-web-search" type="checkbox" ${state.webSearch ? "checked" : ""} ${state.provider === "google" ? "" : "disabled"}> ${GOOGLE_SEARCH_LABELS[locale] || GOOGLE_SEARCH_LABELS.en}</label><label for="response-mode">${RESPONSE_MODE_TITLES[locale] || "Response mode"}</label><select id="response-mode" aria-label="Response mode">${["auto","fast","balanced","deep","creative"].map((mode,i)=>'<option value="'+mode+'" '+(state.mode===mode?'selected':'')+'>'+(mode === 'auto' ? (AUTO_MODE_LABELS[locale] || AUTO_MODE_LABELS.en) : RESPONSE_MODE_LABELS[locale][i-1])+'</option>').join('')}</select></div></details>\n    <div id="voice-status" class="voice-status" role="status" aria-live="polite">برای گفتار، دکمه میکروفون را بزنید.</div><form id="chat-form"><input id="file-attach-input" type="file" accept=".txt,.md,.csv,.json,.log" hidden><button id="attach-file" type="button" class="attach-file" aria-label="پیوست فایل متنی">＋</button><button id="stop-response" type="button" class="stop-response" ${state.busy ? "" : "hidden"}>■ توقف</button><button id="voice-input" type="button" class="voice-input" aria-label="گفتار به متن">🎙️</button><textarea id="prompt" aria-label="${t('messageInputLabel',locale)}" rows="1" maxlength="6000" placeholder="${t('placeholder',locale)}" required>${escapeHTML(state.draft)}</textarea><button id="send" type="submit" ${state.busy?'disabled':''}>${t('send',locale)}</button></form>
    <p class="input-hint">${t('hint',locale)}</p>
    <p class="notice">${t('notice',locale)}</p></main>
    <footer>
      <p>${t('footer',locale)}</p>
      <nav class="community-feedback" aria-label="بازخورد کاربران">
        <a href="https://github.com/alimozaffari1000-cyber/houshyar-ai/issues/new?template=bug_report.yml" target="_blank" rel="noopener noreferrer">گزارش مشکل</a>
        <a href="https://github.com/alimozaffari1000-cyber/houshyar-ai/issues/new?template=feature_request.yml" target="_blank" rel="noopener noreferrer">پیشنهاد قابلیت</a>
      </nav>
    </footer>`;
  // ChatGPT-style navigation shell and locally stored conversation history.
  const historyKey = 'houshyar-chat-history-v1';
  const readSavedChats = () => { try { const value = JSON.parse(localStorage.getItem(historyKey) || '[]'); return Array.isArray(value) ? value.slice(0,40) : []; } catch { return []; } };
  const saveCurrentChat = () => {
    if (!state.messages.length) return;
    const chats = readSavedChats();
    const id = state.activeChatId || (state.activeChatId = (crypto.randomUUID?.() || String(Date.now())));
    const first = state.messages.find(m => m.role === 'user')?.text || 'گفت‌وگوی جدید';
    const item = { id, title: String(first).slice(0,64), updatedAt: Date.now(), messages: state.messages.slice(-40) };
    const next = [item, ...chats.filter(chat => chat.id !== id)].slice(0,40);
    try { localStorage.setItem(historyKey, JSON.stringify(next)); } catch { /* Storage may be unavailable or full. */ }
    renderHistory();
  };
  const renderHistory = (filter = '') => {
    const list = app.querySelector('#conversation-history');
    if (!list) return;
    const chats = readSavedChats().filter(chat => String(chat.title || '').toLocaleLowerCase().includes(filter.toLocaleLowerCase()));
    list.innerHTML = chats.length ? chats.map(chat => '<button type="button" class="history-item '+(chat.id===state.activeChatId?'selected':'')+'" data-chat-id="'+escapeHTML(chat.id)+'"><span class="history-item-title">'+escapeHTML(chat.title || 'گفت‌وگوی جدید')+'</span><span class="history-item-date">'+new Date(chat.updatedAt || Date.now()).toLocaleDateString(getLocale()==='fa'?'fa-IR':'en-US')+'</span></button>').join('') : '<p class="history-empty">گفت‌وگویی پیدا نشد.</p>';
    list.querySelectorAll('[data-chat-id]').forEach(button => button.addEventListener('click', () => {
      const chat = readSavedChats().find(item => item.id === button.dataset.chatId);
      if (!chat) return;
      state.activeChatId = chat.id; state.messages = Array.isArray(chat.messages) ? chat.messages : []; state.draft = '';
      render(); scrollChat(); app.querySelector('#history-sidebar')?.classList.remove('open');
    }));
  };
  const topbar = app.querySelector('.top');
  if (topbar && !topbar.querySelector('#sidebar-toggle')) {
    const toggle = document.createElement('button'); toggle.id='sidebar-toggle'; toggle.type='button'; toggle.className='sidebar-toggle'; toggle.setAttribute('aria-label','باز کردن منو'); toggle.textContent='☰'; topbar.prepend(toggle);
    toggle.addEventListener('click', () => app.querySelector('#history-sidebar')?.classList.toggle('open'));
  }
  if (!app.querySelector('#history-sidebar')) {
    topbar?.insertAdjacentHTML('afterend', '<aside id="history-sidebar" class="history-sidebar" aria-label="تاریخچه گفتگو"><div class="sidebar-actions"><button type="button" id="new-chat" class="new-chat-button"><span>＋</span> گفت‌وگوی جدید</button><button type="button" id="search-history-toggle" class="history-search-button"><span>⌕</span> جست‌وجو در گفتگوها</button></div><div class="history-section-label">امروز و گذشته</div><div id="conversation-history" class="conversation-history"></div><div class="sidebar-bottom"><span class="sidebar-avatar">ه</span><span><b>هوش‌یار</b><small>دستیار هوشمند</small></span></div></aside><div class="sidebar-backdrop" id="sidebar-backdrop"></div>');
    renderHistory();
    app.querySelector('#new-chat')?.addEventListener('click', () => { saveCurrentChat(); state.messages=[]; state.draft=''; state.activeChatId=null; render(); app.querySelector('#prompt')?.focus(); app.querySelector('#history-sidebar')?.classList.remove('open'); });
    app.querySelector('#search-history-toggle')?.addEventListener('click', () => {
      const old=app.querySelector('#history-search-input');
      if (old) { old.remove(); renderHistory(); return; }
      const input=document.createElement('input'); input.id='history-search-input'; input.type='search'; input.placeholder='جست‌وجوی گفتگوها'; input.className='history-search-input';
      app.querySelector('.sidebar-actions')?.append(input); input.focus(); input.addEventListener('input',()=>renderHistory(input.value));
    });
    app.querySelector('#sidebar-backdrop')?.addEventListener('click',()=>app.querySelector('#history-sidebar')?.classList.remove('open'));
  }
  renderHistory();
  initTranslationUI(app);
  void loadProviderAvailability(app.querySelector('#ai-provider'));
  updateNetworkStatus();
  if (!networkListenersAttached) {
    window.addEventListener('online', updateNetworkStatus);
    window.addEventListener('offline', updateNetworkStatus);
    networkListenersAttached = true;
  }
  const installButton = app.querySelector('#install-app');
  if (installButton) installButton.addEventListener('click', async () => {
    const promptEvent = state.deferredInstallPrompt;
    if (!promptEvent) return;
    promptEvent.prompt();
    try { await promptEvent.userChoice; } catch { /* Browser controls the install prompt. */ }
    state.deferredInstallPrompt = null;
    render();
  });
  attachLearningFeedback(app.querySelector('.chat'), state.messages, locale);
  app.querySelectorAll('.chat .msg').forEach((article,index)=>{
    const message=state.messages[index]; if(!message)return;
    const actions=article.querySelector('.msg-head'); if(!actions)return;
    if(message.role==='user'){
      const edit=document.createElement('button');edit.type='button';edit.className='edit-message';edit.textContent='ویرایش';edit.addEventListener('click',()=>{
        if(state.busy)return;state.messages=state.messages.slice(0,index);state.draft=message.text||'';render();app.querySelector('#prompt')?.focus();
      });actions.append(edit);
    } else if(index===state.messages.length-1){
      const regen=document.createElement('button');regen.type='button';regen.className='regenerate-reply';regen.textContent='↻ پاسخ دوباره';regen.addEventListener('click',()=>{
        if(state.busy)return;state.messages=state.messages.slice(0,index);const last=state.messages.filter(m=>m.role==='user').at(-1);if(!last)return;
        state.draft=last.text;render();app.querySelector('#chat-form')?.requestSubmit();
      });actions.append(regen);
    }
  });

  initDesignStudio(app, { locale });
  initMarketplace(app, { locale });
  app.querySelector('#locale-select').addEventListener('change', event => { setLocale(event.target.value); render(); });
  const mainView = app.querySelector('main');
  if (mainView) mainView.dataset.view = 'chat';
  app.querySelectorAll('[data-nav]').forEach(button => button.addEventListener('click', () => {
    const requested = button.dataset.nav;
    const view = requested === 'home' ? 'chat' : requested;
    if (mainView && ['chat','tools','translate'].includes(view)) mainView.dataset.view = view;
    app.querySelectorAll('.nav-item,.mobile-tab').forEach(item => item.classList.toggle('active', item.dataset.nav === requested));
    if (view === 'chat') app.querySelector('#prompt')?.focus({ preventScroll: true });
  }));
  app.querySelector('#mobile-account').addEventListener('click', () => {
    app.querySelectorAll('.mobile-tab').forEach(item => item.classList.toggle('active', item.id === 'mobile-account'));
  });
  app.querySelector('#workspace-nav').addEventListener('click', () => app.querySelector('#workspace-open')?.click());
  // The mobile tab bar intentionally has no workspace button; keep this optional.
  app.querySelector('#mobile-account').addEventListener('click', () => app.querySelector('#account-open')?.click());
  app.querySelector('#account-nav').addEventListener('click', () => app.querySelector('#account-open')?.click());
  initAccountPanel(app);
  initAuthFlows(app);
  initWorkspace(app, { getMessages: () => state.messages, onLoadConversation: messages => { state.messages = Array.isArray(messages) ? messages.filter(m => m && ['user','assistant'].includes(m.role)).slice(-50).map(m => ({ role: m.role, text: String(m.text || '').slice(0,12000) })) : []; state.draft = ''; render(); scrollChat(); }, onUsePrompt: value => { state.draft = value; render(); const input = app.querySelector('#prompt'); input.focus(); input.setSelectionRange(input.value.length,input.value.length); } });
  app.querySelectorAll('[data-prompt]').forEach(b=>b.addEventListener('click',()=>{const input=app.querySelector('#prompt');state.draft=b.dataset.prompt;input.value=state.draft;input.focus();}));
  const prompt=app.querySelector('#prompt');
  const resize=()=>{prompt.style.height='auto';prompt.style.height=Math.min(prompt.scrollHeight,160)+'px';};
  prompt.addEventListener('input',()=>{state.draft=prompt.value;resize();});
  prompt.addEventListener('keydown',event=>{if(event.key==='Enter'&&!event.shiftKey&&!event.isComposing){event.preventDefault();app.querySelector('#chat-form').requestSubmit();}});
  resize();
  app.querySelector('#response-mode').addEventListener('change', event => { state.mode = ['auto','fast','balanced','deep','creative'].includes(event.target.value) ? event.target.value : 'auto'; });
  app.querySelector('#compare-models').addEventListener('change', event => { state.compare = event.target.checked === true; });
  app.querySelector('#ai-provider').addEventListener('change', event => { state.provider = ['auto','groq','anthropic','google','deepseek','openrouter','cloudflare_ai','houshyar_local'].includes(event.target.value) ? event.target.value : 'auto'; if (state.provider !== 'google') state.webSearch = false; if (state.provider === 'cloudflare_ai' || state.provider === 'houshyar_local' || state.provider === 'openrouter') state.compare = false; render(); });
  app.querySelector('#google-web-search').addEventListener('change', event => { state.webSearch = event.target.checked === true && state.provider === 'google'; if (state.webSearch) state.compare = false; render(); });
  app.querySelector('#chat-form').addEventListener('submit',submitMessage);
  app.querySelector('#stop-response')?.addEventListener('click',()=>state.requestController?.abort());
  const attachmentInput=app.querySelector('#file-attach-input');
  app.querySelector('#attach-file')?.addEventListener('click',()=>attachmentInput?.click());
  attachmentInput?.addEventListener('change',async()=>{
    const file=attachmentInput.files?.[0];if(!file)return;
    if(file.size>150000){setVoiceStatus('حجم فایل باید کمتر از ۱۵۰ کیلوبایت باشد.');attachmentInput.value='';return;}
    if(!/\.(txt|md|csv|json|log)$/i.test(file.name)){setVoiceStatus('فرمت مجاز: TXT، MD، CSV، JSON و LOG');attachmentInput.value='';return;}
    try{
      const content=await file.text();if(content.indexOf(String.fromCharCode(0))!==-1)throw new Error('فایل باید متن ساده باشد.');
      const prompt=app.querySelector('#prompt');
      prompt.value=(prompt.value+'\\n\\n[فایل پیوست: '+file.name+']\\n'+content.slice(0,4000)).slice(0,6000);
      state.draft=prompt.value;prompt.dispatchEvent(new Event('input',{bubbles:true}));
      setVoiceStatus('متن فایل به پیام اضافه شد؛ آن را بررسی و سپس ارسال کنید.');
    }catch(error){setVoiceStatus(error.message||'خواندن فایل ناموفق بود.');}
    attachmentInput.value='';
  });

  app.querySelector('#auto-speak').addEventListener('change', event => { state.autoSpeak = event.target.checked; });
  app.querySelectorAll('.speak-reply').forEach(button => button.addEventListener('click', () => { const reply = state.messages[Number(button.dataset.index)]?.text; if (reply) speakReply(reply); }));
  app.querySelector('#voice-input').addEventListener('click', startVoiceInput);
  app.querySelector('#clear-chat').addEventListener('click',()=>{if(state.busy)return;state.messages=[];state.draft='';render();});
  app.querySelectorAll('.copy-reply').forEach(button=>button.addEventListener('click',async()=>{const reply=state.messages[Number(button.dataset.index)]?.text;if(!reply)return;try{await navigator.clipboard.writeText(reply);button.textContent=t('copyDone',getLocale());}catch{button.textContent=t('copyFailed',getLocale());}}));
}

function saveChatAfterResponse() {
  try {
    if (!state.messages.length) return;
    const key='houshyar-chat-history-v1';
    const chats=JSON.parse(localStorage.getItem(key)||'[]');
    const id=state.activeChatId || (state.activeChatId=crypto.randomUUID?.() || String(Date.now()));
    const title=String(state.messages.find(m=>m.role==='user')?.text || 'گفت‌وگوی جدید').slice(0,64);
    localStorage.setItem(key,JSON.stringify([{id,title,updatedAt:Date.now(),messages:state.messages.slice(-40)},...chats.filter(c=>c.id!==id)].slice(0,40)));
  } catch { /* Conversation still works if local storage is unavailable. */ }
}

async function submitMessage(event) {
  event.preventDefault();
  const input=app.querySelector('#prompt'); const text=input.value.trim();
  if(!text || state.busy) return;
  state.draft='';
  const learningMode = state.mode === 'auto' ? recommendLearningMode(text) : state.mode;
  if (!state.activeChatId) state.activeChatId = crypto.randomUUID?.() || String(Date.now());
    state.messages.push({role:'user',text});
  state.busy=true; state.requestController=new AbortController(); render(); scrollChat();
  try {
    const response=await fetch('/api/chat',{method:'POST',signal:state.requestController.signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({message:text,history:state.messages.slice(-11),mode:learningMode,compare:state.compare,provider:state.provider,webSearch:state.webSearch})});
    const data=await response.json().catch(()=>({}));
    if(!response.ok) {
      const errorKeys={AI_NOT_CONFIGURED:'errorAiNotConfigured',BODY_TOO_LARGE:'errorBodyTooLarge',MESSAGE_TOO_LONG:'errorMessageTooLong',UPSTREAM_TIMEOUT:'errorUpstreamTimeout',UPSTREAM_ERROR:'errorUpstreamUnavailable',UPSTREAM_UNAVAILABLE:'errorUpstreamUnavailable',COMPARE_NOT_CONFIGURED:'errorAiNotConfigured',PROVIDER_NOT_CONFIGURED:'errorAiNotConfigured',COMPARISON_FAILED:'errorUpstreamUnavailable'};
      throw new Error(t(errorKeys[data.error] || 'errorGeneric',getLocale()));
    }
    state.messages.push({role:'assistant',text:data.reply || 'پاسخ خالی از سرویس دریافت شد.',agent:data.agent || null,agentReview:data.agentReview || null,provider:data.provider || null,sources:Array.isArray(data.sources)?data.sources:[],responseId:crypto.randomUUID(),category:data.agent?.id || classifyLearningTask(text),mode:learningMode});
    if(state.autoSpeak)speakReply(data.reply || 'پاسخ خالی از سرویس دریافت شد.');
  } catch(error) {
    if(error.name==='AbortError') state.messages.push({role:'assistant',text:'پاسخ متوقف شد.'});
    else if(error instanceof TypeError) state.messages.push({role:'assistant',text:t('errorGeneric',getLocale())});
    else state.messages.push({role:'assistant',text:error.message || t('errorGeneric',getLocale())});
  } finally { state.busy=false; state.requestController=null; saveChatAfterResponse(); render(); scrollChat(); }
}

window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  state.deferredInstallPrompt = event;
  render();
});
window.addEventListener('appinstalled', () => {
  state.deferredInstallPrompt = null;
  render();
});

// Register the installable app shell. API requests are deliberately never cached.
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {
      // The site remains fully usable when service workers are unavailable.
    });
  });
}

render();
