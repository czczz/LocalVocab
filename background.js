importScripts('shared.js');
importScripts('cefr-data.js');
'use strict';
const STORAGE_KEY = 'localvocab';
const TRANSLATION_SECRET_KEY = 'localvocabTranslationKeys';
const LEGACY_TRANSLATION_SECRET_KEY = 'localvocabTranslationKey';
const TRANSLATION_PROVIDERS = ['google','deepseek','openai','microsoft','deepl','libre'];
const SECRET_PROVIDERS = ['deepseek','openai','microsoft','deepl','libre'];
const GITHUB_TOKEN_KEY = 'localvocabGithubSyncToken';
const GITHUB_META_KEY = 'localvocabGithubSyncMeta';
const GITHUB_SETTING_KEYS = ['githubSyncEnabled','githubSyncRepo','githubSyncBranch','githubSyncPath'];
const DAY = 86400000;
let mutationQueue = Promise.resolve();
const bounded = (v,min,max,fallback) => Number.isFinite(Number(v)) ? Math.max(min,Math.min(max,Number(v))) : fallback;
const str = (v,max=10000) => typeof v === 'string' ? v.slice(0,max) : '';
const safeUrl = value => {try {const u=new URL(value);return ['https:','http:'].includes(u.protocol)?u.href:'';}catch{return '';}};
const httpsUrl = value => {try {const u=new URL(value);return u.protocol==='https:' && !u.username && !u.password && u.href.length<=2048 ? u.href : '';}catch{return '';}};
const githubRepoPattern = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const githubBranchPattern = /^(?![-/])[A-Za-z0-9._/-]{1,255}$/;
function githubPath(value){const path=str(value,500).trim().replace(/^\.\/+/,'').replace(/^\/+/,'');if(!path||path.includes('\\')||path.split('/').some(segment=>!segment||segment==='..'))return '';return path;}
function wordKey(word){return `${word.language||'en'}:${String(word.text||'').toLocaleLowerCase()}`;}
function wordTimestamp(word){return Number(word.updatedAt)||Number(word.srs?.lastReview)||Number(word.createdAt)||0;}
function stripGithubSettings(settings){const result={...(settings||{})};for(const key of GITHUB_SETTING_KEYS)delete result[key];return result;}
function cleanWord(input) {
  if (!input || typeof input !== 'object' || !str(input.text,200).trim()) throw new Error('词条缺少有效文本');
  const s = input.srs || {};
  return {id:str(input.id,100)||crypto.randomUUID(),text:str(input.text,200).trim(),translation:str(input.translation,4000),phonetic:str(input.phonetic,200),level:['A1','A2','B1','B2','C1','C2'].includes(input.level)?input.level:'',synonyms:Array.isArray(input.synonyms)?input.synonyms.slice(0,12).map(x=>str(x,100)):[],type:['word','idiom','phrasal','collocation'].includes(input.type)?input.type:'word',sentence:str(input.sentence),url:safeUrl(input.url),videoTitle:str(input.videoTitle,300).trim(),time:bounded(input.time,0,1e8,0),language:str(input.language,30)||'en',createdAt:bounded(input.createdAt,0,9e15,Date.now()),updatedAt:bounded(input.updatedAt,0,9e15,0),tags:Array.isArray(input.tags)?input.tags.slice(0,30).map(x=>str(x,80)):[],difficult:!!input.difficult,srs:{due:s.due===null?null:bounded(s.due,0,9e15,Date.now()),interval:bounded(s.interval,0,36500,0),ease:bounded(s.ease,1.3,3.5,2.5),repetitions:bounded(s.repetitions,0,1e6,0),lapses:bounded(s.lapses,0,1e6,0),lastReview:bounded(s.lastReview,0,9e15,0)}};
}
function cleanSettings(patch,old) {
  if(!patch || typeof patch!=='object') throw new Error('设置格式无效');
  const result={...old};
  for (const k of ['sourceLang','targetLang']) if (typeof patch[k]==='string' && /^[a-zA-Z-]{2,15}$/.test(patch[k])) result[k]=patch[k];
  if(typeof patch.translationProvider==='string' && TRANSLATION_PROVIDERS.includes(patch.translationProvider)) result.translationProvider=patch.translationProvider;
  if(typeof patch.openaiEndpoint==='string'){const value=httpsUrl(patch.openaiEndpoint);if(value)result.openaiEndpoint=value;}
  if(typeof patch.openaiModel==='string'){const value=patch.openaiModel.trim().slice(0,120);if(value)result.openaiModel=value;}
  if(typeof patch.microsoftRegion==='string' && /^[a-zA-Z0-9-]{0,64}$/.test(patch.microsoftRegion.trim()))result.microsoftRegion=patch.microsoftRegion.trim();
  if(typeof patch.libreEndpoint==='string'){const value=httpsUrl(patch.libreEndpoint);if(value)result.libreEndpoint=value;}
  if('githubSyncEnabled' in patch)result.githubSyncEnabled=!!patch.githubSyncEnabled;
  if(typeof patch.githubSyncRepo==='string'){const value=patch.githubSyncRepo.trim();if(!value||githubRepoPattern.test(value))result.githubSyncRepo=value;}
  if(typeof patch.githubSyncBranch==='string'){const value=patch.githubSyncBranch.trim();if(githubBranchPattern.test(value)&&!value.includes('..'))result.githubSyncBranch=value;}
  if(typeof patch.githubSyncPath==='string'){const value=githubPath(patch.githubSyncPath);if(value)result.githubSyncPath=value;}
  for (const k of ['shadowing','smartPause','replayOnSave','autoSlow','cinema','hideXray','smartSentence']) if(k in patch) result[k]=!!patch[k];
  for (const [k,min,max] of [['fontSize',12,64],['subtitleBottom',0,70],['cardTransparency',0,100],['replaySeconds',2,8],['slowRate',.5,.9],['dailyNew',0,500],['reviewLimit',1,1000],['dailyGoal',1,1000]]) if(k in patch) result[k]=bounded(patch[k],min,max,old[k]);
  for (const k of ['subtitleColor','translationColor']) if(/^#[a-f\d]{6}$/i.test(patch[k]||'')) result[k]=patch[k];
  if ('toolbarPosition' in patch) {
    const p = patch.toolbarPosition;
    if (p === null) result.toolbarPosition = null;
    else if (p && typeof p.x === 'number' && Number.isFinite(p.x) && typeof p.y === 'number' && Number.isFinite(p.y)) result.toolbarPosition = {x: bounded(p.x,0,1,0), y: bounded(p.y,0,1,0)};
  }
  if(patch.videoNames && typeof patch.videoNames==='object' && !Array.isArray(patch.videoNames)) {
    result.videoNames={...old.videoNames};
    for(const [key,value] of Object.entries(patch.videoNames)) if(key.length<=8192 && /^(youtube:|netflix:|prime:|url:https?:\/\/)/.test(key) && typeof value==='string' && value.trim()) result.videoNames[key]=str(value.trim(),300);
  }
  if(Array.isArray(patch.slowLevels)) result.slowLevels=patch.slowLevels.filter(x=>['A1','A2','B1','B2','C1','C2'].includes(x));
  if(patch.shortcuts && typeof patch.shortcuts==='object') {result.shortcuts={...old.shortcuts}; for(const k of Object.keys(old.shortcuts)) if(typeof patch.shortcuts[k]==='string') result.shortcuts[k]=patch.shortcuts[k].slice(0,80);}
  return result;
}
async function getState(){ return PV.normalize((await chrome.storage.local.get(STORAGE_KEY))[STORAGE_KEY]); }
function activity(s,kind,count=1){const key=PV.dateKey();const day=s.activity[key]||{reviews:0,learned:0};const k=['reviews','learned'].includes(kind)?kind:'reviews';day[k]=(Number(day[k])||0)+bounded(count,0,10000,1);s.activity[key]=day;}
async function readTranslationSecrets(){
  const stored=await chrome.storage.local.get([TRANSLATION_SECRET_KEY,LEGACY_TRANSLATION_SECRET_KEY]);
  const saved=stored[TRANSLATION_SECRET_KEY] && typeof stored[TRANSLATION_SECRET_KEY]==='object' && !Array.isArray(stored[TRANSLATION_SECRET_KEY])?stored[TRANSLATION_SECRET_KEY]:{};
  const secrets={};
  for(const id of SECRET_PROVIDERS)if(typeof saved[id]==='string'&&saved[id].trim())secrets[id]=saved[id].trim();
  if(!secrets.deepseek && typeof stored[LEGACY_TRANSLATION_SECRET_KEY]==='string' && stored[LEGACY_TRANSLATION_SECRET_KEY].trim())secrets.deepseek=stored[LEGACY_TRANSLATION_SECRET_KEY].trim();
  return secrets;
}
async function getTranslationSecret(provider){return (await readTranslationSecrets())[provider]||'';}
function translationProviderFlags(secrets){return Object.fromEntries(SECRET_PROVIDERS.map(id=>[id,!!secrets[id]]));}
async function translationSecretOperation(method,args){
  if(method==='translationStatus'){const secrets=await readTranslationSecrets(),providers=translationProviderFlags(secrets);return {configured:Object.values(providers).some(Boolean),providers};}
  const provider=typeof args[0]==='string'?args[0]:'';
  if(!SECRET_PROVIDERS.includes(provider))throw new Error('不支持的翻译接口');
  const secrets=await readTranslationSecrets();
  if(method==='saveTranslationKey'){
    const key=typeof args[1]==='string'?args[1].trim():'';
    if(!/^[\x21-\x7e]{1,1024}$/.test(key))throw new Error('请输入有效的 API Key（1–1024 个可见字符，不含空格）');
    secrets[provider]=key;
    await chrome.storage.local.set({[TRANSLATION_SECRET_KEY]:secrets});
    await chrome.storage.local.remove(LEGACY_TRANSLATION_SECRET_KEY);
    const providers=translationProviderFlags(secrets);
    return {configured:Object.values(providers).some(Boolean),providers};
  }
  if(method==='clearTranslationKey'){
    delete secrets[provider];
    await chrome.storage.local.remove(LEGACY_TRANSLATION_SECRET_KEY);
    if(Object.keys(secrets).length)await chrome.storage.local.set({[TRANSLATION_SECRET_KEY]:secrets});
    else await chrome.storage.local.remove(TRANSLATION_SECRET_KEY);
    const providers=translationProviderFlags(secrets);
    return {configured:Object.values(providers).some(Boolean),providers};
  }
  throw new Error('未知翻译凭据操作');
}
async function getGithubToken(){const stored=await chrome.storage.local.get(GITHUB_TOKEN_KEY);return typeof stored[GITHUB_TOKEN_KEY]==='string'?stored[GITHUB_TOKEN_KEY].trim():'';}
async function getGithubMeta(){const stored=await chrome.storage.local.get(GITHUB_META_KEY),meta=stored[GITHUB_META_KEY];return meta&&typeof meta==='object'?{lastSyncAt:bounded(meta.lastSyncAt,0,9e15,0),lastError:str(meta.lastError,300)}:{lastSyncAt:0,lastError:''};}
async function githubSecretOperation(method,args){
  if(method==='githubSyncStatus'){const token=await getGithubToken(),meta=await getGithubMeta();return {configured:!!token,lastSyncAt:meta.lastSyncAt,lastError:meta.lastError};}
  if(method==='saveGithubToken'){
    const token=typeof args[0]==='string'?args[0].trim():'';
    if(!/^[\x21-\x7e]{20,1024}$/.test(token))throw new Error('请输入有效的 GitHub Token（20–1024 个可见字符，不含空格）');
    await chrome.storage.local.set({[GITHUB_TOKEN_KEY]:token});
    const meta=await getGithubMeta();
    await chrome.storage.local.set({[GITHUB_META_KEY]:{...meta,lastError:''}});
    return {configured:true};
  }
  if(method==='clearGithubToken'){await chrome.storage.local.remove([GITHUB_TOKEN_KEY,GITHUB_META_KEY]);return {configured:false};}
  throw new Error('未知 GitHub 凭据操作');
}
async function dataOperation(method,args){
  if(['translationStatus','saveTranslationKey','clearTranslationKey'].includes(method))return translationSecretOperation(method,args);
  if(['githubSyncStatus','saveGithubToken','clearGithubToken'].includes(method))return githubSecretOperation(method,args);
  const s=await getState(); let value;
  switch(method){
    case 'getState': case 'exportState': return s;
    case 'saveSettings':{const before=JSON.stringify(stripGithubSettings(s.settings));s.settings=cleanSettings(args[0],s.settings);if(JSON.stringify(stripGithubSettings(s.settings))!==before)s.settingsUpdatedAt=Date.now();value=s.settings;break;}
    case 'addWord': {const w=cleanWord(args[0]);const existing=s.words.find(x=>x.language===w.language && x.text.toLocaleLowerCase()===w.text.toLocaleLowerCase()); if(existing){value=existing;}else{w.updatedAt=Date.now();s.words.push(w);value=w;}delete s.tombstones[wordKey(w)];break;}
    case 'removeWord':{const word=s.words.find(w=>w.id===args[0]);if(word)s.tombstones[wordKey(word)]=Date.now();s.words=s.words.filter(w=>w.id!==args[0]);value=true;break;}
    case 'updateWord': {const i=s.words.findIndex(w=>w.id===args[0]);if(i<0)throw new Error('词条不存在');s.words[i]=cleanWord({...s.words[i],...args[1],id:s.words[i].id,updatedAt:Date.now()});value=s.words[i];break;}
    case 'reviewWord': {const w=s.words.find(w=>w.id===args[0]);if(!w)throw new Error('词条不存在');const rating=String(args[1]).toLowerCase();if(!['again','hard','good','easy','learned'].includes(rating))throw new Error('无效复习评分'); const r=w.srs || cleanWord(w).srs;const now=Date.now();const first=!r.lastReview;
      if(rating==='learned'){r.due=null;r.interval=0;r.repetitions++;}
      else if(rating==='again'){r.interval=0;r.due=now+60000;r.ease=Math.max(1.3,r.ease-.2);r.repetitions=0;r.lapses++;}
      else {if(rating==='hard'){r.interval=r.interval?Math.max(1,r.interval*1.2):1;r.ease=Math.max(1.3,r.ease-.15);}if(rating==='good')r.interval=r.repetitions===0?1:r.repetitions===1?3:Math.max(1,r.interval*r.ease);if(rating==='easy'){r.interval=r.interval?Math.max(4,r.interval*r.ease*1.3):4;r.ease=Math.min(3.5,r.ease+.15);}r.interval=Math.round(r.interval*100)/100;r.due=now+r.interval*DAY;r.repetitions++;}r.lastReview=now;w.srs=r;w.updatedAt=now;activity(s,'reviews');if(first)activity(s,'learned');value=w;break;}
    case 'recordActivity':activity(s,args[0],args[1]);value=s.activity;break;
    case 'importState': {const incoming=args[0];if(!incoming || incoming.version!==1 || !Array.isArray(incoming.words) || incoming.words.length>100000)throw new Error('请选择有效的词映 JSON 备份（version: 1）');const words=incoming.words.map(cleanWord);const keys=new Set(s.words.map(w=>`${w.language}:${w.text.toLowerCase()}`));const ids=new Set(s.words.map(w=>w.id));let added=0;for(const w of words){const key=`${w.language}:${w.text.toLowerCase()}`;if(!keys.has(key)){if(ids.has(w.id))w.id=crypto.randomUUID();s.words.push(w);keys.add(key);ids.add(w.id);added++;}}if(incoming.settings){const localGithub=Object.fromEntries(GITHUB_SETTING_KEYS.map(k=>[k,s.settings[k]]));s.settings=cleanSettings(incoming.settings,s.settings);for(const k of GITHUB_SETTING_KEYS)s.settings[k]=localGithub[k];s.settingsUpdatedAt=Date.now();}if(incoming.tombstones && typeof incoming.tombstones==='object' && !Array.isArray(incoming.tombstones))for(const [key,time] of Object.entries(incoming.tombstones)){const stamp=bounded(time,0,9e15,0);if(key.length<=512&&stamp>(s.tombstones[key]||0))s.tombstones[key]=stamp;}if(incoming.activity && typeof incoming.activity==='object')for(const [date,a] of Object.entries(incoming.activity)){if(/^\d{4}-\d{2}-\d{2}$/.test(date)&&a&&typeof a==='object'){const current=s.activity[date]||{};s.activity[date]={reviews:Math.max(Number(current.reviews)||0,bounded(a.reviews,0,1e7,0)),learned:Math.max(Number(current.learned)||0,bounded(a.learned,0,1e7,0))};}}value={added,total:s.words.length};break;}
    default:throw new Error('未知数据操作');
  }
  await chrome.storage.local.set({[STORAGE_KEY]:s});translationSettingsCache=undefined;return value;
}
const cache=new Map();
let translationSettingsCache;
chrome.storage.onChanged?.addListener((changes,area)=>{if(area==='local'&&changes[STORAGE_KEY])translationSettingsCache=undefined;});
async function currentTranslationSettings(){
  if(!translationSettingsCache){
    const st=(await getState()).settings||{};
    translationSettingsCache={provider:st.translationProvider||'google',smartSentence:!!st.smartSentence,openaiEndpoint:st.openaiEndpoint||PV.DEFAULTS.openaiEndpoint,openaiModel:st.openaiModel||PV.DEFAULTS.openaiModel,microsoftRegion:st.microsoftRegion||'',libreEndpoint:st.libreEndpoint||PV.DEFAULTS.libreEndpoint};
  }
  return translationSettingsCache;
}
async function fetchText(url){const response=await fetch(url,{signal:AbortSignal.timeout(12000),credentials:'omit'});if(!response.ok)throw new Error(`网络服务返回 ${response.status}`);const text=await response.text();if(text.length>12000000)throw new Error('字幕文件过大');return text;}
const LANGUAGE_NAMES={en:'English','zh-CN':'Simplified Chinese','zh-TW':'Traditional Chinese',ja:'Japanese',ko:'Korean',fr:'French',de:'German',es:'Spanish',it:'Italian',pt:'Portuguese',ru:'Russian',ar:'Arabic',hi:'Hindi',th:'Thai',vi:'Vietnamese',id:'Indonesian',tr:'Turkish',nl:'Dutch',pl:'Polish',sv:'Swedish',uk:'Ukrainian',ms:'Malay'};
const languageLabel=code=>LANGUAGE_NAMES[code]?`${LANGUAGE_NAMES[code]} (${code})`:String(code||'auto');
const translationSystemPrompt=(source,target)=>`You are a subtitle translator. Translate the user's text from ${languageLabel(source)} to ${languageLabel(target)}. Return only the translated text, with no explanations, notes, or surrounding quotation marks. Preserve names, numbers, tone, and line breaks.`;
const microsoftLanguage=code=>code==='zh-CN'?'zh-Hans':code==='zh-TW'?'zh-Hant':code||'auto';
const deeplSourceLanguage=code=>({en:'EN','zh-CN':'ZH','zh-TW':'ZH',ja:'JA',ko:'KO',fr:'FR',de:'DE',es:'ES',it:'IT',pt:'PT',ru:'RU',ar:'AR',hi:'HI',tr:'TR',nl:'NL',pl:'PL',sv:'SV',uk:'UK',id:'ID',vi:'VI',th:'TH',ms:'MS'}[code]||'');
const deeplTargetLanguage=code=>({'zh-CN':'ZH-HANS','zh-TW':'ZH-HANT',en:'EN-US',pt:'PT-PT',ja:'JA',ko:'KO',fr:'FR',de:'DE',es:'ES',it:'IT',ru:'RU',ar:'AR',hi:'HI',tr:'TR',nl:'NL',pl:'PL',sv:'SV',uk:'UK',id:'ID',vi:'VI',th:'TH',ms:'MS'}[code]||String(code||'EN').toUpperCase());
const libreLanguage=code=>code==='zh-CN'?'zh':code==='zh-TW'?'zt':code||'auto';
async function translationFetch(url,options,label){
  let response;
  try{response=await fetch(url,{...options,credentials:'omit',signal:AbortSignal.timeout(30000)});}
  catch(error){if(error?.name==='TimeoutError'||error?.name==='AbortError')throw new Error(`${label} 翻译请求超时，请稍后重试`);throw new Error(`无法连接 ${label}，请检查网络或接口域名权限`);}
  let raw;try{raw=await response.text();}catch{throw new Error(`${label} 返回了无法读取的响应`);}
  if(!response.ok){
    if(response.status===401||response.status===403)throw new Error(`${label} API Key 无效或权限不足`);
    if(response.status===402)throw new Error(`${label} 账户余额不足，请充值后重试`);
    if(response.status===429)throw new Error(`${label} 请求过于频繁或额度已用尽，请稍后重试`);
    if(response.status===456)throw new Error(`${label} 翻译额度已用完`);
    throw new Error(`${label} 服务返回 ${response.status}`);
  }
  return raw;
}
function parseTranslationJson(raw,label){try{return JSON.parse(raw);}catch{throw new Error(`${label} 返回了无法解析的响应`);}}
async function translateGoogle(text,source,target){
  const url=new URL('https://translate.googleapis.com/translate_a/single');
  url.search=new URLSearchParams({client:'gtx',sl:source||'auto',tl:target||'zh-CN',dt:'t',q:text});
  let raw;
  try{raw=await fetchText(url.href);}catch{throw new Error('Google 翻译暂不可达，请检查网络或改用其他翻译接口');}
  const json=parseTranslationJson(raw,'Google 翻译');const result=json[0]?.map(x=>x[0]||'').join('');
  if(!result)throw new Error('翻译服务未返回结果');
  return result;
}
async function translateDeepSeek(text,source,target){
  const secret=await getTranslationSecret('deepseek');
  if(!secret)throw new Error('请先在翻译设置中配置 DeepSeek API Key');
  const raw=await translationFetch('https://api.deepseek.com/chat/completions',{
    method:'POST',headers:{'Content-Type':'application/json','Authorization':`Bearer ${secret}`},
    body:JSON.stringify({model:'deepseek-flash',thinking:{type:'disabled'},messages:[{role:'system',content:translationSystemPrompt(source,target)},{role:'user',content:text}],temperature:0.2,max_tokens:4096,stream:false})
  },'DeepSeek');
  const data=parseTranslationJson(raw,'DeepSeek'),result=data?.choices?.[0]?.message?.content;
  if(typeof result!=='string'||!result.trim())throw new Error('DeepSeek 未返回翻译结果');
  return result.trim();
}
async function translateOpenAI(text,source,target){
  const cfg=await currentTranslationSettings();
  if(!cfg.openaiEndpoint)throw new Error('请先在翻译设置中填写 OpenAI 兼容接口地址');
  if(!cfg.openaiModel)throw new Error('请先在翻译设置中填写 OpenAI 兼容模型名称');
  const secret=await getTranslationSecret('openai'),headers={'Content-Type':'application/json'};
  if(secret)headers.Authorization=`Bearer ${secret}`;
  const payload={model:cfg.openaiModel,messages:[{role:'system',content:translationSystemPrompt(source,target)},{role:'user',content:text}],temperature:0.2,max_tokens:4096,stream:false};
  let host='';try{host=new URL(cfg.openaiEndpoint).hostname;}catch{throw new Error('OpenAI 兼容接口地址无效，请在翻译设置中检查');}
  if(host==='api.deepseek.com')payload.thinking={type:'disabled'};
  const raw=await translationFetch(cfg.openaiEndpoint,{method:'POST',headers,body:JSON.stringify(payload)},'OpenAI 兼容 API');
  const data=parseTranslationJson(raw,'OpenAI 兼容 API'),result=data?.choices?.[0]?.message?.content;
  if(typeof result!=='string'||!result.trim())throw new Error('OpenAI 兼容 API 未返回翻译结果');
  return result.trim();
}
async function translateMicrosoft(text,source,target){
  const secret=await getTranslationSecret('microsoft');
  if(!secret)throw new Error('请先在翻译设置中配置 Microsoft Translator API Key');
  const cfg=await currentTranslationSettings();
  const url=new URL('https://api.cognitive.microsofttranslator.com/translate');
  url.searchParams.set('api-version','3.0');url.searchParams.set('to',microsoftLanguage(target));if(source)url.searchParams.set('from',microsoftLanguage(source));
  const headers={'Content-Type':'application/json; charset=UTF-8','Ocp-Apim-Subscription-Key':secret};
  if(cfg.microsoftRegion)headers['Ocp-Apim-Subscription-Region']=cfg.microsoftRegion;
  const raw=await translationFetch(url.href,{method:'POST',headers,body:JSON.stringify([{Text:text}])},'Microsoft Translator');
  const data=parseTranslationJson(raw,'Microsoft Translator'),result=Array.isArray(data)?data[0]?.translations?.[0]?.text:'';
  if(typeof result!=='string'||!result.trim())throw new Error('Microsoft Translator 未返回翻译结果');
  return result.trim();
}
async function translateDeepL(text,source,target){
  const secret=await getTranslationSecret('deepl');
  if(!secret)throw new Error('请先在翻译设置中配置 DeepL API Key');
  const endpoint=secret.endsWith(':fx')?'https://api-free.deepl.com/v2/translate':'https://api.deepl.com/v2/translate';
  const payload={text:[text],target_lang:deeplTargetLanguage(target)},sourceLang=deeplSourceLanguage(source);
  if(sourceLang)payload.source_lang=sourceLang;
  const raw=await translationFetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json','Authorization':`DeepL-Auth-Key ${secret}`},body:JSON.stringify(payload)},'DeepL');
  const data=parseTranslationJson(raw,'DeepL'),result=data?.translations?.[0]?.text;
  if(typeof result!=='string'||!result.trim())throw new Error('DeepL 未返回翻译结果');
  return result.trim();
}
async function translateLibre(text,source,target){
  const cfg=await currentTranslationSettings(),secret=await getTranslationSecret('libre');
  if(!cfg.libreEndpoint)throw new Error('请先在翻译设置中填写 LibreTranslate 接口地址');
  const form=new URLSearchParams({q:text,source:libreLanguage(source),target:libreLanguage(target),format:'text'});
  if(secret)form.set('api_key',secret);
  const raw=await translationFetch(cfg.libreEndpoint,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:form.toString()},'LibreTranslate');
  const data=parseTranslationJson(raw,'LibreTranslate'),result=data?.translatedText;
  if(typeof result!=='string'||!result.trim())throw new Error('LibreTranslate 未返回翻译结果');
  return result.trim();
}
async function translate(text,source,target){
  text=str(text,5000);if(!text.trim())return '';if(source===target)return text;
  const cfg=await currentTranslationSettings(),provider=cfg.provider;
  const key=JSON.stringify([provider,cfg.openaiEndpoint,cfg.openaiModel,cfg.microsoftRegion,cfg.libreEndpoint,text,source,target]);
  if(cache.has(key))return cache.get(key);
  const runners={google:translateGoogle,deepseek:translateDeepSeek,openai:translateOpenAI,microsoft:translateMicrosoft,deepl:translateDeepL,libre:translateLibre};
  const runner=runners[provider]||translateGoogle,result=await runner(text,source,target);
  if(!result)throw new Error('翻译服务未返回结果');
  if(cache.size>1500)cache.delete(cache.keys().next().value);
  cache.set(key,result);return result;
}
function cleanSmartSentence(value,target){
  let text=String(value||'').replace(/\s+/g,' ').trim();
  text=text.replace(/^["“”'‘’]+|["“”'‘’]+$/g,'').trim();
  if(!text||text.length>500)return '';
  if(!text.toLocaleLowerCase().includes(String(target||'').toLocaleLowerCase()))return '';
  return text;
}
async function extractSmartSentence(windowText,activeText,word){
  const cfg=await currentTranslationSettings();
  if(!cfg.smartSentence||!['deepseek','openai'].includes(cfg.provider))return '';
  const transcript=str(windowText,1600).trim(),active=str(activeText,400).trim(),target=str(word,200).trim();
  if(!transcript||!target)return '';
  const system=`You extract one complete spoken sentence from auto-generated video captions that may have no punctuation. The target expression was clicked in the current caption segment. Find the sentence containing that expression and return only that sentence in the original language. Restore punctuation if needed, but do not translate, summarize, rewrite, add notes, or add surrounding quotes. Use the nearby transcript for context. Ignore sound-effect markers such as [Music] and [Applause] at sentence boundaries. If the target appears more than once, use the occurrence in the current caption segment. Limit the result to one sentence.`;
  const user=`Target expression: ${target}\nCurrent caption segment: ${active}\nNearby transcript:\n${transcript}`;
  const messages=[{role:'system',content:system},{role:'user',content:user}];
  let raw,label;
  if(cfg.provider==='deepseek'){
    const secret=await getTranslationSecret('deepseek');if(!secret)return '';
    label='DeepSeek';
    raw=await translationFetch('https://api.deepseek.com/chat/completions',{method:'POST',headers:{'Content-Type':'application/json','Authorization':`Bearer ${secret}`},body:JSON.stringify({model:'deepseek-flash',thinking:{type:'disabled'},messages,temperature:0.1,max_tokens:300,stream:false})},label);
  }else{
    if(!cfg.openaiEndpoint||!cfg.openaiModel)return '';
    const secret=await getTranslationSecret('openai'),headers={'Content-Type':'application/json'};if(secret)headers.Authorization=`Bearer ${secret}`;
    const payload={model:cfg.openaiModel,messages,temperature:0.1,max_tokens:300,stream:false};
    let host='';try{host=new URL(cfg.openaiEndpoint).hostname;}catch{return '';}
    if(host==='api.deepseek.com')payload.thinking={type:'disabled'};
    label='OpenAI 兼容 API';raw=await translationFetch(cfg.openaiEndpoint,{method:'POST',headers,body:JSON.stringify(payload)},label);
  }
  const data=parseTranslationJson(raw,label),result=data?.choices?.[0]?.message?.content;
  return cleanSmartSentence(result,target);
}
async function lookup(message){
  const text=str(message.text,200).trim();if(!text)throw new Error('请选择单词');
  let phonetic='',synonyms=[],definition='',translationError='';
  const translationJob=translate(text,message.source,message.target).catch(error=>{translationError=error?.message||'';return '';});
  const sentenceJob=message.sentenceWindow&&message.activeSentence?extractSmartSentence(message.sentenceWindow,message.activeSentence,text).catch(()=> ''):Promise.resolve('');
  const dictionaryJob=(async()=>{if((message.source||'en').startsWith('en') && !/\s/.test(text))try{
    const entries=JSON.parse(await fetchText(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(text)}`));const entry=entries[0];phonetic=entry?.phonetic||entry?.phonetics?.find(x=>x.text)?.text||'';synonyms=[...new Set((entry?.meanings||[]).flatMap(m=>[...(m.synonyms||[]),...(m.definitions||[]).flatMap(d=>d.synonyms||[])]))].slice(0,8);definition=entry?.meanings?.[0]?.definitions?.[0]?.definition||'';
  }catch{/* A failed dictionary does not discard a usable translation. */}})();
  const [translated]=await Promise.all([translationJob,dictionaryJob]);
  if(!translated&&!definition)throw new Error(translationError||'翻译和词典暂不可用；仍可收藏原文，稍后编辑释义');
  const smartSentence=await sentenceJob;
  return {ok:true,text,translation:translated||`[英文释义 · 翻译不可用] ${definition}`,phonetic,level:(message.source||'en').startsWith('en')?(globalThis.PV_CEFR?.[text.toLowerCase()]||''):'',synonyms,type:/\s/.test(text)?'collocation':'word',sentence:smartSentence||''};
}
function allowedTrack(raw){try{const u=new URL(raw);if(u.protocol!=='https:')return false;const hosts=['youtube.com','netflix.com','nflxvideo.net','primevideo.com','amazon.com','amazon.co.uk','amazon.de','pv-cdn.net'];return hosts.some(h=>u.hostname===h||u.hostname.endsWith('.'+h));}catch{return false;}}
function encodeBase64Utf8(text){const bytes=new TextEncoder().encode(text);let binary='';for(let i=0;i<bytes.length;i+=0x8000)binary+=String.fromCharCode(...bytes.subarray(i,i+0x8000));return btoa(binary);}
function decodeBase64Utf8(value){const binary=atob(String(value||'').replace(/\s+/g,''));const bytes=Uint8Array.from(binary,char=>char.charCodeAt(0));return new TextDecoder().decode(bytes);}
function githubErrorMessage(status){
  if(status===401)return 'GitHub Token 无效或已过期';
  if(status===403)return 'GitHub Token 权限不足或 API 访问受限';
  if(status===404)return '找不到 GitHub 仓库、分支或同步文件';
  if(status===409)return 'GitHub 同步文件已被其他设备修改';
  if(status===422)return 'GitHub 拒绝请求，请检查仓库、分支和同步文件路径';
  if(status>=500)return `GitHub 服务暂时不可用（HTTP ${status}）`;
  return `GitHub 服务返回 ${status}`;
}
async function githubRequest(url,options={}){
  let response;
  try{response=await fetch(url,{...options,credentials:'omit',headers:{Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28',...options.headers},signal:AbortSignal.timeout(20000)});}
  catch(error){if(error?.name==='TimeoutError'||error?.name==='AbortError')throw new Error('GitHub 请求超时，请稍后重试');throw new Error('无法连接 GitHub，请检查网络或代理');}
  let text='';try{text=await response.text();}catch{throw new Error('GitHub 返回了无法读取的响应');}
  return {ok:response.ok,status:response.status,text};
}
function parseGithubJson(result){try{return JSON.parse(result.text||'{}');}catch{throw new Error('GitHub 返回了无法解析的响应');}}
async function githubRepoInfo(repo,token){
  const [owner,name]=repo.split('/');
  const result=await githubRequest(`https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`,{headers:{Authorization:`Bearer ${token}`}});
  if(!result.ok)throw new Error(result.status===404?'找不到 GitHub 仓库或无权限访问':githubErrorMessage(result.status));
  const data=parseGithubJson(result);
  if(data.private!==true)throw new Error('同步仓库必须是私有仓库，避免词库和原句公开');
  return data;
}
async function githubReadFile(repo,branch,path,token){
  const [owner,name]=repo.split('/');
  const url=`https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/contents/${path.split('/').map(encodeURIComponent).join('/')}?ref=${encodeURIComponent(branch)}`;
  const result=await githubRequest(url,{headers:{Authorization:`Bearer ${token}`}});
  if(result.status===404)return null;
  if(!result.ok)throw new Error(githubErrorMessage(result.status));
  const data=parseGithubJson(result);
  if(Number(data.size)>1048576)throw new Error('GitHub 同步文件超过 1 MB，当前版本无法读取');
  if(data.type!=='file'||typeof data.content!=='string')throw new Error('GitHub 同步路径不是可读取的文件');
  return {sha:data.sha,text:decodeBase64Utf8(data.content)};
}
async function githubWriteFile(repo,branch,path,content,sha,token){
  const [owner,name]=repo.split('/');
  const url=`https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/contents/${path.split('/').map(encodeURIComponent).join('/')}`;
  const body={message:'Sync LocalVocab data',content:encodeBase64Utf8(content)};
  if(branch)body.branch=branch;
  if(sha)body.sha=sha;
  return githubRequest(url,{method:'PUT',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify(body)});
}
function cleanRemoteSyncState(raw){
  if(!raw||typeof raw!=='object'||raw.version!==1||!Array.isArray(raw.words)||raw.words.length>100000)throw new Error('GitHub 同步文件格式无效');
  const defaults=PV.normalize({}).settings,hasSettings=raw.settings&&typeof raw.settings==='object'&&!Array.isArray(raw.settings);
  const settings=hasSettings?cleanSettings(raw.settings,defaults):structuredClone(defaults);
  const activity={};
  if(raw.activity&&typeof raw.activity==='object'&&!Array.isArray(raw.activity))for(const [date,value] of Object.entries(raw.activity)){if(/^\d{4}-\d{2}-\d{2}$/.test(date)&&value&&typeof value==='object')activity[date]={reviews:bounded(value.reviews,0,1e7,0),learned:bounded(value.learned,0,1e7,0)};}
  const tombstones={};
  if(raw.tombstones&&typeof raw.tombstones==='object'&&!Array.isArray(raw.tombstones))for(const [key,time] of Object.entries(raw.tombstones)){const stamp=bounded(time,0,9e15,0);if(key.length<=512&&stamp>0)tombstones[key]=stamp;}
  return {version:1,words:raw.words.map(cleanWord),settings,activity,tombstones,settingsUpdatedAt:hasSettings?bounded(raw.settingsUpdatedAt,0,9e15,0):0};
}
function mergeSyncStates(local,remote){
  const tombstones={};
  for(const source of [local.tombstones||{},remote?.tombstones||{}])for(const [key,time] of Object.entries(source)){const stamp=Number(time);if(key.length<=512&&Number.isFinite(stamp)&&stamp>0)tombstones[key]=Math.max(tombstones[key]||0,stamp);}
  const byKey=new Map();
  const consider=word=>{const key=wordKey(word),prior=byKey.get(key);if(!prior||wordTimestamp(word)>wordTimestamp(prior))byKey.set(key,word);};
  (local.words||[]).forEach(consider);if(remote)(remote.words||[]).forEach(consider);
  const mergedWords=[],seen=new Set();
  const add=word=>{const key=wordKey(word);if(seen.has(key))return;seen.add(key);const chosen=byKey.get(key);if(!chosen||(tombstones[key]||0)>wordTimestamp(chosen))return;mergedWords.push(chosen);};
  (local.words||[]).forEach(add);
  if(remote)[...remote.words].sort((a,b)=>(Number(a.createdAt)||0)-(Number(b.createdAt)||0)).forEach(add);
  const survivingKeys=new Set(mergedWords.map(wordKey));
  const keptTombstones=Object.entries(tombstones).filter(([key])=>!survivingKeys.has(key)).sort((a,b)=>b[1]-a[1]).slice(0,5000);
  const localSettings=stripGithubSettings(local.settings||{});
  const remoteSettings=remote?stripGithubSettings(remote.settings||{}):null;
  const localTime=Number(local.settingsUpdatedAt)||0,remoteTime=remote?Number(remote.settingsUpdatedAt)||0:0;
  let settings={...localSettings};
  if(remoteSettings&&remoteTime>localTime)settings={...remoteSettings};
  for(const key of GITHUB_SETTING_KEYS)if(local.settings&&key in local.settings)settings[key]=local.settings[key];
  const mergedActivity={...((local.activity)||{})};
  if(remote)for(const [date,value] of Object.entries(remote.activity||{})){const current=mergedActivity[date]||{};mergedActivity[date]={reviews:Math.max(Number(current.reviews)||0,Number(value.reviews)||0),learned:Math.max(Number(current.learned)||0,Number(value.learned)||0)};}
  return {version:1,words:mergedWords,settings,activity:mergedActivity,tombstones:Object.fromEntries(keptTombstones),settingsUpdatedAt:Math.max(localTime,remoteTime)};
}
function buildGithubSyncPayload(state){const payload=structuredClone(state);payload.settings=stripGithubSettings(payload.settings);return payload;}
async function syncGitHub(){
  const previousMeta=await getGithubMeta();
  try{
    const state=await getState(),settings=state.settings||{};
    if(!settings.githubSyncEnabled)throw new Error('GitHub 同步未启用；当前只保存在本机');
    const token=await getGithubToken();if(!token)throw new Error('请先保存 GitHub 同步 Token');
    const repo=String(settings.githubSyncRepo||'').trim(),branch=String(settings.githubSyncBranch||'').trim(),path=githubPath(settings.githubSyncPath);
    if(!githubRepoPattern.test(repo))throw new Error('请先在同步设置中填写有效的 GitHub 仓库（owner/repo）');
    if(!githubBranchPattern.test(branch)||branch.includes('..'))throw new Error('请填写有效的 GitHub 分支名称');
    if(!path)throw new Error('请填写有效的同步文件路径');
    const repoInfo=await githubRepoInfo(repo,token);
    const emptyRepo=Number(repoInfo.size)===0,writeBranch=emptyRepo&&branch===String(repoInfo.default_branch||'')?'':branch;
    for(let attempt=0;attempt<3;attempt++){
      const fetched=await githubReadFile(repo,branch,path,token);
      let remote=null;
      if(fetched){let raw;try{raw=JSON.parse(fetched.text);}catch{throw new Error('GitHub 同步文件不是有效的 JSON');}remote=cleanRemoteSyncState(raw);}
      const merged=remote?mergeSyncStates(state,remote):state;
      const payloadText=JSON.stringify(buildGithubSyncPayload(merged),null,2);
      if(new TextEncoder().encode(payloadText).length>900*1024)throw new Error('同步数据超过当前版本约 900 KB 的限制，请先导出 JSON 备份或精简词库');
      const written=await githubWriteFile(repo,writeBranch,path,payloadText,fetched?.sha||null,token);
      if(written.ok){
        const now=Date.now();
        await chrome.storage.local.set({[STORAGE_KEY]:merged,[GITHUB_META_KEY]:{lastSyncAt:now,lastError:''}});
        translationSettingsCache=undefined;
        return {words:merged.words.length,lastSyncAt:now};
      }
      const conflict=written.status===409||(written.status===422&&!fetched);
      if(conflict&&attempt<2)continue;
      throw new Error(githubErrorMessage(written.status));
    }
    throw new Error('GitHub 同步冲突重试未成功，请稍后再试');
  }catch(error){
    try{await chrome.storage.local.set({[GITHUB_META_KEY]:{...previousMeta,lastError:str(error?.message||'同步失败',300)}});}catch(_){}
    throw error;
  }
}
chrome.runtime.onMessage.addListener((message,sender,respond)=>{
  if(!message || typeof message!=='object')return;
  let job;
  if(message.type==='pv-data'){job=mutationQueue.then(()=>dataOperation(message.method,Array.isArray(message.args)?message.args:[]));mutationQueue=job.catch(()=>{});job=job.then(value=>({ok:true,value}));}
  else if(message.type==='translate')job=translate(message.text,message.source,message.target).then(text=>({ok:true,text}));
  else if(message.type==='lookup')job=lookup(message);
  else if(message.type==='githubSync'){const task=mutationQueue.then(()=>syncGitHub());mutationQueue=task.catch(()=>{});job=task.then(value=>({ok:true,value}));}
  else if(message.type==='fetchTrack')job=allowedTrack(message.url)?fetchText(message.url).then(text=>({ok:true,text})):Promise.reject(new Error('不支持的字幕地址'));
  else if(message.type==='openDashboard'){const hash=['#words','#review','#games','#stats','#translation','#sync','#settings'].includes(message.hash)?message.hash:'#words';job=chrome.tabs.create({url:chrome.runtime.getURL('dashboard.html')+hash}).then(()=>({ok:true}));}
  if(job){job.then(respond,error=>respond({ok:false,error:error?.message||'操作失败'}));return true;}
});
