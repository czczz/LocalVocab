/* Shared local data API. Mutations are serialized by the extension service worker. */
(() => {
  'use strict';
  const DEFAULTS = {sourceLang:'en',targetLang:'zh-CN',translationProvider:'google',openaiEndpoint:'https://api.openai.com/v1/chat/completions',openaiModel:'gpt-4o-mini',microsoftRegion:'',libreEndpoint:'https://libretranslate.com/translate',fontSize:24,subtitleColor:'#ffffff',translationColor:'#a7f3d0',subtitleBottom:12,cardTransparency:4,shadowing:false,smartPause:false,replayOnSave:true,replaySeconds:3,autoSlow:false,slowRate:0.75,slowLevels:['C1','C2'],dailyNew:20,reviewLimit:50,dailyGoal:10,cinema:false,hideXray:true,shortcuts:{toggle:'Alt+Shift+K',replay:'Alt+Shift+R',save:'Alt+Shift+S',nextWord:'Alt+Shift+ArrowRight',previousWord:'Alt+Shift+ArrowLeft',resume:'Alt+Shift+P'}};
  const dateKey = (time = Date.now()) => { const d = new Date(time); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
  const emptyState = () => ({version:1,words:[],settings:structuredClone(DEFAULTS),activity:{}});
  const normalize = value => { const s = value && typeof value === 'object' ? value : {}; return {version:1,words:Array.isArray(s.words)?s.words:[],settings:{...structuredClone(DEFAULTS),...s.settings,shortcuts:{...DEFAULTS.shortcuts,...s.settings?.shortcuts}},activity:s.activity && typeof s.activity === 'object'?s.activity:{}}; };
  const escapeHTML = text => String(text ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  async function request(method, args=[]) { const result = await chrome.runtime.sendMessage({type:'pv-data',method,args}); if (!result?.ok) throw new Error(result?.error || '本地数据操作失败'); return result.value; }
  const dueWords = (s,now=Date.now()) => s.words.filter(w=>w.srs?.due!==null && (!w.srs?.due || w.srs.due<=now));
  const api = {DEFAULTS,dateKey,escapeHTML,normalize,emptyState,dueWords};
  for (const method of ['getState','saveSettings','removeWord','updateWord','reviewWord','recordActivity','importState','exportState','addWord','translationStatus','saveTranslationKey','clearTranslationKey']) api[method] = (...args)=>request(method,args);
  globalThis.PV = api;
})();
