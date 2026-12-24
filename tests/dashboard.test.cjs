/* DOM/API smoke tests. This intentionally does not claim browser layout coverage. */
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');
const path = require('path');
const clone = value => JSON.parse(JSON.stringify(value));
const nodes = new Map();
const downloads = [];
const clipboard=[];let selectedText='';
function element() {
  return {innerHTML:'',textContent:'',hidden:false,style:{},dataset:{},classList:{toggle(){}},
    addEventListener(name,fn){(this.listeners ||= {})[name]=fn;},querySelectorAll(){return [];},querySelector(){return element();},
    focus(){},select(){selectedText=this.value;},setAttribute(){},setSelectionRange(){},click(){downloads.push({name:this.download,url:this.href});},remove(){}};
}
const document = {
  getElementById(id){if(!nodes.has(id))nodes.set(id,element());return nodes.get(id);},
  querySelectorAll(){return [];},createElement:element,body:{append(){}}
};
let data = {version:1,words:[
  {id:'old',text:'journey',translation:'旅程',type:'word',tags:[],srs:{lastReview:1,due:1,repetitions:1}},
  {id:'new',text:'take off',translation:'起飞',sentence:'We take off soon.',type:'phrasal',tags:[],srs:{due:1,lastReview:0,repetitions:0}}
],settings:{dailyNew:1,reviewLimit:1},activity:{}};
const calls = {reviews:0,activity:[],exports:0,imports:[],settings:[],keys:[],keyClears:0,keyConfigured:{},updates:[],githubTokens:[],githubKeyClears:0,githubConfigured:false,githubSyncCalls:0,githubLastSyncAt:0,githubLastError:''};
const PV = {
  dateKey(t=Date.now()){const d=new Date(t);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;},
  getState:async()=>clone(data),
  saveSettings:async patch=>{calls.settings.push(clone(patch));data.settings={...data.settings,...patch,videoNames:{...data.settings.videoNames,...patch.videoNames}};},
  updateWord:async(id,patch)=>{const word=data.words.find(w=>w.id===id);calls.updates.push([id,clone(patch)]);Object.assign(word,clone(patch));return clone(word);},
  translationStatus:async()=>({configured:Object.values(calls.keyConfigured).some(Boolean),providers:{...calls.keyConfigured}}),
  saveTranslationKey:async(provider,key)=>{calls.keys.push([provider,key]);calls.keyConfigured[provider]=true;return {configured:true,providers:{...calls.keyConfigured}};},
  clearTranslationKey:async provider=>{calls.keyClears++;delete calls.keyConfigured[provider];return {configured:Object.values(calls.keyConfigured).some(Boolean),providers:{...calls.keyConfigured}};},
  githubSyncStatus:async()=>({configured:calls.githubConfigured,lastSyncAt:calls.githubLastSyncAt,lastError:calls.githubLastError}),
  saveGithubToken:async token=>{calls.githubTokens.push(token);calls.githubConfigured=true;return {configured:true};},
  clearGithubToken:async()=>{calls.githubKeyClears++;calls.githubConfigured=false;return {configured:false};},
  syncGitHub:async()=>{calls.githubSyncCalls++;calls.githubLastSyncAt=1780000000000;return {words:data.words.length,lastSyncAt:calls.githubLastSyncAt};},
  dueWords:s=>s.words.filter(w=>w.srs.due!==null&&w.srs.due<=Date.now()),
  reviewWord:async(id,rating)=>{calls.reviews++;assert(['again','hard','good','easy','learned'].includes(rating));data.words.find(w=>w.id===id).srs.due=Date.now()+86400000;},
  recordActivity:async(kind,count)=>calls.activity.push([kind,count]),
  exportState:async()=>{calls.exports++;return clone(data);},
  importState:async value=>{calls.imports.push(value);}
};
const window = {PV,navigator:{clipboard:{writeText:async text=>clipboard.push(text)}},addEventListener(){}};
const blobs=[];
class TestBlob {constructor(parts,options){this.parts=parts;this.type=options.type;blobs.push(this);}}
class TestURL extends URL {}
TestURL.createObjectURL=()=> 'blob:test';TestURL.revokeObjectURL=()=>{};
const context=vm.createContext({window,document,location:{hash:'#words',href:'https://local/'},console,setTimeout(){},clearTimeout(){},URL:TestURL,Blob:TestBlob,Date});
let source=fs.readFileSync(path.join(__dirname,'..','dashboard.js'),'utf8');
source=source.replace(/\}\)\(\);\s*$/,`globalThis.test={renderWords,renderReview,renderGames,renderStats,renderSettings,startGame,rateWord,sourceUrl,refresh,exportJSON,exportCSV,importJSON,recordGame,saveVideoName,updateWordField,renderSyncSettings,saveGithubToken,clearGithubToken,syncGitHubNow,renderTranslationSettings,saveTranslationProviderKey,clearTranslationProviderKey,permissionPatternsForTranslation,saveTranslationSettings,renderPage,videoSource,videoGroups,filteredWords,copyText,copyWords,action,setWordFilters:(q='',d=false,f='all')=>{query=q;difficultOnly=d;filter=f;},setPage:p=>page=p,queue:()=>reviewQueue,override:x=>reviewOverride=x};})();`);
vm.runInContext(source,context);
(async()=>{
  const t=context.test;
  await t.refresh();
  for(const method of ['renderWords','renderReview','renderGames','renderStats','renderSettings','renderTranslationSettings','renderSyncSettings']){
    t[method]();assert(document.getElementById('app').innerHTML.length>200,method);
  }
  t.renderReview();assert.deepStrictEqual([...t.queue()],['old'],'per-round cap prioritizes due reviews');
  t.override('new');t.renderReview();assert.deepStrictEqual([...t.queue()],['new'],'word override survives review render');
  for(const id of ['quiz','fill','letters','match','dictation','flash']){
    t.startGame(id);assert(document.getElementById('app').innerHTML.includes('专注练习'),id);
  }
  assert(t.sourceUrl({url:'https://www.youtube.com/watch?v=abc',time:90}).includes('t=90'));
  assert.equal(t.sourceUrl({url:'javascript:alert(1)',time:90}),'#');
  assert(t.sourceUrl({url:'https://www.netflix.com/watch/123',time:90}).includes('pvtime=90'),'Netflix source links preserve scene time');
  assert(t.sourceUrl({url:'https://www.primevideo.com/detail/123',time:42}).includes('pvtime=42'),'Prime source links preserve scene time');
  t.setPage('review');t.renderReview();await t.rateWord(data.words[0],'good');
  assert.equal(calls.reviews,1);assert.equal(calls.activity.length,0,'shared review API owns activity recording');
  data.settings={dailyNew:0,reviewLimit:50};await t.refresh();t.renderReview();assert.equal(t.queue().length,0,'zero new-word allowance');
  data.settings.dailyNew=1;data.activity[PV.dateKey()]={learned:1,reviews:0};await t.refresh();t.renderReview();assert.equal(t.queue().length,0,'subtract already learned new words');
  t.recordGame();await Promise.resolve();assert.deepStrictEqual(calls.activity,[['reviews',1]],'games record one review, no learned activity');
  await t.exportJSON();assert.equal(calls.exports,1);assert(downloads[downloads.length-1]?.name.endsWith('.json'));assert.equal(JSON.parse(blobs[blobs.length-1].parts[0]).version,1);
  t.exportCSV();assert(downloads[downloads.length-1]?.name.endsWith('.csv'));assert(blobs[blobs.length-1].parts[0].startsWith('\ufeff'));
  const backup={version:1,words:[],settings:{},activity:{}};
  const input={files:[{text:async()=>JSON.stringify(backup)}],value:'backup.json'};
  await t.importJSON({target:input});assert.deepStrictEqual(clone(calls.imports),[backup]);assert.equal(input.value,'');
  await t.importJSON({target:{files:[{text:async()=>'{}'}],value:'invalid.json'}});assert.equal(calls.imports.length,1,'invalid backup is not forwarded');
  data.words=[
    {id:'a',text:'first',type:'word',difficult:true,url:'https://www.youtube.com/watch?v=abc&t=10&list=playlist',videoTitle:'<Video A & "more">'},
    {id:'b',text:'take off',type:'phrasal',url:'https://youtu.be/abc?si=tracking'},
    {id:'c',text:'journey',type:'word',url:'https://www.netflix.com/watch/123?trackId=1'},
    {id:'d',text:'Journey',type:'word',url:'https://www.netflix.com/watch/123?pvtime=20'},
    {id:'e',text:' plain ',type:'word'},
    {id:'f',text:'unsafe',type:'word',url:'javascript:alert(1)'}
  ];await t.refresh();t.renderWords();
  const groups=t.videoGroups();assert.equal(groups.length,3);assert.equal(groups.find(g=>g.key==='youtube:abc').count,2);assert.equal(groups.find(g=>g.key==='netflix:123').count,2);assert.equal(groups.find(g=>g.key==='source:none').count,2);
  const html=document.getElementById('app').innerHTML;assert(html.includes('按视频统计'));assert(html.includes('复制全部单词'));assert(html.includes('&lt;Video A &amp; &quot;more&quot;&gt;'));assert(!html.includes('<Video A'));
  for(const url of ['https://m.youtube.com/shorts/abc?t=30','https://youtube.com/embed/abc','https://youtube.com/live/abc','http://youtu.be/abc#t=30'])assert.equal(t.videoSource({url}).key,'youtube:abc');
  assert.equal(t.videoSource({url:'https://www.netflix.com/zh-CN/watch/123?x=1'}).key,'netflix:123');
  assert.equal(t.videoSource({url:'https://www.primevideo.com/detail/SomeLongVideoTitle/B000123456/ref=abc?pvtime=2'}).key,t.videoSource({url:'https://www.primevideo.com/detail/B000123456'}).key);
  assert.equal(t.videoSource({url:'https://example.com/watch?id=1&t=12&utm_source=a#scene'}).key,t.videoSource({url:'https://example.com/watch?pvtime=23&id=1'}).key);
  assert.notEqual(t.videoSource({url:'https://youtu.be/abc',videoTitle:'Same'}).key,t.videoSource({url:'https://youtu.be/xyz',videoTitle:'Same'}).key);
  const click=dataset=>t.action({target:{closest:()=>({dataset})}});
  await click({action:'filter-video',video:'youtube:abc'});assert.deepStrictEqual(Array.from(t.filteredWords(),w=>w.id),['a','b']);
  t.setWordFilters('take',false,'phrasal');assert.deepStrictEqual(Array.from(t.filteredWords(),w=>w.id),['b']);
  await click({action:'copy-all'});assert.equal(clipboard.at(-1),'first, take off, journey, plain, unsafe','global copy includes all words regardless of active filters and removes duplicate text');
  await click({action:'copy-video',video:'youtube:abc'});assert.equal(clipboard.at(-1),'first, take off','video copy includes every word from that video despite search');
  t.setWordFilters('',true);assert.deepStrictEqual(Array.from(t.filteredWords(),w=>w.id),['a']);t.setWordFilters();
  await click({action:'filter-video',video:'source:none'});assert.deepStrictEqual(Array.from(t.filteredWords(),w=>w.id),['e','f']);
  await click({action:'filter-video',video:''});assert.equal(t.filteredWords().length,6);
  assert.equal(t.copyText([{text:' first '},{text:'FIRST'},{text:''},{text:'take off'}]),'first, take off');
  const writer=window.navigator.clipboard.writeText;window.navigator.clipboard.writeText=async()=>{throw Error('denied');};document.execCommand=name=>{assert.equal(name,'copy');clipboard.push(selectedText);return true;};
  await t.copyWords('youtube:abc');assert.equal(clipboard.at(-1),'first, take off','clipboard rejection uses selection fallback');
  document.execCommand=()=>false;await t.copyWords();assert(document.getElementById('toast').textContent.includes('复制失败'));
  window.navigator.clipboard.writeText=writer;
  await click({action:'rename-video',video:'youtube:abc'});assert(document.getElementById('app').innerHTML.includes('id="video-name-form"'));
  const nameInput=document.getElementById('video-name'),draft=value=>{nameInput.value=value;nameInput.listeners.input({target:nameInput});};
  draft('  我的视频 <A>  ');document.getElementById('video-name-form').listeners.submit({preventDefault(){}});await new Promise(resolve=>setImmediate(resolve));assert.equal(data.settings.videoNames['youtube:abc'],'我的视频 <A>');await t.refresh();t.renderWords();assert.equal(t.videoGroups().find(g=>g.key==='youtube:abc').label,'我的视频 <A>');assert(document.getElementById('app').innerHTML.includes('我的视频 &lt;A&gt;'));
  assert.equal(t.videoSource(data.words[0]).label,t.videoSource(data.words[1]).label,'renaming applies to all URL variants');
  data.words.push({id:'future',text:'future',url:'https://youtu.be/abc',videoTitle:'Original title'});await t.refresh();assert.equal(t.videoSource(data.words.at(-1)).label,'我的视频 <A>','future words retain the custom video name');data.words.pop();await t.refresh();
  await click({action:'rename-video',video:'youtube:abc'});draft('取消的名称');const settingsCount=calls.settings.length;await click({action:'cancel-video-name'});assert.equal(calls.settings.length,settingsCount);assert.equal(data.settings.videoNames['youtube:abc'],'我的视频 <A>');
  await click({action:'rename-video',video:'netflix:123'});draft('   ');await t.saveVideoName();assert.equal(calls.settings.length,settingsCount);assert(document.getElementById('toast').textContent.includes('请输入'));
  draft('长'.repeat(301));await t.saveVideoName();assert.equal(calls.settings.length,settingsCount);
  const saveSettings=PV.saveSettings;PV.saveSettings=async()=>{throw Error('offline');};draft('Netflix 自定义名称');await t.saveVideoName();assert(document.getElementById('toast').textContent.includes('改名失败'));assert(document.getElementById('app').innerHTML.includes('Netflix 自定义名称'));assert(!data.settings.videoNames['netflix:123']);
  PV.saveSettings=saveSettings;await t.saveVideoName();assert.equal(data.settings.videoNames['netflix:123'],'Netflix 自定义名称');assert.equal(data.settings.videoNames['youtube:abc'],'我的视频 <A>','renaming another video preserves prior names');
  await click({action:'rename-video',video:'youtube:abc'});draft('Escape draft');nameInput.listeners.keydown({key:'Escape',preventDefault(){}});assert(!document.getElementById('app').innerHTML.includes('id="video-name-form"'));assert.equal(data.settings.videoNames['youtube:abc'],'我的视频 <A>');
  await click({action:'filter-video',video:'youtube:abc'});assert.deepStrictEqual(Array.from(t.filteredWords(),w=>w.id),['a','b']);await t.copyWords('youtube:abc');assert.equal(clipboard.at(-1),'first, take off','renaming preserves filtering and copying');
  data.words[0].sentence='A <quoted> & long sentence.';await t.refresh();t.renderWords();const sentenceHtml=document.getElementById('app').innerHTML;
  assert(sentenceHtml.includes('class="sentence-edit"'),'word rows expose sentence editing');assert(sentenceHtml.includes('data-sentence="a"'));assert(sentenceHtml.includes('A &lt;quoted&gt; &amp; long sentence.'),'sentence text is escaped in the editor');
  await t.updateWordField('a',{sentence:'Edited complete sentence.'});assert.deepStrictEqual(clone(calls.updates.at(-1)),['a',{sentence:'Edited complete sentence.'}]);assert.equal(data.words.find(w=>w.id==='a').sentence,'Edited complete sentence.');assert(document.getElementById('toast').textContent.includes('词条已更新'));
  await t.updateWordField('a',{sentence:''});assert.equal(data.words.find(w=>w.id==='a').sentence,'','sentence can be cleared');data.words.find(w=>w.id==='a').sentence='A <quoted> & long sentence.';
  await click({action:'filter-video',video:'youtube:abc'});data.words=data.words.filter(w=>!['a','b'].includes(w.id));await t.refresh();t.renderWords();assert.equal(t.filteredWords().length,4,'deleted video resets stale selection');
  data.words=[];await t.refresh();t.renderWords();const beforeCopy=clipboard.length;await t.copyWords();assert.equal(clipboard.length,beforeCopy);assert(document.getElementById('app').innerHTML.includes('data-action="copy-all" disabled'));assert(document.getElementById('toast').textContent.includes('没有可复制'));
  data.settings={...data.settings,translationProvider:'google',openaiEndpoint:'https://api.openai.com/v1/chat/completions',openaiModel:'gpt-4o-mini',microsoftRegion:'',libreEndpoint:'https://libretranslate.com/translate'};await t.refresh();t.renderSettings();
  let settingsHtml=document.getElementById('app').innerHTML;
  assert(!settingsHtml.includes('字幕翻译服务'));assert(!settingsHtml.includes('data-action="save-translation-settings"'),'translation controls moved out of general preferences');
  context.location.hash='#translation';t.renderPage();let translationHtml=document.getElementById('app').innerHTML;
  assert(translationHtml.includes('翻译设置'));assert(translationHtml.includes('当前翻译后端'));assert(translationHtml.includes('data-action="save-translation-settings"'));
  for(const name of ['Google 免费接口','DeepSeek API','OpenAI 兼容 API','Microsoft Translator','DeepL API','LibreTranslate'])assert(translationHtml.includes(name),name);
  for(const endpoint of ['translate.googleapis.com','api.deepseek.com','api.openai.com','api.cognitive.microsofttranslator.com','api.deepl.com','libretranslate.com'])assert(translationHtml.includes(endpoint),endpoint);
  assert(translationHtml.includes('deepseek-flash'));assert(translationHtml.includes('AI 智能断句'));assert(translationHtml.includes('data-translation-setting="smartSentence"'));assert(translationHtml.includes('data-translation-setting="openaiEndpoint"'));assert(translationHtml.includes('data-translation-setting="openaiModel"'));assert(translationHtml.includes('data-translation-setting="microsoftRegion"'));assert(translationHtml.includes('data-translation-setting="libreEndpoint"'));assert(translationHtml.includes('type="password"'));
  assert.deepEqual(Array.from(t.permissionPatternsForTranslation({translationProvider:'google',openaiEndpoint:'https://api.siliconflow.cn/v1/chat/completions'})),[]);
  assert.deepEqual(Array.from(t.permissionPatternsForTranslation({translationProvider:'openai',openaiEndpoint:'https://api.siliconflow.cn/v1/chat/completions'})),['https://api.siliconflow.cn/*']);
  assert.deepEqual(Array.from(t.permissionPatternsForTranslation({translationProvider:'openai',openaiEndpoint:'https://api.openai.com/v1/chat/completions'})),[],'statically granted default endpoints need no optional permission');
  assert.deepEqual(Array.from(t.permissionPatternsForTranslation({translationProvider:'libre',libreEndpoint:'https://libretranslate.com/translate'})),[],'default LibreTranslate endpoint needs no optional permission');
  assert.deepEqual(Array.from(t.permissionPatternsForTranslation({translationProvider:'libre',libreEndpoint:'https://translate.example.com:8443/translate'})),['https://translate.example.com/*']);
  assert.deepEqual(Array.from(t.permissionPatternsForTranslation({translationProvider:'openai',openaiEndpoint:'http://insecure.example/v1'})),[]);
  const deepInput=document.getElementById('translation-key-deepseek');
  deepInput.value='sk-test with spaces';await t.saveTranslationProviderKey('deepseek');assert.equal(calls.keys.length,0);assert(document.getElementById('toast').textContent.includes('格式无效'));
  deepInput.value='  sk-test-1234567890abcdef  ';await t.saveTranslationProviderKey('deepseek');assert.deepStrictEqual(calls.keys.at(-1),['deepseek','sk-test-1234567890abcdef']);assert.equal(deepInput.value,'');assert.equal(deepInput.placeholder,'已保存，输入新 Key 可替换');assert.equal(calls.keyConfigured.deepseek,true);assert(!JSON.stringify(calls.settings).includes('sk-test'),'API keys are saved through the dedicated secret API, not settings');
  assert(document.getElementById('translation-key-status-deepseek').textContent.includes('已保存'));
  await t.saveTranslationProviderKey('openai');assert.equal(calls.keys.length,1,'empty optional key does not replace configuration');assert(document.getElementById('toast').textContent.includes('请输入'));
  await t.saveTranslationProviderKey('google');assert.equal(calls.keys.length,1,'Google does not accept an API key');
  await t.refresh();t.renderTranslationSettings();translationHtml=document.getElementById('app').innerHTML;
  assert(translationHtml.includes('已保存，输入新 Key 可替换'));assert(!translationHtml.includes('data-action="clear-translation-key" data-provider="deepseek" disabled'));
  await click({action:'clear-translation-key',provider:'deepseek'});assert.equal(calls.keyClears,1);assert.equal(deepInput.placeholder,'输入 API Key');assert(document.getElementById('toast').textContent.includes('已清除'));assert.equal(calls.keyConfigured.deepseek,undefined);
  const providerSelect=document.getElementById('translation-provider');providerSelect.value='google';await t.saveTranslationSettings();assert.deepStrictEqual(clone(calls.settings.at(-1)),{translationProvider:'google'});assert(document.getElementById('toast').textContent.includes('翻译设置已保存'));
  assert(fs.readFileSync(path.join(__dirname,'..','dashboard.html'),'utf8').includes('data-nav="translation"'),'translation menu is present in the sidebar');
  data.settings={...data.settings,githubSyncEnabled:false,githubSyncRepo:'',githubSyncBranch:'main',githubSyncPath:'sync/localvocab.json'};calls.githubConfigured=false;await t.refresh();t.renderSyncSettings();
  let syncHtml=document.getElementById('app').innerHTML;
  assert(syncHtml.includes('同步设置'));assert(syncHtml.includes('GitHub 同步'));assert(syncHtml.includes('当前未启用'));assert(syncHtml.includes('data-action="save-sync-settings"'));assert(syncHtml.includes('data-action="sync-github" disabled'));assert(syncHtml.includes('data-action="clear-github-token" disabled'));assert(syncHtml.includes('Fine-grained Personal Access Token'));assert(syncHtml.includes('不需要在扩展中输入 GitHub 密码'));
  await t.syncGitHubNow();assert.equal(calls.githubSyncCalls,0,'disabled sync does not call GitHub');assert(document.getElementById('toast').textContent.includes('未启用'));
  const tokenInput=document.getElementById('github-sync-token');tokenInput.value='short';await t.saveGithubToken();assert.equal(calls.githubTokens.length,0);assert(document.getElementById('toast').textContent.includes('格式无效'));
  tokenInput.value='  github_pat_1234567890abcdef  ';await t.saveGithubToken();assert.equal(calls.githubTokens.at(-1),'github_pat_1234567890abcdef');assert.equal(tokenInput.value,'');assert.equal(tokenInput.placeholder,'已保存，输入新 Token 可替换');assert.equal(calls.githubConfigured,true);assert(!JSON.stringify(calls.settings).includes('github_pat'),'GitHub tokens use the dedicated secret API');
  data.settings.githubSyncEnabled=true;await t.refresh();context.location.hash='#sync';t.renderPage();syncHtml=document.getElementById('app').innerHTML;assert(syncHtml.includes('已启用'));assert(!syncHtml.includes('data-action="sync-github" disabled'));
  await t.syncGitHubNow();assert.equal(calls.githubSyncCalls,1);assert(document.getElementById('toast').textContent.includes('GitHub 同步完成'));
  await click({action:'clear-github-token'});assert.equal(calls.githubKeyClears,1);assert.equal(calls.githubConfigured,false);assert.equal(tokenInput.placeholder,'输入 fine-grained Personal Access Token');assert(document.getElementById('toast').textContent.includes('已清除'));
  assert(fs.readFileSync(path.join(__dirname,'..','dashboard.html'),'utf8').includes('data-nav="sync"'),'sync menu is present in the sidebar');
  console.log('PASS: dashboard routes, games, review quotas, timestamps, backups, video grouping/filtering, escaped titles, copied words, DeepSeek key settings, independent translation settings menu, six provider cards and optional GitHub sync UI.');
})().catch(error=>{console.error(error);process.exitCode=1;});
