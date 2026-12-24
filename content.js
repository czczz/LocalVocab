/* Polyglot video learning UI: native JS, isolated world, no remote scripts. */
(() => {
  'use strict';
  if (window.__pvContentLoaded) return;
  window.__pvContentLoaded = true;
  const PV = window.PV;
  if (!PV) { console.warn('[PV] shared.js must be injected before content.js'); return; }
  const defaults = { sourceLang: 'en', targetLang: 'zh-CN', fontSize: 24, subtitleColor: '#ffffff', translationColor: '#a7f3d0', subtitleBottom: 12, cardTransparency: 4, shadowing: false, smartPause: false, replayOnSave: true, replaySeconds: 3, autoSlow: false, slowRate: .75, slowLevels: ['C1', 'C2'], cinema: false, hideXray: true, shortcuts: { toggle: 'Alt+Shift+K', replay: 'Alt+Shift+R', save: 'Alt+Shift+S', nextWord: 'Alt+Shift+ArrowRight', previousWord: 'Alt+Shift+ArrowLeft', resume: 'Alt+Shift+P' } };
  let settings = { ...defaults }, words = [], video = null, enabled = true;
  let tracks = [], cues = [], cueSource = '', timelineKind = '', uploadName = '', pageURL = location.href;
  let active = null, activeKey = '', lastTime = 0, domText = '', domStart = 0, lastDOMRead = 0;
  let tokens = [], selectedIndex = -1, selection = null, lookupVersion = 0, lookupBusy = false;
  let pausedAt = '', replayUntil = 0, replayWasPlaying = false, replaySuppressUntil = 0;
  let baseRate = 1, appliedRate = null, loadVersion = 0, loading = false, loadedTrack = '';
  let trackAttempts = new Set(), nativeModes = new Map(), nativeTrackSignature = '', activeNativeTrack = null;
  let lastNativeProbe = 0, savedTexts = new Set(), savedPhrases = [], settingsOpen = false;
  let stateVersion = 0, statusOverride = '', toastTimer, restorePopupPlayback = false;
  let targetCues = [], targetLoadVersion = 0, targetTrackURL = '', targetTrackPromise = null, targetDisplayKey = '';
  let pendingSceneTime = null, draggingWidget = null;
  const translationCache = new Map(), translationPending = new Map();
  const localPhrases = ['a lot of', 'as well as', 'at least', 'at the same time', 'by the way', 'come up with', 'end up', 'figure out', 'find out', 'get along', 'get away with', 'get back', 'get over', 'give up', 'go ahead', 'in fact', 'in order to', 'in spite of', 'keep up with', 'kind of', 'look after', 'look for', 'look forward to', 'look into', 'look up', 'make sense', 'on the other hand', 'out of', 'pay attention to', 'pick up', 'put off', 'put up with', 'run into', 'set up', 'sort of', 'take care of', 'take off', 'take place', 'turn down', 'turn out', 'turn up', 'used to'];
  const localPhrasal = new Set(['come up with', 'end up', 'figure out', 'find out', 'get along', 'get away with', 'get back', 'get over', 'give up', 'go ahead', 'keep up with', 'look after', 'look for', 'look forward to', 'look into', 'look up', 'pick up', 'put off', 'put up with', 'run into', 'set up', 'take off', 'turn down', 'turn out', 'turn up']);
  const localIdioms = new Set(['by the way', 'on the other hand', 'make sense']);
  const inferType = text => localPhrasal.has(normalize(text)) ? 'phrasal' : localIdioms.has(normalize(text)) ? 'idiom' : /\s/.test(text) ? 'collocation' : 'word';
  const normalize = value => String(value || '').toLocaleLowerCase().replace(/[’]/g, "'").replace(/\s+/g, ' ').trim();
  const clean = value => String(value || '').replace(/\u200b/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  const el = (tag, cls, text) => { const node = document.createElement(tag); if (cls) node.className = cls; if (text !== undefined) node.textContent = text; return node; };
  const host = el('div'); host.id = 'pv-learning-root';
  const shadow = host.attachShadow({ mode: 'open' });
  const sheet = el('link'); sheet.rel = 'stylesheet'; sheet.href = chrome.runtime.getURL('content.css'); shadow.append(sheet);
  const shell = el('div', 'pv-shell'); shadow.append(shell);
  const widget = el('div', 'pv-widget');
  const brand = el('button', 'pv-brand', 'PV'); brand.title = '显示 / 隐藏学习字幕 (Alt+Shift+K)'; brand.setAttribute('aria-label', '切换学习字幕');
  const status = el('span', 'pv-status', '正在寻找视频…'); status.setAttribute('role', 'status');
  const replayButton = el('button', 'pv-icon', '↶'); replayButton.title = '回放 (Alt+Shift+R)';
  const resumeButton = el('button', 'pv-icon', '▶'); resumeButton.title = '继续播放 (Alt+Shift+P)';
  const settingsButton = el('button', 'pv-icon', '⚙'); settingsButton.title = '字幕与学习设置'; settingsButton.setAttribute('aria-label', '学习设置');
  const dashboardButton = el('button', 'pv-icon', '词库'); dashboardButton.title = '打开学习中心';
  const dragHandle = el('button', 'pv-icon pv-drag', '⠿'); dragHandle.title = '拖动工具条；双击恢复右上角'; dragHandle.setAttribute('aria-label', '拖动工具条');
   widget.append(dragHandle, brand, status, replayButton, resumeButton, settingsButton, dashboardButton); shell.append(widget);
  const subtitle = el('div', 'pv-subtitles'); subtitle.setAttribute('aria-label', '学习字幕');
  const sourceLine = el('div', 'pv-source'); const targetLine = el('div', 'pv-translation'); subtitle.append(sourceLine, targetLine); shell.append(subtitle);
  const popup = el('div', 'pv-popup'); popup.hidden = true; popup.setAttribute('role', 'dialog'); popup.setAttribute('aria-label', '单词与短语');
  const popupHeader = el('div', 'pv-popup-header');
  const popupWord = el('strong', 'pv-popup-word'); const closeButton = el('button', 'pv-icon', '×'); closeButton.setAttribute('aria-label', '关闭查词'); popupHeader.append(popupWord, closeButton);
  const popupMeta = el('div', 'pv-popup-meta'); const popupTranslation = el('div', 'pv-popup-translation');
  const popupSynonyms = el('div', 'pv-popup-synonyms'); const popupContext = el('div', 'pv-popup-context');
  const popupActions = el('div', 'pv-actions'); const pronounceButton = el('button', 'pv-button', '◖ 发音'); const saveButton = el('button', 'pv-button pv-primary', '＋ 保存');
  popupActions.append(pronounceButton, saveButton); popup.append(popupHeader, popupMeta, popupTranslation, popupSynonyms, popupContext, popupActions); shell.append(popup);
  const panel = el('section', 'pv-settings'); panel.hidden = true; panel.setAttribute('aria-label', '字幕设置');
  const panelHeader = el('div', 'pv-panel-header'); panelHeader.append(el('strong', '', '字幕与学习')); const panelClose = el('button', 'pv-icon', '×'); panelClose.setAttribute('aria-label', '关闭设置'); panelHeader.append(panelClose); panel.append(panelHeader);
  const controls = new Map();
  function setting(label, key, type, opts = {}) {
    const row = el('label', type === 'checkbox' ? 'pv-setting pv-check' : type === 'range' ? 'pv-setting pv-range-setting' : 'pv-setting'); row.append(el('span', '', label));
    const input = el('input'); input.type = type; input.dataset.setting = key;
    Object.entries(opts).forEach(([k, v]) => input.setAttribute(k, v));
    input.addEventListener('change', () => {
      let value = type === 'checkbox' ? input.checked : type === 'number' || type === 'range' ? Number(input.value) : input.value.trim();
      if (type === 'number' || type === 'range') { if (!Number.isFinite(value)) return; value = Math.max(Number(opts.min ?? -Infinity), Math.min(Number(opts.max ?? Infinity), value)); }
      if (!value && type === 'text') return;
      void changeSettings({ [key]: value });
    });
    row.append(input); controls.set(key, input); panel.append(row); return input;
  }
  setting('原文语言代码', 'sourceLang', 'text', { placeholder: 'en / ja / es', maxlength: 20 });
  setting('译文语言代码', 'targetLang', 'text', { placeholder: 'zh-CN / en', maxlength: 20 });
  setting('字幕字号', 'fontSize', 'number', { min: 12, max: 64, step: 1 });
  setting('字幕距底部 (%)', 'subtitleBottom', 'number', { min: 0, max: 70, step: 1 });
  setting('原文颜色', 'subtitleColor', 'color'); setting('译文颜色', 'translationColor', 'color');
  const cardTransparencyInput = setting('卡片背景透明度', 'cardTransparency', 'range', { min: 0, max: 100, step: 1 });
  cardTransparencyInput.title = '0% 为不透明，100% 为背景全透明；文字保持清晰';
  const cardTransparencyValue = el('output', 'pv-range-value'); cardTransparencyInput.parentElement.append(cardTransparencyValue);
  cardTransparencyInput.addEventListener('input', () => applyCardTransparency(Number(cardTransparencyInput.value)));
  setting('难词 / 习语句末暂停', 'smartPause', 'checkbox'); setting('每句跟读暂停', 'shadowing', 'checkbox');
  setting('保存后回放', 'replayOnSave', 'checkbox'); setting('回放秒数', 'replaySeconds', 'number', { min: 2, max: 8, step: 1 });
  setting('所选难度生词自动慢速', 'autoSlow', 'checkbox'); setting('慢速播放倍率', 'slowRate', 'number', { min: .5, max: .9, step: .05 });
  const levelRow = el('fieldset', 'pv-levels'); levelRow.append(el('legend', '', '自动慢速 / 难词暂停等级'));
  for (const level of ['A1', 'A2', 'B1', 'B2', 'C1', 'C2']) {
    const label = el('label', '', level); const checkbox = el('input'); checkbox.type = 'checkbox'; checkbox.value = level; checkbox.dataset.level = level;
    checkbox.addEventListener('change', () => { const selected = [...levelRow.querySelectorAll('input:checked')].map(n => n.value); void changeSettings({ slowLevels: selected }); });
    label.prepend(checkbox); levelRow.append(label);
  }
  panel.append(levelRow);
  setting('影院模式', 'cinema', 'checkbox'); setting('隐藏 Prime X-Ray', 'hideXray', 'checkbox');
  const uploadLabel = el('label', 'pv-upload pv-button', '导入本地 SRT / VTT 字幕'); const upload = el('input'); upload.type = 'file'; upload.accept = '.srt,.vtt,text/vtt,application/x-subrip'; uploadLabel.append(upload); panel.append(uploadLabel);
  const clearUploadButton = el('button', 'pv-button', '恢复平台字幕'); panel.append(clearUploadButton);
  const help = el('p', 'pv-help', '时间轴可定位；自动字幕分句内的切分时刻按文本长度估算。网页字幕只能尽力判断句末。短语虚线来自本地词组表；难度来自本地词表参考等级或已保存数据，未收录词不分级。可选中多个词查短语。影院模式下悬停播放器控制区可恢复控件。\n快捷键：Alt+Shift+K 开关，R 回放，S 保存，←/→ 选词，P 继续。'); panel.append(help); shell.append(panel);
  const toast = el('div', 'pv-toast'); toast.hidden = true; toast.setAttribute('role', 'status'); shell.append(toast);
  const nativeStyle = el('style'); nativeStyle.id = 'pv-native-style';
  nativeStyle.textContent = `html[data-pv-captions="on"] .ytp-caption-window-container,html[data-pv-captions="on"] .player-timedtext,html[data-pv-captions="on"] .atvwebplayersdk-captions-text,html[data-pv-captions="on"] .atvwebplayersdk-captions-overlay{opacity:0!important} html[data-pv-cinema="on"] #secondary,html[data-pv-cinema="on"] #comments,html[data-pv-cinema="on"] ytd-masthead{visibility:hidden!important} html[data-pv-cinema="on"] ytd-watch-flexy #primary{max-width:100%!important} html[data-pv-hide-xray="on"] .atvwebplayersdk-xray-container,html[data-pv-hide-xray="on"] [data-testid="xray-overlay"],html[data-pv-hide-xray="on"] .xrayQuickView{display:none!important} video[data-pv-native-hidden="on"]::cue{color:transparent!important;background:transparent!important}`;
  nativeStyle.textContent += 'html[data-pv-cinema="on"] .watch-video--bottom-controls:not(:hover):not(:focus-within),html[data-pv-cinema="on"] .watch-video--top-controls:not(:hover):not(:focus-within),html[data-pv-cinema="on"] .atvwebplayersdk-bottompanel-container:not(:hover):not(:focus-within),html[data-pv-cinema="on"] .atvwebplayersdk-top-panel-container:not(:hover):not(:focus-within){opacity:0!important}';
  function mount() { if (!document.documentElement) return; if (!nativeStyle.isConnected) document.documentElement.append(nativeStyle); const target = document.fullscreenElement || document.documentElement; if (host.parentElement !== target) target.append(host); }
  mount(); document.addEventListener('fullscreenchange', () => { mount(); positionWidget(); });
  function viewport() { return { width: window.innerWidth || document.documentElement.clientWidth || 1024, height: window.innerHeight || document.documentElement.clientHeight || 768 }; }
  function boundedPosition(x, y, width, height, vw, vh) {
    return { x: Math.max(8, Math.min(Math.max(8, vw - width - 8), x)), y: Math.max(8, Math.min(Math.max(8, vh - height - 8), y)) };
  }
  function cardPlacement(toolbar, card, vw, vh) {
    const top = Number(toolbar.top) || 0, bottom = top + toolbar.height;
    const below = Math.max(0, vh - 8 - bottom - 8), above = Math.max(0, top - 16);
    const side = card.height <= below ? 'below' : card.height <= above ? 'above' : below >= above ? 'below' : 'above';
    const space = side === 'below' ? below : above;
    // Very short viewports need the full height to keep a scrollable card usable.
    const maxHeight = space >= 80 ? space : Math.max(0, vh - 16);
    const height = Math.min(card.height, maxHeight);
    const pos = boundedPosition(toolbar.left + toolbar.width - card.width, side === 'below' ? bottom + 8 : top - height - 8, card.width, height, vw, vh);
    return { ...pos, maxHeight, side };
  }
  function positionCard() {
    if (popup.hidden) return;
    const area = viewport(); popup.style.maxHeight = `${Math.max(0, area.height - 16)}px`;
    const pos = cardPlacement(widget.getBoundingClientRect(), popup.getBoundingClientRect(), area.width, area.height);
    popup.style.left = `${pos.x}px`; popup.style.top = `${pos.y}px`; popup.style.right = 'auto'; popup.style.bottom = 'auto'; popup.style.maxHeight = `${pos.maxHeight}px`;
  }
  function applyCardTransparency(value) {
    const percentage = Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : defaults.cardTransparency;
    shell.style.setProperty('--pv-card-opacity', String((100 - percentage) / 100));
    cardTransparencyValue.textContent = `${percentage}%`;
  }
  function positionWidget(x, y) {
    if (draggingWidget && x === undefined) return;
    const area = viewport(), rect = widget.getBoundingClientRect(), stored = settings.toolbarPosition;
    if (x === undefined) {
      x = stored ? 8 + stored.x * Math.max(0, area.width - rect.width - 16) : area.width - rect.width - 16;
      y = stored ? 8 + stored.y * Math.max(0, area.height - rect.height - 16) : 16;
    }
    const pos = boundedPosition(x, y, rect.width, rect.height, area.width, area.height);
    widget.style.left = `${pos.x}px`; widget.style.top = `${pos.y}px`; widget.style.right = 'auto';
    positionCard();
    return pos;
  }
  function saveWidgetPosition() {
    const area = viewport(), rect = widget.getBoundingClientRect();
    const pos = { x: Math.max(0, Math.min(1, (rect.left - 8) / Math.max(1, area.width - rect.width - 16))), y: Math.max(0, Math.min(1, (rect.top - 8) / Math.max(1, area.height - rect.height - 16))) };
    settings.toolbarPosition = pos; void changeSettings({ toolbarPosition: pos });
  }
  dragHandle.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    const rect = widget.getBoundingClientRect(); draggingWidget = { id: event.pointerId, x: event.clientX, y: event.clientY, left: rect.left, top: rect.top };
    dragHandle.setPointerCapture(event.pointerId); event.preventDefault(); event.stopPropagation();
  });
  dragHandle.addEventListener('pointermove', event => {
    if (!draggingWidget || event.pointerId !== draggingWidget.id) return;
    positionWidget(draggingWidget.left + event.clientX - draggingWidget.x, draggingWidget.top + event.clientY - draggingWidget.y);
  });
  function finishWidgetDrag(event) {
    if (!draggingWidget || event.pointerId !== draggingWidget.id) return;
    const id = draggingWidget.id; draggingWidget = null;
    if (dragHandle.hasPointerCapture(id)) dragHandle.releasePointerCapture(id);
    saveWidgetPosition();
  }
  dragHandle.addEventListener('pointerup', finishWidgetDrag); dragHandle.addEventListener('pointercancel', finishWidgetDrag);
  dragHandle.addEventListener('lostpointercapture', finishWidgetDrag);
  dragHandle.addEventListener('dblclick', () => { settings.toolbarPosition = null; positionWidget(); void changeSettings({ toolbarPosition: null }); });
  dragHandle.addEventListener('keydown', event => {
    const delta = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] }[event.key];
    if (!delta) return; event.preventDefault(); event.stopPropagation(); const rect = widget.getBoundingClientRect(); positionWidget(rect.left + delta[0], rect.top + delta[1]); saveWidgetPosition();
  });
  window.addEventListener('resize', () => { positionWidget(); });
  const message = payload => new Promise(resolve => {
    try {
      chrome.runtime.sendMessage(payload, result => { const error = chrome.runtime.lastError; resolve(error ? { ok: false, error: error.message } : result || { ok: false, error: '后台未响应' }); });
    } catch (error) { resolve({ ok: false, error: error.message }); }
  });
  function notify(text) { toast.textContent = text; toast.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { toast.hidden = true; }, 3500); }
  function updateStatus() {
    const mode = !enabled ? '学习字幕已隐藏' : !video ? '正在寻找视频…' : statusOverride || (loading ? '正在加载字幕…' : cues.length ? `${uploadName ? '本地字幕' : timelineKind || '时间轴'} · ${cues.length} 条` : domText ? '网页字幕 · 句末暂停尽力匹配' : '暂无字幕 · 开启平台字幕或导入 SRT/VTT');
    status.textContent = mode; status.title = mode; brand.classList.toggle('pv-off', !enabled);
    positionWidget();
  }
  async function refreshState() {
    const version = ++stateVersion;
    try {
      const state = await PV.getState(); if (version !== stateVersion || !state) return;
      const oldSource = settings.sourceLang, oldTarget = settings.targetLang;
      settings = { ...defaults, ...(state.settings || {}), shortcuts: { ...defaults.shortcuts, ...(state.settings?.shortcuts || {}) } };
      words = Array.isArray(state.words) ? state.words : Object.values(state.words || {});
      savedTexts = new Set(words.filter(w => !w.language || w.language === settings.sourceLang).map(w => normalize(w.text)));
      savedPhrases = [...savedTexts].filter(t => /\s/.test(t));
      applySettings();
      if (oldSource !== settings.sourceLang && !uploadName) { resetTimeline(); void selectTrack(); }
      if (oldTarget !== settings.targetLang || oldSource !== settings.sourceLang) { translationCache.clear(); activeKey = ''; targetLoadVersion++; targetCues = []; targetTrackURL = ''; targetDisplayKey = ''; void selectTargetTrack(); }
      if (active) renderCue(active, true);
    } catch (error) { notify(`无法读取学习设置：${error.message}`); }
  }
  async function changeSettings(patch) {
    try { await PV.saveSettings(patch); await refreshState(); } catch (error) { notify(`设置保存失败：${error.message}`); }
  }
  function applySettings() {
    const numeric = (value, fallback, min, max) => Number.isFinite(Number(value)) ? Math.max(min, Math.min(max, Number(value))) : fallback;
    shell.style.setProperty('--pv-font-size', `${numeric(settings.fontSize, 24, 12, 64)}px`);
    shell.style.setProperty('--pv-bottom', `${numeric(settings.subtitleBottom, 12, 0, 70)}%`);
    applyCardTransparency(numeric(settings.cardTransparency, defaults.cardTransparency, 0, 100));
    shell.style.setProperty('--pv-source-color', /^#[\da-f]{6}$/i.test(settings.subtitleColor) ? settings.subtitleColor : '#ffffff');
    shell.style.setProperty('--pv-target-color', /^#[\da-f]{6}$/i.test(settings.translationColor) ? settings.translationColor : '#a7f3d0');
    document.documentElement.toggleAttribute('data-pv-cinema', !!settings.cinema && enabled); if (settings.cinema && enabled) document.documentElement.setAttribute('data-pv-cinema', 'on');
    document.documentElement.toggleAttribute('data-pv-hide-xray', !!settings.hideXray && enabled); if (settings.hideXray && enabled) document.documentElement.setAttribute('data-pv-hide-xray', 'on');
    for (const [key, input] of controls) { if (input.type === 'checkbox') input.checked = !!settings[key]; else if (document.activeElement !== host || shadow.activeElement !== input) input.value = settings[key]; }
    for (const checkbox of levelRow.querySelectorAll('input')) checkbox.checked = (Array.isArray(settings.slowLevels) ? settings.slowLevels : defaults.slowLevels).includes(checkbox.value);
    if (!settings.autoSlow || !enabled) restoreRate();
    positionWidget();
  }
  function clock(value, frameRate = 30, tickRate = 1) {
    const text = String(value || '').trim().replace(',', '.');
    if (/^[\d.]+(?:ms|s|m|h|f|t)$/.test(text)) { const amount = parseFloat(text); const unit = text.match(/[a-z]+$/)[0]; return amount * ({ ms: .001, s: 1, m: 60, h: 3600, f: 1 / frameRate, t: 1 / tickRate }[unit]); }
    const parts = text.split(':').map(Number); if (parts.some(n => !Number.isFinite(n))) return NaN;
    if (parts.length === 4) return parts[0] * 3600 + parts[1] * 60 + parts[2] + parts[3] / frameRate;
    return parts.reduce((sum, part) => sum * 60 + part, 0);
  }
  function decodeText(text) { const doc = new DOMParser().parseFromString(`<body>${String(text).replace(/<br\s*\/?\s*>/gi, '\n')}</body>`, 'text/html'); return clean(doc.body.textContent); }
  // YouTube ASR can repeat the previous rolling line. Remove only overlapping
  // suffix/prefix text, then group fragments into bounded sentences.
  function groupSentences(fragments) {
    const deduped = []; let prior = null;
    for (const fragment of fragments) {
      let text = clean(fragment.text);
      if (!text) continue;
      if (prior && fragment.start < prior.end) {
        const before = prior.text.split(/\s+/), after = text.split(/\s+/); let overlap = 0;
        for (let n = Math.min(before.length, after.length); n > 0; n--) {
          if (normalize(before.slice(-n).join(' ')) === normalize(after.slice(0, n).join(' '))) { overlap = n; break; }
        }
        if (overlap) text = after.slice(overlap).join(' ');
      }
      prior = fragment;
      if (text) deduped.push({ ...fragment, text });
    }
    const grouped = []; let current = null;
    const flush = () => { if (current) grouped.push(current); current = null; };
    for (const fragment of deduped) {
      const sentences = fragment.text.match(/[^.!?。！？]+[.!?。！？]+["'”’）)]*|[^.!?。！？]+$/g) || [fragment.text];
      const maxChars = Math.max(1, Math.min(180, Math.floor(fragment.text.length * 8 / (fragment.end - fragment.start))));
      const chunks = [];
      for (let sentence of sentences) {
        while (sentence.length > maxChars) {
          let cut = maxChars; const space = sentence.lastIndexOf(' ', maxChars - 1);
          if (space > maxChars / 2) cut = space + 1;
          chunks.push(sentence.slice(0, cut)); sentence = sentence.slice(cut);
        }
        if (sentence) chunks.push(sentence);
      }
      let used = 0;
      for (const chunk of chunks) {
        const value = clean(chunk); if (!value) continue;
        const start = fragment.start + (fragment.end - fragment.start) * used / fragment.text.length;
        used += chunk.length;
        const end = fragment.start + (fragment.end - fragment.start) * used / fragment.text.length;
        if (current && (start - current.end > 1.2 || end - current.start > 8 || current.text.length + value.length > 180)) flush();
        if (!current) current = { start, end, text: value, grouped: true };
        else { current.text += (/^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(value) ? '' : ' ') + value; current.end = Math.max(current.end, end); }
        if (terminal(value)) flush();
      }
    }
    flush();
    // A rolling event can outlive its successor; sentence groups must not overlap.
    for (let i = 0; i < grouped.length - 1; i++) grouped[i].end = Math.min(grouped[i].end, grouped[i + 1].start);
    return grouped.filter(c => c.end > c.start);
  }
  function joinSubtitleParts(left, right) {
    if (!left) return right || '';
    if (!right) return left || '';
    return left + (/^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(right) ? '' : ' ') + right;
  }
  function sentencePieces(text) {
    return String(text || '').match(/[^.!?。！？\n]+(?:[.!?。！？]+["'”’）)]*)?/g) || [String(text || '')];
  }
  // Reconstruct a complete spoken sentence from consecutive subtitle cues without
  // crossing long pauses or adding text from the next sentence.
  function sentenceContext(context, timeline = cues) {
    const base = clean(context?.text);
    if (!base || context.dom || !Array.isArray(timeline) || !timeline.length) return base;
    let index = timeline.findIndex(cue => cue === context);
    if (index < 0) index = timeline.findIndex(cue => cue.text === context.text && Math.abs(cue.start - context.start) < 0.05);
    if (index < 0) return base;
    let start = index, end = index, merged = base, startTime = timeline[index].start, endTime = timeline[index].end;
    const maxGap = 2, maxDuration = 16, maxChars = 240;
    // Auto-generated captions often contain several spoken sentences without
    // punctuation. A long segment is already useful context; do not grow it into a paragraph.
    if (base.length >= 140 || endTime - startTime >= 7) return merged.trim();
    while (start > 0) {
      const previous = timeline[start - 1], current = timeline[start];
      if (current.start - previous.end > maxGap || terminal(previous.text)) break;
      const tail = sentencePieces(previous.text).at(-1) || '';
      const candidate = joinSubtitleParts(tail, merged);
      if (!tail || candidate.length > maxChars || endTime - previous.start > maxDuration) break;
      merged = candidate; start--; startTime = previous.start;
    }
    while (end < timeline.length - 1) {
      if (terminal(merged)) break;
      const current = timeline[end], next = timeline[end + 1];
      if (next.start - current.end > maxGap) break;
      const head = sentencePieces(next.text)[0] || '';
      const candidate = joinSubtitleParts(merged, head);
      if (!head || candidate.length > maxChars || next.end - startTime > maxDuration) break;
      merged = candidate; end++;
      endTime = Math.max(endTime, next.end);
    }
    return merged.trim();
  }
  function sentenceWindow(context, timeline = cues, maxChars = 1400) {
    if (!context || context.dom || !Array.isArray(timeline) || !timeline.length) return '';
    let index = timeline.findIndex(cue => cue === context);
    if (index < 0) index = timeline.findIndex(cue => cue.text === context.text && Math.abs(cue.start - context.start) < 0.05);
    if (index < 0) return '';
    let start = index, end = index, total = clean(timeline[index].text).length;
    for (let count = 0; count < 3 && start > 0; count++) {
      const length = clean(timeline[start - 1].text).length;
      if (total + length > maxChars) break;
      start--; total += length;
    }
    for (let count = 0; count < 3 && end < timeline.length - 1; count++) {
      const length = clean(timeline[end + 1].text).length;
      if (total + length > maxChars) break;
      end++; total += length;
    }
    return timeline.slice(start, end + 1).map(cue => clean(cue.text)).join(' ');
  }
  function parseCaptions(text) {
    if (typeof text !== 'string' || text.length > 4 * 1024 * 1024) return [];
    const trimmed = text.replace(/^\uFEFF/, '').trim(); const result = [];
    if (trimmed.startsWith('{')) {
      try { const json = JSON.parse(trimmed); const fragments = []; for (const item of json.events || []) { const value = clean((item.segs || []).map(s => s.utf8 || '').join('')); if (value) fragments.push({ start: Number(item.tStartMs) / 1000, end: (Number(item.tStartMs) + Number(item.dDurationMs || 2000)) / 1000, text: value }); } result.push(...groupSentences(fragments.filter(c => Number.isFinite(c.start) && Number.isFinite(c.end) && c.end > c.start).sort((a, b) => a.start - b.start))); } catch (_) {}
    } else if (trimmed.startsWith('<')) {
      const doc = new DOMParser().parseFromString(trimmed, 'application/xml');
      if (!doc.querySelector('parsererror')) {
        const root = doc.documentElement;
        const frameRate = Number(root.getAttribute('ttp:frameRate') || 30), tickRate = Number(root.getAttribute('ttp:tickRate') || 1);
        for (const node of doc.getElementsByTagName('*')) {
          if (node.localName !== 'p' && node.localName !== 'text') continue;
          let start, end;
          if (node.localName === 'text') { start = Number(node.getAttribute('start')); end = start + Number(node.getAttribute('dur') || 2); }
          else {
            let offset = 0;
            for (let parent = node.parentElement; parent && parent !== root; parent = parent.parentElement) { if (parent.hasAttribute('begin')) offset += clock(parent.getAttribute('begin'), frameRate, tickRate) || 0; }
            start = offset + clock(node.getAttribute('begin') || '0', frameRate, tickRate);
            const duration = node.getAttribute('dur'); end = node.hasAttribute('end') ? offset + clock(node.getAttribute('end'), frameRate, tickRate) : start + clock(duration || '2s', frameRate, tickRate);
          }
          const copy = node.cloneNode(true); for (const br of copy.getElementsByTagName('*')) { if (br.localName === 'br') br.replaceWith('\n'); }
          const value = clean(copy.textContent); if (value) result.push({ start, end, text: value });
        }
      }
    } else {
      const lines = trimmed.replace(/\r/g, '').split('\n');
      for (let i = 0; i < lines.length; i++) {
        const match = lines[i].match(/^\s*((?:\d+:)?\d{2}:\d{2}[.,]\d{1,3})\s*-->\s*((?:\d+:)?\d{2}:\d{2}[.,]\d{1,3})/);
        if (!match) continue;
        const body = []; while (++i < lines.length && lines[i].trim()) body.push(lines[i]);
        result.push({ start: clock(match[1]), end: clock(match[2]), text: decodeText(body.join('\n').replace(/<\d{2}:\d{2}[^>]*>/g, '')) });
      }
    }
    return result.filter(c => c.text && Number.isFinite(c.start) && Number.isFinite(c.end) && c.start >= 0 && c.end > c.start).sort((a, b) => a.start - b.start).slice(0, 40000).filter((c, i, list) => !i || c.start !== list[i - 1].start || c.text !== list[i - 1].text);
  }
  function setTimeline(list, source, kind) {
    if (!list.length) return false;
    cues = list; cueSource = source; timelineKind = kind; activeKey = ''; pausedAt = ''; statusOverride = ''; updateStatus(); return true;
  }
  function resetTimeline() { loadVersion++; targetLoadVersion++; targetCues = []; targetTrackURL = ''; targetTrackPromise = null; targetDisplayKey = ''; loading = false; cues = []; cueSource = ''; timelineKind = ''; loadedTrack = ''; activeKey = ''; active = null; pausedAt = ''; trackAttempts.clear(); nativeTrackSignature = ''; activeNativeTrack = null; lastNativeProbe = 0; setOwnCaption(false); }
  function matchTrack(language) {
    const code = normalize(language);
    return tracks.find(t => normalize(t.language) === code) || tracks.find(t => normalize(t.language).split('-')[0] === code.split('-')[0]);
  }
  function captionURL(value) {
    try { const parsed = new URL(value); if (/(^|\.)youtube\.com$/.test(parsed.hostname) && parsed.pathname.includes('timedtext')) parsed.searchParams.set('fmt', 'json3'); return parsed.href; } catch (_) { return value; }
  }
  function selectTargetTrack() {
    if (uploadName || settings.sourceLang === settings.targetLang) { targetCues = []; targetTrackPromise = null; return Promise.resolve(); }
    const candidate = matchTrack(settings.targetLang);
    if (!candidate || candidate.url === targetTrackURL) return targetTrackPromise || Promise.resolve();
    targetTrackURL = candidate.url; const version = ++targetLoadVersion;
    targetTrackPromise = (async () => {
      const result = await message({ type: 'fetchTrack', url: captionURL(candidate.url) });
      if (version !== targetLoadVersion) return;
      targetCues = result.ok ? parseCaptions(result.text) : []; targetDisplayKey = ''; activeKey = '';
    })().finally(() => { if (version === targetLoadVersion) targetTrackPromise = null; });
    return targetTrackPromise;
  }
  async function selectTrack() {
    if (uploadName || !tracks.length) return;
    void selectTargetTrack();
    const candidate = matchTrack(settings.sourceLang);
    if (!candidate) { if (!cues.length) statusOverride = `未找到 ${settings.sourceLang} 字幕 · 可更换语言或导入文件`; updateStatus(); return; }
    if (candidate.url === loadedTrack || trackAttempts.has(candidate.url)) return;
    trackAttempts.add(candidate.url); const version = ++loadVersion; loading = true; statusOverride = ''; updateStatus();
    // json3 yields precise timings on YouTube while other platforms retain original URLs.
    const response = await message({ type: 'fetchTrack', url: captionURL(candidate.url) });
    if (version !== loadVersion || uploadName) return;
    loading = false;
    if (response.ok && setTimeline(parseCaptions(response.text), candidate.url, `${candidate.language} 时间轴`)) loadedTrack = candidate.url;
    else { statusOverride = '字幕轨道加载失败 · 使用网页字幕或导入 SRT/VTT'; updateStatus(); }
  }
  window.addEventListener('message', event => {
    if (event.source !== window || event.origin !== location.origin || event.data?.source !== 'pv-bridge') return;
    const data = event.data;
    if (data.kind === 'tracks' && Array.isArray(data.tracks)) {
      const next = data.tracks.slice(0, 100).filter(t => typeof t.url === 'string' && /^https?:\/\//.test(t.url)).map(t => ({ url: t.url, language: String(t.language || ''), name: String(t.name || '') }));
      if (JSON.stringify(next) !== JSON.stringify(tracks)) { tracks = next; trackAttempts.clear(); void selectTrack(); }
    } else if (data.kind === 'caption' && !uploadName && typeof data.text === 'string' && data.text.length <= 2 * 1024 * 1024) {
      // On YouTube only accept the selected source language; do not replace it with translation requests.
      let lang = ''; try { const params = new URL(data.url).searchParams; lang = params.get('tlang') || params.get('lang') || ''; } catch (_) {}
      if (lang && normalize(lang).split('-')[0] === normalize(settings.targetLang).split('-')[0] && normalize(lang).split('-')[0] !== normalize(settings.sourceLang).split('-')[0]) {
        const list = parseCaptions(data.text); if (list.length) { targetCues = list; targetDisplayKey = ''; activeKey = ''; } return;
      }
      if (lang && normalize(lang).split('-')[0] !== normalize(settings.sourceLang).split('-')[0]) return;
      if (tracks.length && !lang && cues.length && cueSource !== data.url) return;
      const parsed = parseCaptions(data.text); if (parsed.length) setTimeline(parsed, String(data.url || ''), `${lang || '平台'} 时间轴`);
    }
  });
  function nativeTrackProbe() {
    if (!video || uploadName || (cues.length && !cueSource.startsWith('textTrack:'))) return;
    const all = Array.from(video.textTracks || []);
    const source = normalize(settings.sourceLang).split('-')[0];
    const track = all.find(t => /subtitles|captions/.test(t.kind) && normalize(t.language) === normalize(settings.sourceLang)) || all.find(t => /subtitles|captions/.test(t.kind) && normalize(t.language).split('-')[0] === source) || all.find(t => /subtitles|captions/.test(t.kind) && !t.language && t.mode === 'showing');
    if (!track) return;
    if (track.mode === 'disabled') { if (!nativeModes.has(track)) nativeModes.set(track, track.mode); try { track.mode = 'hidden'; } catch (_) {} }
    try {
      if (track.cues?.length) {
        const signature = `${all.indexOf(track)}:${track.cues.length}:${track.cues[track.cues.length - 1].endTime}`;
        if (signature !== nativeTrackSignature) { nativeTrackSignature = signature; activeNativeTrack = track; setTimeline(Array.from(track.cues).map(c => ({ start: c.startTime, end: c.endTime, text: decodeText(c.text) })).filter(c => c.text), `textTrack:${track.language}`, `${track.language || '原生'} 时间轴`); }
      }
    } catch (_) {}
  }
  function readDOMCaptions() {
    const selectors = ['.ytp-caption-segment', '.player-timedtext-text-container', '.atvwebplayersdk-captions-text', '.atvwebplayersdk-captions-overlay [class*="text"]', '[data-testid="subtitle-text"]'];
    for (const selector of selectors) {
      const nodes = [...document.querySelectorAll(selector)].filter(n => !host.contains(n) && n.getBoundingClientRect().width > 0);
      if (nodes.length) { const value = clean(nodes.map(n => n.textContent).join('\n')); if (value) return value; }
    }
    if (activeNativeTrack?.activeCues?.length) return clean(Array.from(activeNativeTrack.activeCues).map(c => c.text).join('\n'));
    return '';
  }
  function cueAt(time, timeline = cues) {
    let lo = 0, hi = timeline.length - 1, pos = -1;
    while (lo <= hi) { const mid = (lo + hi) >> 1; if (timeline[mid].start <= time) { pos = mid; lo = mid + 1; } else hi = mid - 1; }
    if (pos < 0) return null;
    const matches = [];
    for (let i = pos; i >= 0 && i > pos - 12; i--) { if (timeline[i].start <= time && timeline[i].end > time) matches.unshift(timeline[i]); }
    if (!matches.length) return null;
    return { start: Math.min(...matches.map(c => c.start)), end: Math.max(...matches.map(c => c.end)), text: [...new Set(matches.map(c => c.text))].join('\n'), index: pos };
  }
  function tokenize(text) {
    let parts;
    try { parts = [...new Intl.Segmenter(settings.sourceLang, { granularity: 'word' }).segment(text)].map(p => ({ text: p.segment, word: p.isWordLike })); }
    catch (_) { parts = text.split(/([\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*)/u).filter(Boolean).map(t => ({ text: t, word: /[\p{L}\p{N}]/u.test(t) })); }
    const lexicon = new Set([...localPhrases, ...savedPhrases]); const output = [];
    for (let i = 0; i < parts.length; i++) {
      if (!parts[i].word) { output.push(parts[i]); continue; }
      let end = i, phrase = '', best = null;
      for (let j = i, count = 0; j < parts.length && count < 7; j++) {
        if (parts[j].word) count++; else if (!/^\s+$/.test(parts[j].text)) break;
        phrase += parts[j].text;
        if (count > 1 && parts[j].word && lexicon.has(normalize(phrase))) best = { text: phrase, word: true, phrase: true, heuristic: !savedTexts.has(normalize(phrase)) }, end = j;
      }
      if (best) { output.push(best); i = end; } else output.push(parts[i]);
    }
    return output;
  }
  function renderCue(cue, force = false) {
    const key = cue ? `${cue.start}:${cue.end}:${cue.text}` : '';
    if (key === activeKey && !force) return;
    active = cue; activeKey = key;
    sourceLine.replaceChildren(); targetLine.textContent = ''; tokens = []; selectedIndex = -1;
    if (!cue || !enabled) { setOwnCaption(false); return; }
    for (const part of tokenize(cue.text)) {
      if (!part.word) { sourceLine.append(document.createTextNode(part.text)); continue; }
      const button = el('button', `pv-word${part.phrase ? ' pv-phrase' : ''}${savedTexts.has(normalize(part.text)) ? ' pv-saved' : ''}`, part.text);
      if (part.heuristic) button.title = '本地词组识别提示；查词确认含义';
      const index = tokens.length; tokens.push({ ...part, node: button });
      button.addEventListener('click', () => { const selected = shadow.getSelection?.() || window.getSelection(); if (selected && !selected.isCollapsed && clean(selected.toString()).length > part.text.length) return; void lookup(part.text, index, cue); }); sourceLine.append(button);
    }
    setOwnCaption(true); void translate(cue, key); updateSlow(cue);
  }
  function setOwnCaption(visible) {
    const own = !!visible && enabled && !!video;
    document.documentElement.toggleAttribute('data-pv-captions', own); if (own) document.documentElement.setAttribute('data-pv-captions', 'on');
    if (video) { if (own) video.setAttribute('data-pv-native-hidden', 'on'); else video.removeAttribute('data-pv-native-hidden'); }
    subtitle.hidden = !own;
  }
  async function translate(cue, key) {
    if (targetTrackPromise) { targetLine.textContent = '平台译文字幕加载中…'; await targetTrackPromise; if (key !== activeKey) return; }
    const official = cueAt(video?.currentTime ?? cue.start, targetCues);
    if (official) { targetLine.textContent = official.text; targetLine.title = '平台目标语言字幕'; return; }
    targetLine.title = '逐句翻译（平台目标语言字幕不可用或处于空隙）';
    const cacheKey = `${settings.sourceLang}\0${settings.targetLang}\0${cue.text}`;
    if (settings.sourceLang === settings.targetLang) return;
    if (translationCache.has(cacheKey)) { if (key === activeKey) targetLine.textContent = translationCache.get(cacheKey); return; }
    targetLine.textContent = '翻译中…';
    if (!translationPending.has(cacheKey)) translationPending.set(cacheKey, message({ type: 'translate', text: cue.text, source: settings.sourceLang, target: settings.targetLang }));
    const result = await translationPending.get(cacheKey); translationPending.delete(cacheKey);
    if (result.ok && typeof result.text === 'string') { translationCache.set(cacheKey, result.text); if (translationCache.size > 600) translationCache.delete(translationCache.keys().next().value); }
    // A word card keeps its own context. Subtitle results follow the active cue.
    if (key !== activeKey || cacheKey !== `${settings.sourceLang}\0${settings.targetLang}\0${cue.text}`) return;
    if (cueAt(video?.currentTime ?? cue.start, targetCues)) return;
    targetLine.textContent = result.ok ? String(result.text || '') : result.error ? `翻译暂不可用：${String(result.error).slice(0, 120)}` : '翻译暂不可用 · 原文可继续查词';
  }
  function selectWord(index) {
    if (!tokens.length) return;
    selectedIndex = (index + tokens.length) % tokens.length;
    tokens.forEach((t, i) => t.node.classList.toggle('pv-selected', i === selectedIndex));
    tokens[selectedIndex].node.focus({ preventScroll: true });
  }
  async function lookup(text, index = -1, context = active) {
    text = clean(text).slice(0, 200); if (!text || !context) return;
    if (index >= 0) selectWord(index);
    const request = ++lookupVersion; lookupBusy = true; const sentence = sentenceContext(context);
    const useSmartSentence = !!(settings.smartSentence && ['deepseek','openai'].includes(settings.translationProvider) && !context.dom && cues.length && !terminal(sentence));
    const windowText = useSmartSentence ? sentenceWindow(context) : '';
    selection = { text, translation: '', phonetic: '', level: settings.sourceLang.startsWith('en') ? (globalThis.PV_CEFR?.[text.toLowerCase()] || '') : '', synonyms: [], type: inferType(text), sentence, url: location.href, videoTitle: typeof document.title === 'string' ? document.title.replace(/\s+(?:-\s*YouTube|\|\s*(?:Netflix|Prime Video))\s*$/i, '').trim().slice(0, 300) : '', time: Math.max(0, context.start), language: settings.sourceLang };
    if (popup.hidden) restorePopupPlayback = !!video && !video.paused; if (video) video.pause();
    popupWord.textContent = text; popupMeta.textContent = '查词中…'; popupTranslation.textContent = ''; popupSynonyms.textContent = ''; popupContext.textContent = sentence; popup.hidden = false; saveButton.disabled = false; saveButton.textContent = savedTexts.has(normalize(text)) ? '✓ 已保存' : '＋ 保存';
    positionCard();
    const saved = words.find(w => normalize(w.text) === normalize(text) && (!w.language || w.language === settings.sourceLang));
    const result = await message({ type: 'lookup', text, source: settings.sourceLang, target: settings.targetLang, sentenceWindow: windowText, activeSentence: context.text });
    if (request !== lookupVersion) return;
    lookupBusy = false;
    if (result.ok) {
      const smartSentence = typeof result.sentence === 'string' && result.sentence.trim() ? result.sentence.trim().slice(0, 500) : '';
      selection = { ...selection, ...(smartSentence ? { sentence: smartSentence } : {}), translation: String(result.translation || ''), phonetic: String(result.phonetic || ''), level: String(saved?.level || result.level || ''), synonyms: Array.isArray(result.synonyms) ? result.synonyms.map(String).slice(0, 20) : [], type: ['word', 'idiom', 'phrasal', 'collocation'].includes(result.type) && !((result.type === 'word' && selection.type !== 'word') || (result.type === 'collocation' && ['idiom', 'phrasal'].includes(selection.type))) ? result.type : selection.type };
    } else if (saved) selection = { ...selection, translation: saved.translation || '', phonetic: saved.phonetic || '', level: saved.level || '', synonyms: saved.synonyms || [], type: saved.type || selection.type };
    popupMeta.textContent = [selection.phonetic, selection.level ? `${selection.level}${saved?.level ? '' : '（参考）'}` : '', ({ word: '单词', idiom: '习语', phrasal: '动词短语', collocation: '搭配' })[selection.type]].filter(Boolean).join(' · ');
    popupTranslation.textContent = selection.translation || (result.ok ? '暂无释义，可保存原文' : `查词失败：${String(result.error || '网络不可用').slice(0, 180)}。仍可保存原文。`);
    popupSynonyms.textContent = selection.synonyms.length ? `近义：${selection.synonyms.join(' · ')}` : '';
    popupContext.textContent = selection.sentence;
    positionCard();
    updateSlow(active);
  }
  function closePopup(resume = false) {
    lookupVersion++; lookupBusy = false; popup.hidden = true;
    const shouldPlay = resume && restorePopupPlayback; restorePopupPlayback = false;
    const current = active; activeKey = ''; renderCue(current);
    if (shouldPlay) resumePlayback();
  }
  async function saveSelection() {
    if (!selection) { if (tokens.length) await lookup(tokens[Math.max(0, selectedIndex)].text, Math.max(0, selectedIndex)); else { notify('先选择字幕中的单词或短语'); return; } }
    if (!selection) return;
    if (lookupBusy) { notify('查词尚未完成，请稍后保存'); return; }
    saveButton.disabled = true; const item = { ...selection, synonyms: [...selection.synonyms] };
    try {
      await PV.addWord(item); await refreshState(); saveButton.textContent = '✓ 已保存'; notify(`已保存「${item.text}」`);
      restorePopupPlayback = false;
      if (settings.replayOnSave && video) replay(item.time, true);
      else resumePlayback();
    } catch (error) { notify(`保存失败：${error.message}`); }
    finally { saveButton.disabled = false; }
  }
  function pronounce() {
    if (!selection || !('speechSynthesis' in window)) { notify('此浏览器未提供语音朗读'); return; }
    const utterance = new SpeechSynthesisUtterance(selection.text); utterance.lang = selection.language || settings.sourceLang; utterance.rate = .85;
    utterance.onerror = () => notify('发音不可用，请检查浏览器语音支持'); speechSynthesis.cancel(); speechSynthesis.speak(utterance);
  }
  function restoreRate(target = video) { if (target && appliedRate !== null) { try { if (Math.abs(target.playbackRate - appliedRate) < .01) target.playbackRate = baseRate; } catch (_) {} } appliedRate = null; }
  function updateSlow(cue) {
    if (!video) return;
    const known = words;
    const difficult = !!cue && known.some(w => (Array.isArray(settings.slowLevels) ? settings.slowLevels : defaults.slowLevels).includes(w.level) && normalize(w.text) && (!w.language || w.language === settings.sourceLang) && normalize(cue.text).includes(normalize(w.text)));
    if (!enabled || !settings.autoSlow || !difficult) { restoreRate(); return; }
    const rate = Math.max(.5, Math.min(.9, Number(settings.slowRate) || .75));
    if (appliedRate === null) baseRate = video.playbackRate;
    const target = Math.min(baseRate, rate); appliedRate = target;
    if (Math.abs(video.playbackRate - target) > .01) video.playbackRate = target;
  }
  function onRateChange() { if (!video) return; if (appliedRate === null) baseRate = video.playbackRate; else if (Math.abs(video.playbackRate - appliedRate) > .01) { baseRate = video.playbackRate; appliedRate = null; } }
  function onSeeking() { pausedAt = ''; replaySuppressUntil = performance.now() + 600; activeKey = ''; lastTime = video?.currentTime || 0; }
  function attachVideo(next) {
    if (video === next) return;
    if (video) { restoreRate(); video.removeEventListener('ratechange', onRateChange); video.removeEventListener('seeking', onSeeking); video.removeAttribute('data-pv-native-hidden'); }
    for (const [track, mode] of nativeModes) { try { track.mode = mode; } catch (_) {} } nativeModes.clear();
    video = next; nativeTrackSignature = ''; activeNativeTrack = null; lastNativeProbe = 0; lastTime = next?.currentTime || 0; activeKey = ''; pausedAt = ''; replayUntil = 0;
    if (next) { baseRate = next.playbackRate; next.addEventListener('ratechange', onRateChange); next.addEventListener('seeking', onSeeking); }
    if (cueSource.startsWith('textTrack:')) { cues = []; cueSource = ''; }
    setOwnCaption(false); updateStatus();
  }
  function findVideo() {
    const candidates = [...document.querySelectorAll('video')].filter(v => v.isConnected);
    candidates.sort((a, b) => { const score = v => { const r = v.getBoundingClientRect(); return (r.width > 50 && r.height > 50 ? r.width * r.height : 0) + (!v.paused ? 100000 : 0); }; return score(b) - score(a); });
    attachVideo(candidates[0] || null);
  }
  function replay(contextTime, continuePlaying = false) {
    if (!video) { notify('未找到视频'); return; }
    const seconds = Math.max(2, Math.min(8, Number(settings.replaySeconds) || 3));
    const now = video.currentTime; const start = Number.isFinite(contextTime) ? Math.max(0, contextTime - .15) : Math.max(0, now - seconds);
    replayUntil = Math.min(Number.isFinite(video.duration) ? video.duration : Infinity, Math.max(now, start + seconds)); replayWasPlaying = continuePlaying || !video.paused;
    replaySuppressUntil = performance.now() + 1000; pausedAt = ''; video.currentTime = start;
    void video.play().catch(() => notify('浏览器阻止了播放，请点击视频继续'));
  }
  function resumePlayback() { if (!video) return; pausedAt = active ? `${active.start}:${active.text}` : pausedAt; replaySuppressUntil = performance.now() + 800; replayUntil = 0; void video.play().catch(() => notify('请点击视频以继续播放')); }
  function terminal(text) { return /[.!?。！？…]["'”’）)]*\s*$/.test(text); }
  function hasLearningChallenge(text) {
    const sentence = normalize(text);
    const levels = Array.isArray(settings.slowLevels) ? settings.slowLevels : defaults.slowLevels;
    const known = [...words, ...(selection?.text ? [selection] : [])];
    if (known.some(w => normalize(w.text) && (!w.language || w.language === settings.sourceLang) && sentence.includes(normalize(w.text)) && (w.difficult === true || levels.includes(w.level) || ['idiom', 'phrasal'].includes(w.type)))) return true;
    const lexical = sentence.replace(/[^\p{L}\p{N}'\s]/gu, ' ').replace(/\s+/g, ' ').trim();
    const reference = globalThis.PV_CEFR || {};
    if (lexical.split(' ').some(token => { const item = reference[token]; return ['C1', 'C2'].includes(typeof item === 'string' ? item : item?.level); })) return true;
    return localPhrases.some(phrase => ['idiom', 'phrasal'].includes(inferType(phrase)) && (` ${lexical} `).includes(` ${phrase} `));
  }
  function shouldPause(cue, next, time) {
    if (!cue || !enabled || !video || video.paused || !popup.hidden || !(settings.smartPause || settings.shadowing) || performance.now() < replaySuppressUntil || replayUntil) return false;
    if (Math.abs(time - lastTime) > 1.5) return false;
    const id = `${cue.start}:${cue.text}`; if (id === pausedAt) return false;
    if (settings.smartPause && !settings.shadowing && (!terminal(cue.text) || !hasLearningChallenge(cue.text))) return false;
    if (cues.length && (time < cue.end - .04 || lastTime > cue.end + .5)) return false;
    if (!cues.length && next?.text === cue.text) return false;
    pausedAt = id; return true;
  }
  function captureSceneTime() {
    try {
      const url = new URL(location.href); if (!url.searchParams.has('pvtime')) return;
      const raw = url.searchParams.get('pvtime'); const seconds = Number(raw);
      pendingSceneTime = raw.trim() && Number.isFinite(seconds) && seconds >= 0 ? seconds : null;
      url.searchParams.delete('pvtime');
      if (window.history?.replaceState) { window.history.replaceState(window.history.state, '', url.href); pageURL = location.href; }
    } catch (_) { pendingSceneTime = null; }
  }
  function applySceneTime() {
    if (pendingSceneTime === null || !video || video.readyState < 1 || !Number.isFinite(video.duration) || video.duration <= 0) return false;
    try { video.currentTime = Math.min(pendingSceneTime, Math.max(0, video.duration - .05)); pendingSceneTime = null; pausedAt = ''; activeKey = ''; replaySuppressUntil = performance.now() + 1000; return true; } catch (_) { return false; }
  }
  function tick() {
    if (location.href !== pageURL) {
      pageURL = location.href; tracks = []; if (!uploadName) resetTimeline(); else { uploadName = ''; resetTimeline(); notify('视频页面已切换，请为新视频重新导入字幕'); }
      closePopup(); statusOverride = ''; domText = ''; pendingSceneTime = null; captureSceneTime(); window.postMessage({ source: 'pv-content', kind: 'requestTracks' }, location.origin);
    }
    mount(); if (!video?.isConnected) findVideo();
    if (!video) { updateStatus(); return; }
    applySceneTime();
    const rect = video.getBoundingClientRect();
    subtitle.style.left = `${rect.left + rect.width / 2}px`;
    subtitle.style.bottom = `${Math.max(0, window.innerHeight - rect.bottom + rect.height * Math.max(0, Math.min(70, Number.isFinite(Number(settings.subtitleBottom)) ? Number(settings.subtitleBottom) : 12)) / 100)}px`;
    subtitle.style.width = `${Math.min(1100, Math.max(0, rect.width * .94))}px`;
    const now = performance.now(), time = video.currentTime;
    if (now - lastNativeProbe > 1800) { lastNativeProbe = now; nativeTrackProbe(); }
    if (now - lastDOMRead > 150) { lastDOMRead = now; const value = readDOMCaptions(); if (value !== domText) { domText = value; domStart = time; } }
    const next = cues.length ? cueAt(time) : domText ? { start: domStart, end: Infinity, text: domText, dom: true } : null;
    if (shouldPause(active, next, time)) { video.pause(); notify(cues.length ? '句末暂停 · Alt+Shift+P 继续' : '网页字幕变化处暂停（尽力匹配）'); }
    if (replayUntil && time >= replayUntil) { replayUntil = 0; if (!replayWasPlaying) video.pause(); }
    renderCue(next); if (!next) restoreRate();
    if (next && enabled && targetCues.length) {
      const translated = cueAt(time, targetCues); const displayKey = translated ? `${translated.start}:${translated.text}` : `gap:${activeKey}`;
      if (displayKey !== targetDisplayKey) { targetDisplayKey = displayKey; void translate(next, activeKey); }
    }
    // Keep native subtitles available at every gap and whenever the learning UI is disabled.
    setOwnCaption(!!next && enabled && sourceLine.childNodes.length > 0);
    lastTime = time; updateStatus();
  }
  brand.addEventListener('click', () => { enabled = !enabled; if (!enabled) { closePopup(); restoreRate(); } activeKey = ''; applySettings(); tick(); });
  replayButton.addEventListener('click', () => replay()); resumeButton.addEventListener('click', resumePlayback);
  const toggleSettings = open => { settingsOpen = typeof open === 'boolean' ? open : !settingsOpen; panel.hidden = !settingsOpen; settingsButton.setAttribute('aria-expanded', String(settingsOpen)); };
  settingsButton.addEventListener('click', () => toggleSettings()); panelClose.addEventListener('click', () => toggleSettings(false));
  dashboardButton.addEventListener('click', async () => { const result = await message({ type: 'openDashboard', hash: '#words' }); if (!result.ok) notify(result.error || '无法打开学习中心'); });
  closeButton.addEventListener('click', () => closePopup(true)); pronounceButton.addEventListener('click', pronounce); saveButton.addEventListener('click', () => { void saveSelection(); });
  upload.addEventListener('change', async () => {
    const file = upload.files?.[0]; if (!file) return;
    if (file.size > 4 * 1024 * 1024) { notify('字幕文件需小于 4 MB'); upload.value = ''; return; }
    try {
      const list = parseCaptions(await file.text()); if (!list.length) { notify('未识别到有效 SRT/VTT 时间码'); return; }
      loadVersion++; loading = false; uploadName = file.name; setTimeline(list, `upload:${file.name}`, '本地时间轴'); notify(`已载入 ${list.length} 条字幕；时间码以视频开头为准`);
    } catch (error) { notify(`读取字幕失败：${error.message}`); } finally { upload.value = ''; }
  });
  clearUploadButton.addEventListener('click', () => { uploadName = ''; resetTimeline(); statusOverride = ''; nativeTrackProbe(); void selectTrack(); window.postMessage({ source: 'pv-content', kind: 'requestTracks' }, location.origin); notify('已恢复平台字幕检测'); });
  sourceLine.addEventListener('mouseup', () => {
    setTimeout(() => {
      const range = shadow.getSelection?.() || window.getSelection(); if (!range || range.isCollapsed) return;
      const text = clean(range.toString()); if (text && text.length <= 200 && /\s/.test(text) && active && active.text.includes(text)) void lookup(text, -1, active);
    }, 0);
  });
  function matchesShortcut(event, combo) {
    const items = String(combo || '').split('+'); const key = items.pop(); if (!key) return false;
    const mods = new Set(items.map(s => s.toLowerCase()));
    return event.altKey === mods.has('alt') && event.shiftKey === mods.has('shift') && event.ctrlKey === (mods.has('ctrl') || mods.has('control')) && event.metaKey === (mods.has('meta') || mods.has('cmd')) && event.key.toLowerCase() === key.toLowerCase();
  }
  document.addEventListener('keydown', event => {
    const path = event.composedPath(); if (path.some(n => n?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(n?.tagName || ''))) return;
    if (event.key === 'Escape') { if (!popup.hidden) closePopup(true); else toggleSettings(false); return; }
    if (event.repeat) return;
    const action = Object.keys(settings.shortcuts).find(name => matchesShortcut(event, settings.shortcuts[name])); if (!action) return;
    event.preventDefault(); event.stopPropagation();
    if (action === 'toggle') brand.click();
    else if (action === 'replay') replay();
    else if (action === 'resume') { if (!popup.hidden) closePopup(); resumePlayback(); }
    else if (action === 'save') { if (popup.hidden) { if (tokens.length) void lookup(tokens[Math.max(0, selectedIndex)].text, Math.max(0, selectedIndex)).then(saveSelection); else notify('当前没有可保存的字幕词'); } else void saveSelection(); }
    else if (action === 'nextWord' || action === 'previousWord') { const direction = action === 'nextWord' ? 1 : -1; const previousIndex = selectedIndex; if (!popup.hidden) closePopup(); selectWord(previousIndex < 0 ? direction > 0 ? 0 : tokens.length - 1 : previousIndex + direction); }
  }, true);
  chrome.storage?.onChanged?.addListener((changes, area) => { if (area === 'local' || area === 'sync') void refreshState(); });
  window.addEventListener('yt-navigate-finish', () => { if (!uploadName) { tracks = []; resetTimeline(); } window.postMessage({ source: 'pv-content', kind: 'requestTracks' }, location.origin); findVideo(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { findVideo(); void refreshState(); } });
  window.addEventListener('pagehide', () => { restoreRate(); for (const [track, mode] of nativeModes) { try { track.mode = mode; } catch (_) {} } });
  const observer = new MutationObserver(() => { if (!video?.isConnected || !host.isConnected) { findVideo(); mount(); } });
  if (document.documentElement) observer.observe(document.documentElement, { childList: true, subtree: true });
  captureSceneTime(); void refreshState(); findVideo(); window.postMessage({ source: 'pv-content', kind: 'requestTracks' }, location.origin);
  setInterval(tick, 100); setInterval(findVideo, 2500);
})();
