/* Page-world caption discovery. No extension APIs or page credentials leave this bridge. */
(() => {
  'use strict';
  if (window.__pvCaptionBridge) return;
  window.__pvCaptionBridge = true;
  const MAX = 2 * 1024 * 1024;
  const seen = new Map();
  const relevant = url => /(?:timedtext|caption|subtitle|\.vtt(?:[?#]|$)|\.ttml(?:[?#]|$)|\.dfxp(?:[?#]|$))/i.test(String(url));
  const post = data => window.postMessage({ source: 'pv-bridge', ...data }, location.origin);
  function tracksFrom(data) {
    if (!data || typeof data !== 'object') return;
    const list = data.captions?.playerCaptionsTracklistRenderer?.captionTracks;
    if (!Array.isArray(list)) return;
    const tracks = list.slice(0, 100).filter(t => typeof t.baseUrl === 'string').map(t => ({
      url: t.baseUrl, language: String(t.languageCode || ''),
      name: String(t.name?.simpleText || t.name?.runs?.map(r => r.text || '').join('') || t.languageCode || ''),
    }));
    if (tracks.length) post({ kind: 'tracks', tracks });
  }
  function consume(url, text) {
    if (typeof text !== 'string' || !text || text.length > MAX) return;
    const key = String(url);
    if (/\/youtubei\/v1\/player|\/get_video_info/i.test(key)) {
      try { tracksFrom(JSON.parse(text)); } catch (_) { /* Not a JSON player response. */ }
    }
    if (!relevant(key)) return;
    if (!/^(?:\s*WEBVTT|\s*\{|\s*<|\s*\d)/.test(text)) return;
    const fingerprint = text.length + ':' + text.slice(0, 100) + text.slice(-100);
    if (seen.get(key) === fingerprint) return;
    seen.set(key, fingerprint);
    if (seen.size > 40) seen.delete(seen.keys().next().value);
    post({ kind: 'caption', url: key, text });
  }
  const originalFetch = window.fetch;
  window.fetch = function (...args) {
    const result = Reflect.apply(originalFetch, this, args);
    let url = '';
    try { url = String(args[0]?.url || args[0]); } catch (_) {}
    if (relevant(url) || /\/youtubei\/v1\/player/i.test(url)) {
      result.then(response => {
        const size = Number(response.headers.get('content-length'));
        if (!response.ok || size > MAX || !response.body) return;
        // Bound cloned stream reads, including responses without Content-Length.
        const reader = response.clone().body.getReader();
        const decoder = new TextDecoder();
        let bytes = 0, text = '';
        const read = async () => {
          try {
            while (true) {
              const part = await reader.read();
              if (part.done) break;
              bytes += part.value.byteLength;
              if (bytes > MAX) { await reader.cancel(); return; }
              text += decoder.decode(part.value, { stream: true });
            }
            text += decoder.decode(); consume(response.url || url, text);
          } catch (_) {} finally { reader.releaseLock(); }
        };
        void read();
      }).catch(() => {});
    }
    return result;
  };
  const originalOpen = XMLHttpRequest.prototype.open;
  const originalSend = XMLHttpRequest.prototype.send;
  const urls = new WeakMap();
  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    urls.set(this, String(url));
    return Reflect.apply(originalOpen, this, [method, url, ...rest]);
  };
  XMLHttpRequest.prototype.send = function (...args) {
    const url = urls.get(this) || '';
    if (relevant(url) || /\/youtubei\/v1\/player/i.test(url)) {
      this.addEventListener('load', () => {
        try {
          if (this.status < 200 || this.status >= 300) return;
          if (!this.responseType || this.responseType === 'text') consume(this.responseURL || url, this.responseText);
          else if (this.responseType === 'json') tracksFrom(this.response);
        } catch (_) {}
      }, { once: true });
    }
    return Reflect.apply(originalSend, this, args);
  };
  function inspect() {
    try { tracksFrom(window.ytInitialPlayerResponse); } catch (_) {}
    try {
      const player = document.getElementById('movie_player');
      if (typeof player?.getPlayerResponse === 'function') tracksFrom(player.getPlayerResponse());
    } catch (_) {}
  }
  window.addEventListener('message', event => {
    if (event.source === window && event.origin === location.origin && event.data?.source === 'pv-content' && event.data.kind === 'requestTracks') inspect();
  });
  window.addEventListener('yt-navigate-finish', () => { seen.clear(); inspect(); });
  document.addEventListener('DOMContentLoaded', inspect, { once: true });
  inspect();
})();
