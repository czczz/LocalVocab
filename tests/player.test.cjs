'use strict';
// Run from the extension directory: node tests/player.test.cjs
// No browser or npm dependencies. DOM mocks cover integration logic, not site layout.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');
class Element {
  constructor(tag) { this.tagName = tag.toUpperCase(); this.children = []; this.style = { setProperty(key, value) { this[key] = value; } }; this.dataset = {}; this.attributes = {}; this.classList = { toggle() {} }; this.isConnected = true; this.hidden = false; this.value = ''; this.textContent = ''; }
  append(...items) { this.children.push(...items); items.forEach(n => { if (n && typeof n === 'object') n.parentElement = this; }); }
  prepend(...items) { this.children.unshift(...items); }
  attachShadow() { return new Element('shadow'); }
  addEventListener(name, fn) { (this.listeners ||= {})[name] = fn; } removeEventListener() {}
  fire(name, event) { this.listeners[name]?.({preventDefault(){},stopPropagation(){},...event}); }
  setPointerCapture(id) { this.captured = id; } hasPointerCapture(id) { return this.captured === id; } releasePointerCapture() { this.captured = null; }
  setAttribute(k, v) { this.attributes[k] = v; }
  removeAttribute(k) { delete this.attributes[k]; }
  toggleAttribute(k, enabled) { if (enabled) this.attributes[k] = ''; else delete this.attributes[k]; }
  replaceChildren(...items) { this.children = items; }
  get childNodes() { return this.children; }
  focus() {} contains() { return false; }
  getBoundingClientRect() { return { left: 0, bottom: 600, width: 1000, height: 600 }; }
  querySelectorAll(selector) { const found = []; const visit = node => { for (const child of node.children || []) { if (child.tagName === 'INPUT' && (!selector.includes(':checked') || child.checked)) found.push(child); visit(child); } }; visit(this); return found; }
}
function setup(onTranslate, onLookup) {
  const sent = [], root = new Element('html'); let lookupType = 'word';
  const document = { documentElement: root, fullscreenElement: null, createElement: tag => new Element(tag), createTextNode: text => ({ textContent: text }), querySelectorAll: () => [], addEventListener() {}, hidden: false };
  const window = { innerHeight: 800, PV: { getState: async () => ({ settings: {}, words: [] }), saveSettings: async () => {}, addWord: async () => {} }, addEventListener() {}, postMessage() {}, getSelection: () => null };
  const context = { window, document, chrome: { runtime: { getURL: x => x, sendMessage(payload, callback) { sent.push(payload); if (payload.type === 'translate' && onTranslate) return onTranslate(payload, callback); if (payload.type === 'lookup' && onLookup) return onLookup(payload, callback); callback(payload.type === 'fetchTrack' ? { ok: true, text: 'WEBVTT\n\n00:00.000 --> 00:04.000\n官方译文\n' } : { ok: true, text: '翻译', translation: '释义', level: 'C1', type: lookupType }); } }, storage: { onChanged: { addListener() {} } } }, location: { href: 'https://www.youtube.com/watch?v=test', origin: 'https://www.youtube.com' }, console, Intl, URL, Map, Set, Promise, performance: { now: () => 10000 }, MutationObserver: class { observe() {} }, setInterval() {}, setTimeout() {}, clearTimeout() {}, DOMParser: class { parseFromString(text) { return { body: { textContent: text.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&') } }; } } };
  window.history = { state: null, replaceState(state, title, url) { context.location.href = url; } };
  const exports = `window.TEST={captureSceneTime,applySceneTime,parseCaptions,groupSentences,sentenceContext,clock,tokenize,matchesShortcut,attachVideo,updateSlow,restoreRate,setTimeline,hasLearningChallenge,shouldPause,boundedPosition,positionWidget,cardPlacement,positionCard,applySettings,applyCardTransparency,cardTransparencyInput,cardTransparencyValue,shell,popup,dragHandle,widget,selectTargetTrack,translate,lookup,tick,inferType, setSettings:s=>{settings={...defaults,...s}},setWords:w=>words=w,setTracks:t=>tracks=t,setLastTime:t=>lastTime=t,getSelection:()=>selection,targetText:()=>targetLine.textContent,saveSelection,setTargetCues:c=>targetCues=c,popupOpen:()=>!popup.hidden,contextText:()=>popupContext.textContent,captionText:()=>sourceLine.childNodes.map(n=>n.textContent).join(''),captionVisible:()=>!subtitle.hidden};`;
  const source = fs.readFileSync(path.join(__dirname, '..', 'content.js'), 'utf8').replace(/\}\)\(\);\s*$/, exports + '})();');
  vm.runInNewContext(source, context);
  return { t: window.TEST, sent, window, setLookupType: value => { lookupType = value; }, setURL: value => { context.location.href = value; }, getURL: () => context.location.href, setReference: value => { context.PV_CEFR = value; } };
}
async function main() {
  const { t, sent, setLookupType, setURL, getURL, setReference } = setup();
  await Promise.resolve(); await Promise.resolve();
  let count = 0;
  const test = (name, fn) => { fn(); count++; console.log('PASS ' + name); };
  test('timestamps, units and frame clock', () => { assert.equal(t.clock('01:02:03,400'), 3723.4); assert.equal(t.clock('1500ms'), 1.5); assert.equal(t.clock('00:00:01:15'), 1.5); });
  test('SRT decoding, VTT settings and invalid ranges', () => { assert.equal(t.parseCaptions('1\n00:00:01,000 --> 00:00:03,000\nHello &amp; world.\n')[0].text, 'Hello & world.'); assert.equal(t.parseCaptions('WEBVTT\n\n00:01.000 --> 00:03.500 align:center\nHello\n')[0].end, 3.5); assert.equal(t.parseCaptions('1\n00:00:04,000 --> 00:00:03,000\nInvalid\n').length, 0); });
  test('JSON3 fragments group into one sentence', () => { const list = t.parseCaptions(JSON.stringify({ events: [{ tStartMs: 0, dDurationMs: 1000, segs: [{ utf8: 'This is' }] }, { tStartMs: 1000, dDurationMs: 1000, segs: [{ utf8: 'a sentence.' }] }] })); assert.equal(list.length, 1); assert.equal(list[0].text, 'This is a sentence.'); assert.equal(list[0].end, 2); });
  test('rolling JSON3 prefix repeats are removed', () => { const list = t.groupSentences([{ start: 0, end: 3, text: 'We look forward' }, { start: 2, end: 4, text: 'look forward to it.' }]); assert.equal(list[0].text, 'We look forward to it.'); });
  test('nonoverlapping intentional repetition is kept', () => { const list = t.groupSentences([{ start: 0, end: 1, text: 'Never' }, { start: 1, end: 2, text: 'never give up.' }]); assert.equal(list[0].text, 'Never never give up.'); });
  test('groups split at duration limit and punctuation', () => { const fragments = Array.from({ length: 12 }, (_, i) => ({ start: i, end: i + 1, text: 'word' })); const list = t.groupSentences(fragments); assert(list.length >= 2); assert(list.every(c => c.end - c.start <= 8)); assert.equal(t.groupSentences([{ start: 0, end: 4, text: 'First sentence. Second sentence!' }]).length, 2); });
  test('single long event is bounded by duration and text length', () => { const list = t.groupSentences([{ start: 0, end: 30, text: 'This long caption has many words and should be split into several manageable groups without waiting thirty seconds for a pause' }]); assert(list.length >= 4); assert(list.every(c => c.end - c.start <= 8.001 && c.text.length <= 180)); });
  test('subtitle context joins fragments of one long sentence', () => {
    const timeline = [{ start: 0, end: 2, text: 'This is a very long' }, { start: 2, end: 4, text: 'sentence that continues' }, { start: 4, end: 5, text: 'across multiple captions.' }, { start: 5.2, end: 7, text: 'Next sentence.' }];
    const full = 'This is a very long sentence that continues across multiple captions.';
    assert.equal(t.sentenceContext(timeline[0], timeline), full);
    assert.equal(t.sentenceContext(timeline[1], timeline), full);
    assert.equal(t.sentenceContext(timeline[2], timeline), full);
    assert.equal(t.sentenceContext(timeline[3], timeline), 'Next sentence.');
  });
  test('subtitle context stops at pauses, sentence endings and does not copy the following sentence', () => {
    const paused = [{ start: 2.2, end: 4, text: 'Next unfinished' }, { start: 7, end: 8, text: 'after a pause.' }];
    assert.equal(t.sentenceContext(paused[0], paused), 'Next unfinished');
    const follow = [{ start: 2.2, end: 4, text: 'Next unfinished' }, { start: 4.2, end: 5, text: 'part after a short pause.' }];
    assert.equal(t.sentenceContext(follow[0], follow), 'Next unfinished part after a short pause.');
    const mixed = [{ start: 0, end: 2, text: 'Starts here' }, { start: 2, end: 4, text: 'and ends. Another sentence.' }];
    assert.equal(t.sentenceContext(mixed[0], mixed), 'Starts here and ends.');
    assert.equal(t.sentenceContext({ start: 0, end: Infinity, text: 'DOM caption only', dom: true }, mixed), 'DOM caption only');
  });
  test('long ASR caption segments are not merged into paragraphs', () => {
    const long = "as some of you might know I also injured myself a couple of weeks ago and it has really tested my patience as someone who likes to be very active it's been a bit of a struggle to accept that I do just need to slow down";
    assert(long.length >= 140);
    const timeline = [{ start: 0, end: 8, text: long }, { start: 8, end: 16, text: 'but I think the best part of having to slow down is that you are forced to find new activities to do' }];
    assert.equal(t.sentenceContext(timeline[0], timeline), long);
    const timed = [{ start: 0, end: 8, text: 'Short auto caption line' }, { start: 8, end: 10, text: 'next continuation words' }];
    assert.equal(t.sentenceContext(timed[0], timed), 'Short auto caption line');
    const short = [{ start: 0, end: 3, text: 'A short unfinished fragment' }, { start: 3, end: 8, text: 'that continues with a fairly long clause without any punctuation at all and keeps going until the context budget is reached' }, { start: 8, end: 10, text: 'and still continues with even more words' }];
    const result = t.sentenceContext(short[0], short);
    assert(result.length <= 240);
    assert(result.startsWith('A short unfinished fragment'));
  });
  const sentenceSetup = setup(); await new Promise(resolve => setImmediate(resolve));
  sentenceSetup.window.PV.getState = async () => ({ settings: { sourceLang: 'en', targetLang: 'zh-CN' }, words: [] });
  const sentenceTimeline = [{ start: 0, end: 2, text: 'This is a very long' }, { start: 2, end: 4, text: 'sentence that continues' }, { start: 4, end: 5, text: 'across multiple captions.' }];
  sentenceSetup.t.setTimeline(sentenceTimeline, 'test', 'test');
  await sentenceSetup.t.lookup('continues', -1, sentenceTimeline[1]);
  test('word card and saved word use the reconstructed full sentence', () => {
    const full = 'This is a very long sentence that continues across multiple captions.';
    assert.equal(sentenceSetup.t.getSelection().sentence, full);
    assert.equal(sentenceSetup.t.contextText(), full);
  });
  let smartLookupPayload = null;
  const smartSetup = setup(undefined, (payload, reply) => { smartLookupPayload = payload; reply({ ok: true, text: 'injured', translation: '受伤', sentence: 'I also injured myself a couple of weeks ago.' }); });
  await new Promise(resolve => setImmediate(resolve));
  const smartSettings = { sourceLang: 'en', targetLang: 'zh-CN', translationProvider: 'deepseek', smartSentence: true };
  smartSetup.window.PV.getState = async () => ({ settings: smartSettings, words: [] });
  smartSetup.t.setSettings(smartSettings);
  const smartTimeline = [{ start: 0, end: 2, text: 'as some of you might know' }, { start: 2, end: 4, text: 'I also injured myself' }, { start: 4, end: 6, text: 'a couple of weeks ago' }];
  smartSetup.t.setTimeline(smartTimeline, 'test', 'test');
  await smartSetup.t.lookup('injured', -1, smartTimeline[1]);
  test('AI sentence extraction sends nearby captions and uses the returned sentence', () => {
    assert(smartLookupPayload);
    assert(smartLookupPayload.sentenceWindow.includes('as some of you might know'));
    assert(smartLookupPayload.sentenceWindow.includes('a couple of weeks ago'));
    assert.equal(smartLookupPayload.activeSentence, 'I also injured myself');
    assert.equal(smartSetup.t.getSelection().sentence, 'I also injured myself a couple of weeks ago.');
    assert.equal(smartSetup.t.contextText(), 'I also injured myself a couple of weeks ago.');
  });
  test('local phrase recognition and category inference', () => { assert(t.tokenize('Please look forward to it.').some(p => p.phrase && p.text === 'look forward to')); assert.equal(t.inferType('look forward to'), 'phrasal'); assert.equal(t.inferType('by the way'), 'idiom'); });
  test('shortcut modifiers match exactly', () => { assert(t.matchesShortcut({ altKey: true, shiftKey: true, ctrlKey: false, metaKey: false, key: 'R' }, 'Alt+Shift+R')); assert(!t.matchesShortcut({ altKey: true, shiftKey: true, ctrlKey: true, metaKey: false, key: 'R' }, 'Alt+Shift+R')); });
  const video = new Element('video'); video.playbackRate = 1.5; video.currentTime = 1; video.paused = false; video.textTracks = []; video.pause = () => { video.paused = true; }; video.play = async () => { video.paused = false; };
  t.attachVideo(video);
  test('auto slow restores original user rate and follows selected levels', () => { t.setSettings({ autoSlow: true, slowLevels: ['C1'] }); t.setWords([{ text: 'complex', language: 'en', level: 'C1' }]); t.updateSlow({ text: 'A complex idea.' }); assert.equal(video.playbackRate, .75); t.restoreRate(); assert.equal(video.playbackRate, 1.5); t.setSettings({ autoSlow: true, slowLevels: ['B2'] }); t.updateSlow({ text: 'A complex idea.' }); assert.equal(video.playbackRate, 1.5); });
  test('smart pause only selects challenging sentences', () => { t.setSettings({ smartPause: true }); t.setLastTime(1.9); t.setTimeline([{ start: 0, end: 2, text: 'A complex idea.' }], 'test', 'test'); assert(t.shouldPause({ start: 0, end: 2, text: 'A complex idea.' }, null, 2)); assert(!t.shouldPause({ start: 0, end: 2, text: 'An easy sentence.' }, null, 2)); assert(t.hasLearningChallenge('We look forward to this.')); });
  t.setSettings({ sourceLang: 'en', targetLang: 'zh-CN' }); t.setTracks([{ language: 'zh-CN', url: 'https://example.com/zh.vtt' }]);
  await t.selectTargetTrack(); const before = sent.filter(p => p.type === 'translate').length;
  await t.translate({ start: 0, end: 4, text: 'Source text.' }, 'test');
  test('official target track avoids translation request', () => { assert.equal(t.targetText(), '官方译文'); assert.equal(sent.filter(p => p.type === 'translate').length, before); });
  await t.lookup('look forward to', -1, { start: 0, text: 'We look forward to this.' });
  test('generic lookup word response cannot downgrade recognized phrase', () => { assert.equal(t.getSelection().type, 'phrasal'); });
  setLookupType('collocation'); await t.lookup('look forward to', -1, { start: 0, text: 'We look forward to this.' });
  test('generic collocation response preserves local phrasal type', () => { assert.equal(t.getSelection().type, 'phrasal'); });
  test('user difficult flag triggers challenge without CEFR level', () => { t.setWords([{ text: 'ordinary', language: 'en', difficult: true }]); assert(t.hasLearningChallenge('An ordinary day.')); });
  test('CEFR reference can select an unsaved advanced word for smart pause', () => { t.setWords([]); setReference({ sophisticated: 'C1' }); assert(t.hasLearningChallenge('A sophisticated plan.')); });
  test('toolbar restores stored normalized position and stays in view', () => { t.widget.getBoundingClientRect=()=>({left:parseFloat(t.widget.style.left)||0,top:parseFloat(t.widget.style.top)||0,width:300,height:44});t.setSettings({toolbarPosition:{x:1,y:1}});t.positionWidget();assert.equal(t.widget.style.left,'716px');assert.equal(t.widget.style.top,'748px');t.positionWidget(-100,2000);assert.equal(t.widget.style.left,'8px');assert.equal(t.widget.style.top,'748px'); });
  test('toolbar handle moves with pointer and releases capture', () => { t.dragHandle.fire('pointerdown',{button:0,pointerId:7,clientX:10,clientY:750});t.dragHandle.fire('pointermove',{pointerId:7,clientX:210,clientY:450});assert.equal(t.widget.style.left,'208px');assert.equal(t.widget.style.top,'448px');t.dragHandle.fire('pointerup',{pointerId:7});assert.equal(t.dragHandle.captured,null); });
  test('unsaved reference lookup does not trigger auto slow', () => { t.setSettings({ autoSlow: true }); t.setWords([]); t.updateSlow({ text: 'We look forward to this.' }); assert.equal(video.playbackRate, 1.5); });
  t.setWords([{ text: 'look forward to', language: 'en', level: 'B2' }]); await t.lookup('look forward to', -1, { start: 0, text: 'We look forward to this.' });
  test('saved level takes priority over fresh reference lookup', () => { assert.equal(t.getSelection().level, 'B2'); });
  test('pvtime waits for metadata, seeks once and removes own URL parameter', () => { setURL('https://www.netflix.com/watch/123?pvtime=33&other=keep'); video.readyState = 0; video.duration = 100; t.captureSceneTime(); assert(!getURL().includes('pvtime')); assert(getURL().includes('other=keep')); assert.equal(t.applySceneTime(), false); video.readyState = 1; assert.equal(t.applySceneTime(), true); assert.equal(video.currentTime, 33); video.currentTime = 34; assert.equal(t.applySceneTime(), false); assert.equal(video.currentTime, 34); });
  test('pvtime rejects invalid or negative time and handles a later scene URL', () => { for (const value of ['-1', 'Infinity', 'nope', '']) { setURL('https://www.primevideo.com/detail/123?pvtime=' + value); t.captureSceneTime(); assert.equal(t.applySceneTime(), false); } setURL('https://www.primevideo.com/detail/123?pvtime=12'); t.captureSceneTime(); assert(t.applySceneTime()); assert.equal(video.currentTime, 12); });
  const live=setup();await Promise.resolve();await Promise.resolve();
  const liveSettings={replayOnSave:false,sourceLang:'en',targetLang:'zh-CN'};live.window.PV.getState=async()=>({settings:liveSettings,words:[]});live.t.setSettings(liveSettings);
  const liveVideo=new Element('video');Object.assign(liveVideo,{playbackRate:1,currentTime:.5,paused:false,textTracks:[],pause(){this.paused=true;},async play(){this.paused=false;}});live.t.attachVideo(liveVideo);
  live.t.setTimeline([{start:0,end:2,text:'First sentence.'},{start:2,end:3,text:'Second sentence.'},{start:4,end:5,text:'Third sentence.'}],'test','test');
  live.t.setTargetCues([{start:0,end:1,text:'第一句译文一'},{start:1,end:2,text:'第一句译文二'},{start:2,end:3,text:'第二句译文'},{start:4,end:5,text:'第三句译文'}]);live.t.tick();
  await live.t.lookup('First',-1,{start:0,text:'First sentence.'});await live.t.saveSelection();
  test('successful save resumes playback without closing card or seeking when replay is off',()=>{assert.equal(liveVideo.paused,false);assert.equal(liveVideo.currentTime,.5);assert(live.t.popupOpen());});
  liveVideo.currentTime=1.5;live.t.tick();
  test('saved lookup can remain open while translation advances within the same source cue',()=>{assert(live.t.popupOpen());assert.equal(live.t.captionText(),'First sentence.');assert.equal(live.t.targetText(),'第一句译文二');});
  liveVideo.currentTime=2.5;live.t.tick();
  test('source and translation advance with popup open while word context stays fixed',()=>{assert.equal(live.t.captionText(),'Second sentence.');assert.equal(live.t.targetText(),'第二句译文');assert.equal(live.t.getSelection().text,'First');assert.equal(live.t.getSelection().sentence,'First sentence.');assert.equal(live.t.contextText(),'First sentence.');assert(live.t.popupOpen());});
  liveVideo.currentTime=3.5;live.t.tick();
  test('caption gaps clear old subtitles while popup stays open',()=>{assert.equal(live.t.captionText(),'');assert.equal(live.t.targetText(),'');assert(!live.t.captionVisible());assert(live.t.popupOpen());});
  liveVideo.currentTime=4.5;live.t.tick();liveVideo.currentTime=.5;live.t.tick();
  test('seeking backwards updates subtitles without closing the saved word dialog',()=>{assert.equal(live.t.captionText(),'First sentence.');assert.equal(live.t.targetText(),'第一句译文一');assert(live.t.captionVisible());assert(live.t.popupOpen());});
  liveSettings.replayOnSave=true;liveVideo.currentTime=2.5;await live.t.lookup('Second',-1,{start:2,text:'Second sentence.'});await live.t.saveSelection();
  test('save with replay enabled starts playback near saved word and keeps card open',()=>{assert.equal(liveVideo.paused,false);assert.equal(liveVideo.currentTime,1.85);assert(live.t.popupOpen());});
  liveVideo.currentTime=6;live.t.tick();
  test('save replay continues playback after replay segment ends',()=>{assert.equal(liveVideo.paused,false);});
  live.window.PV.addWord=async()=>{throw Error('save failed');};await live.t.lookup('Third',-1,{start:4,text:'Third sentence.'});const failedTime=liveVideo.currentTime;await live.t.saveSelection();
  test('failed save leaves playback paused and keeps word card available',()=>{assert.equal(liveVideo.paused,true);assert.equal(liveVideo.currentTime,failedTime);assert(live.t.popupOpen());});
  const pendingTranslations = new Map();
  const fallback = setup(({ text }, reply) => pendingTranslations.set(text, reply));
  const flushMessages = () => new Promise(resolve => setImmediate(resolve));
  await flushMessages();
  const fallbackSettings = { replayOnSave: false, sourceLang: 'en', targetLang: 'zh-CN' };
  fallback.window.PV.getState = async () => ({ settings: fallbackSettings, words: [] });
  fallback.t.setSettings(fallbackSettings);
  const fallbackVideo = new Element('video');
  Object.assign(fallbackVideo, { playbackRate: 1, currentTime: .5, paused: false, textTracks: [], pause() { this.paused = true; }, async play() { this.paused = false; } });
  fallback.t.attachVideo(fallbackVideo);
  const firstCue = { start: 0, end: 2, text: 'First fallback cue.' };
  fallback.t.setTimeline([firstCue, { start: 2, end: 3, text: 'Previous fallback cue.' }, { start: 3, end: 4, text: 'Current fallback cue.' }, { start: 4, end: 5, text: 'Unavailable fallback cue.' }, { start: 5, end: 6, text: 'Error fallback cue.' }], 'test', 'test');
  fallback.t.tick();
  await fallback.t.lookup('First', -1, firstCue);
  pendingTranslations.get(firstCue.text)({ ok: true, text: '首句译文' });
  await flushMessages();
  test('pending machine translation appears when the word card opens before the response', () => {
    assert(fallback.t.popupOpen());
    assert.equal(fallback.t.targetText(), '首句译文');
  });
  await fallback.t.saveSelection();
  fallbackVideo.currentTime = 2.5; fallback.t.tick();
  fallbackVideo.currentTime = 3.5; fallback.t.tick();
  pendingTranslations.get('Current fallback cue.')({ ok: true, text: '当前译文' });
  pendingTranslations.get('Previous fallback cue.')({ ok: true, text: '上一句译文' });
  await flushMessages();
  test('machine translations follow playback without stale responses replacing the current subtitle', () => {
    assert.equal(fallbackVideo.paused, false);
    assert(fallback.t.popupOpen());
    assert.equal(fallback.t.targetText(), '当前译文');
    assert.equal(fallback.t.contextText(), firstCue.text);
  });
  fallbackVideo.currentTime = 4.5; fallback.t.tick();
  pendingTranslations.get('Unavailable fallback cue.')({ ok: false });
  await flushMessages();
  test('machine translation failure clears the loading state with the card open', () => {
    assert(fallback.t.popupOpen());
    assert.equal(fallback.t.targetText(), '翻译暂不可用 · 原文可继续查词');
  });
  fallbackVideo.currentTime = 5.5; fallback.t.tick();
  pendingTranslations.get('Error fallback cue.')({ ok: false, error: 'DeepSeek API Key 无效' });
  await flushMessages();
  test('translation backend errors are shown with the card open', () => {
    assert(fallback.t.popupOpen());
    assert.equal(fallback.t.targetText(), '翻译暂不可用：DeepSeek API Key 无效');
  });
  const dock=setup();await new Promise(resolve=>setImmediate(resolve));dock.window.innerWidth=1280;
  const dockSettings={};dock.window.PV.getState=async()=>({settings:dockSettings,words:[]});dock.window.PV.saveSettings=async patch=>Object.assign(dockSettings,patch);
  dock.t.widget.getBoundingClientRect=()=>({left:parseFloat(dock.t.widget.style.left)||0,top:parseFloat(dock.t.widget.style.top)||0,width:300,height:44});dock.t.popup.getBoundingClientRect=()=>({width:380,height:220});dock.t.positionWidget(500,100);
  await dock.t.lookup('example',-1,{start:0,text:'An example sentence.'});
  test('word card opens directly below the current toolbar',()=>{assert.equal(dock.t.popup.style.left,'420px');assert.equal(dock.t.popup.style.top,'152px');});
  test('open card moves together with the toolbar during pointer drag',()=>{dock.t.dragHandle.fire('pointerdown',{button:0,pointerId:8,clientX:510,clientY:110});dock.t.dragHandle.fire('pointermove',{pointerId:8,clientX:610,clientY:210});assert.equal(dock.t.popup.style.left,'520px');assert.equal(dock.t.popup.style.top,'252px');dock.t.dragHandle.fire('pointerup',{pointerId:8});});
  test('card flips above toolbar near bottom edge',()=>{dock.t.positionWidget(500,740);assert.equal(dock.t.popup.style.top,'512px');assert.equal(dock.t.popup.style.left,'420px');});
  test('card stays within left and right viewport edges',()=>{dock.t.positionWidget(8,100);assert.equal(dock.t.popup.style.left,'8px');dock.t.positionWidget(2000,100);assert.equal(dock.t.popup.style.left,'892px');});
  test('oversized card becomes scrollable on the side with more room',()=>{const p=dock.t.cardPlacement({left:500,top:300,width:300,height:44},{width:380,height:1000},1280,800);assert.equal(p.side,'below');assert.equal(p.y,352);assert.equal(p.maxHeight,440);assert(p.y+p.maxHeight<=792);});
  test('narrow viewport keeps card inside screen',()=>{const p=dock.t.cardPlacement({left:8,top:80,width:280,height:44},{width:304,height:400},320,240);assert.equal(p.x,8);assert(p.y>=8);assert(p.y+Math.min(400,p.maxHeight)<=232);});
  test('transparency defaults and slider preview only affect card background',()=>{dock.t.setSettings({});dock.t.applySettings();assert.equal(dock.t.shell.style['--pv-card-opacity'],'0.96');dock.t.cardTransparencyInput.value='60';dock.t.cardTransparencyInput.fire('input',{});assert.equal(dock.t.shell.style['--pv-card-opacity'],'0.4');assert.equal(dock.t.cardTransparencyValue.textContent,'60%');assert.equal(dock.t.popup.style.opacity,undefined);dock.t.applyCardTransparency(0);assert.equal(dock.t.shell.style['--pv-card-opacity'],'1');dock.t.applyCardTransparency(100);assert.equal(dock.t.shell.style['--pv-card-opacity'],'0');});
  dock.t.cardTransparencyInput.value='65';dock.t.cardTransparencyInput.fire('change',{});await new Promise(resolve=>setImmediate(resolve));
  test('transparency change is saved and reapplied from settings',()=>{assert.equal(dockSettings.cardTransparency,65);assert.equal(dock.t.shell.style['--pv-card-opacity'],'0.35');assert.equal(dock.t.cardTransparencyValue.textContent,'65%');});
  await bridgeTests(); count += 3;
  console.log(`\n${count} player checks passed. Real platform layout, TTML DOM parsing, and browser extension permissions require browser verification.`);
}
async function bridgeTests() {
  const posts = [];
  class XHR { open() {} send() {} addEventListener(name, fn) { this.loaded = fn; } }
  const response = text => ({ ok: true, headers: { get: () => null }, body: {}, clone: () => ({ body: { getReader: () => { let done = false; return { read: async () => done ? { done: true } : (done = true, { done: false, value: Buffer.from(text) }), releaseLock() {}, cancel: async () => {} }; } } }) });
  const window = { ytInitialPlayerResponse: { captions: { playerCaptionsTracklistRenderer: { captionTracks: [{ baseUrl: 'https://www.youtube.com/api/timedtext?lang=en', languageCode: 'en', name: { simpleText: 'English' } }] } } }, fetch: async () => response('WEBVTT\n\n00:01.000 --> 00:02.000\nHello'), postMessage: data => posts.push(data), addEventListener() {} };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'bridge.js'), 'utf8'), { window, location: { origin: 'https://www.youtube.com' }, document: { getElementById: () => null, addEventListener() {} }, XMLHttpRequest: XHR, Map, WeakMap, TextDecoder, console });
  assert(posts.some(p => p.kind === 'tracks' && p.tracks[0].language === 'en')); console.log('PASS bridge initial track discovery');
  await window.fetch('https://www.youtube.com/api/timedtext?lang=en'); await new Promise(resolve => setImmediate(resolve));
  assert(posts.some(p => p.kind === 'caption')); console.log('PASS bridge bounded fetch read');
  const xhr = new XHR(); xhr.open('GET', 'https://example.com/subtitle.vtt'); xhr.send(); xhr.status = 200; xhr.responseText = 'WEBVTT\n'; xhr.loaded();
  assert(posts.some(p => p.url === 'https://example.com/subtitle.vtt')); console.log('PASS bridge XHR capture');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
