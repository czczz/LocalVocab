/* Shared local data API. Mutations are serialized by the extension service worker. */
(() => {
  'use strict';
  const DEFAULTS = {sourceLang:'en',targetLang:'zh-CN',translationProvider:'google',smartSentence:false,openaiEndpoint:'https://api.openai.com/v1/chat/completions',openaiModel:'gpt-4o-mini',microsoftRegion:'',libreEndpoint:'https://libretranslate.com/translate',githubSyncEnabled:false,githubSyncRepo:'',githubSyncBranch:'main',githubSyncPath:'sync/localvocab.json',fontSize:24,subtitleColor:'#ffffff',translationColor:'#a7f3d0',subtitleBottom:12,cardTransparency:4,shadowing:false,smartPause:false,replayOnSave:true,replaySeconds:3,autoSlow:false,slowRate:0.75,slowLevels:['C1','C2'],dailyNew:20,reviewLimit:50,dailyGoal:10,cinema:false,hideXray:true,shortcuts:{toggle:'Alt+Shift+K',replay:'Alt+Shift+R',save:'Alt+Shift+S',nextWord:'Alt+Shift+ArrowRight',previousWord:'Alt+Shift+ArrowLeft',resume:'Alt+Shift+P'}};
  const dateKey = (time = Date.now()) => { const d = new Date(time); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
  const emptyState = () => ({version:1,words:[],settings:structuredClone(DEFAULTS),activity:{},tombstones:{},settingsUpdatedAt:0});
  const normalize = value => {
    const s = value && typeof value === 'object' ? value : {};
    const tombstones={};
    const sourceTombstones=s.tombstones && typeof s.tombstones==='object' && !Array.isArray(s.tombstones)?s.tombstones:{};
    for(const [key,time] of Object.entries(sourceTombstones)){const stamp=Number(time);if(typeof key==='string'&&key.length<=512&&Number.isFinite(stamp)&&stamp>0&&stamp<=9e15)tombstones[key]=stamp;}
    const settingsUpdatedAt=Number(s.settingsUpdatedAt);
    return {version:1,words:Array.isArray(s.words)?s.words:[],settings:{...structuredClone(DEFAULTS),...s.settings,shortcuts:{...DEFAULTS.shortcuts,...s.settings?.shortcuts}},activity:s.activity && typeof s.activity === 'object'?s.activity:{},tombstones,settingsUpdatedAt:Number.isFinite(settingsUpdatedAt)&&settingsUpdatedAt>=0?settingsUpdatedAt:0};
  };
  const escapeHTML = text => String(text ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  async function request(method, args=[]) { const result = await chrome.runtime.sendMessage({type:'pv-data',method,args}); if (!result?.ok) throw new Error(result?.error || '本地数据操作失败'); return result.value; }
  const dueWords = (s,now=Date.now()) => s.words.filter(w=>w.srs?.due!==null && (!w.srs?.due || w.srs.due<=now));
  const api = {DEFAULTS,dateKey,escapeHTML,normalize,emptyState,dueWords};
  for (const method of ['getState','saveSettings','removeWord','updateWord','reviewWord','recordActivity','importState','exportState','addWord','translationStatus','saveTranslationKey','clearTranslationKey','githubSyncStatus','saveGithubToken','clearGithubToken']) api[method] = (...args)=>request(method,args);
  api.syncGitHub = async()=>{const result=await chrome.runtime.sendMessage({type:'githubSync'});if(!result?.ok)throw new Error(result?.error||'GitHub 同步失败');return result.value;};
  globalThis.PV = api;
})();
