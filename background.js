importScripts('shared.js');
importScripts('cefr-data.js');
'use strict';
const STORAGE_KEY = 'localvocab';
const TRANSLATION_SECRET_KEY = 'localvocabTranslationKeys';
const LEGACY_TRANSLATION_SECRET_KEY = 'localvocabTranslationKey';
const TRANSLATION_PROVIDERS = ['google','deepseek','openai','microsoft','deepl','libre'];
const SECRET_PROVIDERS = ['deepseek','openai','microsoft','deepl','libre'];
const DAY = 86400000;
let mutationQueue = Promise.resolve();
const bounded = (v,min,max,fallback) => Number.isFinite(Number(v)) ? Math.max(min,Math.min(max,Number(v))) : fallback;
const str = (v,max=10000) => typeof v === 'string' ? v.slice(0,max) : '';
const safeUrl = value => {try {const u=new URL(value);return ['https:','http:'].includes(u.protocol)?u.href:'';}catch{return '';}};
const httpsUrl = value => {try {const u=new URL(value);return u.protocol==='https:' && !u.username && !u.password && u.href.length<=2048 ? u.href : '';}catch{return '';}};
function cleanWord(input) {
  if (!input || typeof input !== 'object' || !str(input.text,200).trim()) throw new Error('词条缺少有效文本');
  const s = input.srs || {};
  return {id:str(input.id,100)||crypto.randomUUID(),text:str(input.text,200).trim(),translation:str(input.translation,4000),phonetic:str(input.phonetic,200),level:['A1','A2','B1','B2','C1','C2'].includes(input.level)?input.level:'',synonyms:Array.isArray(input.synonyms)?input.synonyms.slice(0,12).map(x=>str(x,100)):[],type:['word','idiom','phrasal','collocation'].includes(input.type)?input.type:'word',sentence:str(input.sentence),url:safeUrl(input.url),videoTitle:str(input.videoTitle,300).trim(),time:bounded(input.time,0,1e8,0),language:str(input.language,30)||'en',createdAt:bounded(input.createdAt,0,9e15,Date.now()),tags:Array.isArray(input.tags)?input.tags.slice(0,30).map(x=>str(x,80)):[],difficult:!!input.difficult,srs:{due:s.due===null?null:bounded(s.due,0,9e15,Date.now()),interval:bounded(s.interval,0,36500,0),ease:bounded(s.ease,1.3,3.5,2.5),repetitions:bounded(s.repetitions,0,1e6,0),lapses:bounded(s.lapses,0,1e6,0),lastReview:bounded(s.lastReview,0,9e15,0)}};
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
  for (const k of ['shadowing','smartPause','replayOnSave','autoSlow','cinema','hideXray']) if(k in patch) result[k]=!!patch[k];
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
async function dataOperation(method,args){
  if(['translationStatus','saveTranslationKey','clearTranslationKey'].includes(method))return translationSecretOperation(method,args);
  const s=await getState(); let value;
  switch(method){
    case 'getState': case 'exportState': return s;
    case 'saveSettings':s.settings=cleanSettings(args[0],s.settings);value=s.settings;break;
    case 'addWord': {const w=cleanWord(args[0]);const existing=s.words.find(x=>x.language===w.language && x.text.toLocaleLowerCase()===w.text.toLocaleLowerCase()); if(existing){value=existing;}else{s.words.push(w);value=w;}break;}
    case 'removeWord':s.words=s.words.filter(w=>w.id!==args[0]);value=true;break;
    case 'updateWord': {const i=s.words.findIndex(w=>w.id===args[0]);if(i<0)throw new Error('词条不存在');s.words[i]=cleanWord({...s.words[i],...args[1],id:s.words[i].id});value=s.words[i];break;}
    case 'reviewWord': {const w=s.words.find(w=>w.id===args[0]);if(!w)throw new Error('词条不存在');const rating=String(args[1]).toLowerCase();if(!['again','hard','good','easy','learned'].includes(rating))throw new Error('无效复习评分'); const r=w.srs || cleanWord(w).srs;const now=Date.now();const first=!r.lastReview;
      if(rating==='learned'){r.due=null;r.interval=0;r.repetitions++;}
      else if(rating==='again'){r.interval=0;r.due=now+60000;r.ease=Math.max(1.3,r.ease-.2);r.repetitions=0;r.lapses++;}
      else {if(rating==='hard'){r.interval=r.interval?Math.max(1,r.interval*1.2):1;r.ease=Math.max(1.3,r.ease-.15);}if(rating==='good')r.interval=r.repetitions===0?1:r.repetitions===1?3:Math.max(1,r.interval*r.ease);if(rating==='easy'){r.interval=r.interval?Math.max(4,r.interval*r.ease*1.3):4;r.ease=Math.min(3.5,r.ease+.15);}r.interval=Math.round(r.interval*100)/100;r.due=now+r.interval*DAY;r.repetitions++;}r.lastReview=now;w.srs=r;activity(s,'reviews');if(first)activity(s,'learned');value=w;break;}
    case 'recordActivity':activity(s,args[0],args[1]);value=s.activity;break;
    case 'importState': {const incoming=args[0];if(!incoming || incoming.version!==1 || !Array.isArray(incoming.words) || incoming.words.length>100000)throw new Error('请选择有效的词映 JSON 备份（version: 1）');const words=incoming.words.map(cleanWord);const keys=new Set(s.words.map(w=>`${w.language}:${w.text.toLowerCase()}`));const ids=new Set(s.words.map(w=>w.id));let added=0;for(const w of words){const key=`${w.language}:${w.text.toLowerCase()}`;if(!keys.has(key)){if(ids.has(w.id))w.id=crypto.randomUUID();s.words.push(w);keys.add(key);ids.add(w.id);added++;}}if(incoming.settings)s.settings=cleanSettings(incoming.settings,s.settings);if(incoming.activity && typeof incoming.activity==='object')for(const [date,a] of Object.entries(incoming.activity)){if(/^\d{4}-\d{2}-\d{2}$/.test(date)&&a&&typeof a==='object'){const current=s.activity[date]||{};s.activity[date]={reviews:Math.max(Number(current.reviews)||0,bounded(a.reviews,0,1e7,0)),learned:Math.max(Number(current.learned)||0,bounded(a.learned,0,1e7,0))};}}value={added,total:s.words.length};break;}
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
    translationSettingsCache={provider:st.translationProvider||'google',openaiEndpoint:st.openaiEndpoint||PV.DEFAULTS.openaiEndpoint,openaiModel:st.openaiModel||PV.DEFAULTS.openaiModel,microsoftRegion:st.microsoftRegion||'',libreEndpoint:st.libreEndpoint||PV.DEFAULTS.libreEndpoint};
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
async function lookup(message){
  const text=str(message.text,200).trim();if(!text)throw new Error('请选择单词');
  let phonetic='',synonyms=[],definition='',translationError='';
  const translationJob=translate(text,message.source,message.target).catch(error=>{translationError=error?.message||'';return '';});
  const dictionaryJob=(async()=>{if((message.source||'en').startsWith('en') && !/\s/.test(text))try{
    const entries=JSON.parse(await fetchText(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(text)}`));const entry=entries[0];phonetic=entry?.phonetic||entry?.phonetics?.find(x=>x.text)?.text||'';synonyms=[...new Set((entry?.meanings||[]).flatMap(m=>[...(m.synonyms||[]),...(m.definitions||[]).flatMap(d=>d.synonyms||[])]))].slice(0,8);definition=entry?.meanings?.[0]?.definitions?.[0]?.definition||'';
  }catch{/* A failed dictionary does not discard a usable translation. */}})();
  const [translated]=await Promise.all([translationJob,dictionaryJob]);
  if(!translated&&!definition)throw new Error(translationError||'翻译和词典暂不可用；仍可收藏原文，稍后编辑释义');
  return {ok:true,text,translation:translated||`[英文释义 · 翻译不可用] ${definition}`,phonetic,level:(message.source||'en').startsWith('en')?(globalThis.PV_CEFR?.[text.toLowerCase()]||''):'',synonyms,type:/\s/.test(text)?'collocation':'word'};
}
function allowedTrack(raw){try{const u=new URL(raw);if(u.protocol!=='https:')return false;const hosts=['youtube.com','netflix.com','nflxvideo.net','primevideo.com','amazon.com','amazon.co.uk','amazon.de','pv-cdn.net'];return hosts.some(h=>u.hostname===h||u.hostname.endsWith('.'+h));}catch{return false;}}
chrome.runtime.onMessage.addListener((message,sender,respond)=>{
  if(!message || typeof message!=='object')return;
  let job;
  if(message.type==='pv-data'){job=mutationQueue.then(()=>dataOperation(message.method,Array.isArray(message.args)?message.args:[]));mutationQueue=job.catch(()=>{});job=job.then(value=>({ok:true,value}));}
  else if(message.type==='translate')job=translate(message.text,message.source,message.target).then(text=>({ok:true,text}));
  else if(message.type==='lookup')job=lookup(message);
  else if(message.type==='fetchTrack')job=allowedTrack(message.url)?fetchText(message.url).then(text=>({ok:true,text})):Promise.reject(new Error('不支持的字幕地址'));
  else if(message.type==='openDashboard'){const hash=['#words','#review','#games','#stats','#translation','#settings'].includes(message.hash)?message.hash:'#words';job=chrome.tabs.create({url:chrome.runtime.getURL('dashboard.html')+hash}).then(()=>({ok:true}));}
  if(job){job.then(respond,error=>respond({ok:false,error:error?.message||'操作失败'}));return true;}
});
