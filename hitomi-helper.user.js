// ==UserScript==
// @name         Hitomi Helper
// @namespace    https://hitomi.la/
// @version      0.1.0
// @description  Convenience tweaks, optimizations, and download helpers for hitomi.la
// @match        https://hitomi.la/*
// @match        https://*.hitomi.la/*
// @run-at       document-end
// @grant        GM_addStyle
// @grant        GM_download
// @connect      hitomi.la
// @connect      *.hitomi.la
// ==/UserScript==

(function () {
  'use strict';

  const CONFIG = {
    imageSelector: 'img',
    downloadConcurrency: 3,
    downloadDelayMs: 200,
    maxAutoDownloads: 300,
    rememberScrollDefault: true,
    urlRewrite: (url) => url,
    imageExtensions: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'avif'],
  };

  const LS_KEYS = {
    optimize: 'hitomi-helper:optimize',
    rememberScroll: 'hitomi-helper:remember-scroll',
    scrollPosPrefix: 'hitomi-helper:scroll:',
  };

  const state = {
    downloading: false,
    aborted: false,
    abortController: null,
    activeDownloads: new Set(),
    optimize: localStorage.getItem(LS_KEYS.optimize) === '1',
    rememberScroll:
      localStorage.getItem(LS_KEYS.rememberScroll) === null
        ? CONFIG.rememberScrollDefault
        : localStorage.getItem(LS_KEYS.rememberScroll) === '1',
  };

  const styleText = `
#hitomi-helper-panel {
  position: fixed;
  right: 12px;
  bottom: 12px;
  z-index: 99999;
  background: rgba(20, 20, 20, 0.92);
  color: #f1f1f1;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 8px;
  padding: 10px;
  font: 12px/1.4 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.35);
  min-width: 210px;
}
#hitomi-helper-panel .row {
  display: flex;
  gap: 6px;
  margin-bottom: 6px;
  flex-wrap: wrap;
}
#hitomi-helper-panel button {
  background: #2f2f2f;
  color: #f1f1f1;
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 6px;
  padding: 4px 8px;
  cursor: pointer;
}
#hitomi-helper-panel button:hover {
  background: #3a3a3a;
}
#hitomi-helper-panel button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
#hitomi-helper-panel .status {
  color: #bdbdbd;
  font-size: 11px;
}
html.hitomi-helper-opt,
html.hitomi-helper-opt * ,
html.hitomi-helper-opt *::before,
html.hitomi-helper-opt *::after {
  animation: none !important;
  transition: none !important;
  scroll-behavior: auto !important;
}
html.hitomi-helper-opt img {
  image-rendering: auto;
}
`;

  function addStyle(cssText) {
    if (typeof GM_addStyle === 'function') {
      GM_addStyle(cssText);
      return;
    }
    const style = document.createElement('style');
    style.textContent = cssText;
    document.head.appendChild(style);
  }

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function isTypingTarget(target) {
    if (!target) return false;
    const tag = target.tagName;
    return (
      tag === 'INPUT' ||
      tag === 'TEXTAREA' ||
      tag === 'SELECT' ||
      target.isContentEditable
    );
  }

  function normalizeUrl(rawUrl) {
    if (!rawUrl) return null;
    try {
      return new URL(rawUrl, window.location.href).toString();
    } catch (error) {
      return null;
    }
  }

  function getImageExtension(url) {
    const clean = url.split('?')[0].split('#')[0];
    const lastDot = clean.lastIndexOf('.');
    if (lastDot === -1) return '';
    return clean.slice(lastDot + 1).toLowerCase();
  }

  function isLikelyImageUrl(url) {
    const ext = getImageExtension(url);
    if (!ext) return false;
    return CONFIG.imageExtensions.includes(ext);
  }

  function pickBestFromSrcset(srcset) {
    if (!srcset) return '';
    const candidates = srcset
      .split(',')
      .map((part) => part.trim().split(/\s+/)[0])
      .filter(Boolean);
    return candidates[candidates.length - 1] || '';
  }

  function getImageUrlFromImg(img) {
    const direct =
      img.currentSrc ||
      img.src ||
      pickBestFromSrcset(img.srcset) ||
      '';

    if (direct) return direct;

    const attrNames = [
      'data-src',
      'data-original',
      'data-lazy',
      'data-srcset',
      'data-raw',
      'data-full',
    ];
    for (const name of attrNames) {
      const value = img.getAttribute(name);
      if (!value) continue;
      if (name === 'data-srcset') return pickBestFromSrcset(value);
      return value;
    }
    return '';
  }

  function collectImageUrls() {
    const nodes = Array.from(document.querySelectorAll(CONFIG.imageSelector));
    const urls = new Set();

    for (const img of nodes) {
      const raw = getImageUrlFromImg(img);
      const normalized = normalizeUrl(raw);
      if (!normalized) continue;
      if (!isLikelyImageUrl(normalized)) continue;
      urls.add(normalized);
    }

    return Array.from(urls);
  }

  function forceLoadLazyImages() {
    const nodes = Array.from(document.querySelectorAll(CONFIG.imageSelector));
    let touched = 0;

    for (const img of nodes) {
      const lazy =
        img.getAttribute('data-src') ||
        img.getAttribute('data-original') ||
        img.getAttribute('data-lazy') ||
        '';
      const lazySet = img.getAttribute('data-srcset') || '';
      const candidate = lazy || pickBestFromSrcset(lazySet);
      if (
        candidate &&
        (!img.src || img.src === 'about:blank' || img.src.startsWith('data:'))
      ) {
        img.src = candidate;
        touched += 1;
      }
      img.loading = 'eager';
    }

    return touched;
  }

  function buildFilename(url, index) {
    let name = '';
    try {
      const pathname = new URL(url, window.location.href).pathname;
      name = pathname.split('/').pop() || '';
    } catch (error) {
      name = '';
    }
    name = name.split('?')[0].split('#')[0];
    if (!name) {
      name = `image-${String(index).padStart(4, '0')}.jpg`;
    } else if (!/\.[a-z0-9]+$/i.test(name)) {
      name = `${name}.jpg`;
    }
    return `${String(index).padStart(4, '0')}-${name}`;
  }

  function triggerBlobDownload(blob, filename) {
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = filename;
    link.rel = 'noreferrer';
    link.click();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 2000);
  }

  async function downloadWithGM(url, filename) {
    return new Promise((resolve, reject) => {
      let handle = null;
      const onComplete = (result) => {
        if (handle && typeof handle.abort === 'function') {
          state.activeDownloads.delete(handle);
        }
        resolve(result);
      };
      const onFail = (error) => {
        if (handle && typeof handle.abort === 'function') {
          state.activeDownloads.delete(handle);
        }
        reject(error);
      };
      handle = GM_download({
        url,
        name: filename,
        onload: onComplete,
        onerror: onFail,
        ontimeout: () => onFail(new Error('Download timeout')),
      });
      if (handle && typeof handle.abort === 'function') {
        state.activeDownloads.add(handle);
      }
    });
  }

  async function downloadSingle(url, index) {
    const rewritten = CONFIG.urlRewrite(url);
    const filename = buildFilename(rewritten, index);

    if (typeof GM_download === 'function') {
      return downloadWithGM(rewritten, filename);
    }

    const response = await fetch(rewritten, {
      credentials: 'omit',
      cache: 'no-store',
      signal: state.abortController.signal,
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const blob = await response.blob();
    triggerBlobDownload(blob, filename);
  }

  async function downloadQueue(urls, onProgress) {
    const queue = urls.slice();
    let completed = 0;
    let failed = 0;

    async function worker() {
      while (queue.length > 0) {
        if (state.aborted) return;
        const index = urls.length - queue.length + 1;
        const url = queue.shift();
        if (!url) break;

        try {
          await downloadSingle(url, index);
        } catch (error) {
          failed += 1;
        }

        completed += 1;
        onProgress(completed, urls.length, failed);

        if (CONFIG.downloadDelayMs > 0) {
          await sleep(CONFIG.downloadDelayMs);
        }
      }
    }

    const workers = [];
    const count = Math.max(1, CONFIG.downloadConcurrency);
    for (let i = 0; i < count; i += 1) {
      workers.push(worker());
    }
    await Promise.all(workers);

    return { completed, failed };
  }

  function setStatus(text) {
    const status = document.querySelector('#hitomi-helper-panel .status');
    if (status) status.textContent = text;
  }

  function getScrollKey() {
    const path = window.location.pathname.replace(/\/+$/, '');
    return `${LS_KEYS.scrollPosPrefix}${path || '/'}`;
  }

  function saveScrollPosition() {
    if (!state.rememberScroll) return;
    localStorage.setItem(getScrollKey(), String(window.scrollY));
  }

  function restoreScrollPosition() {
    if (!state.rememberScroll) return;
    const saved = localStorage.getItem(getScrollKey());
    if (!saved) return;
    const y = Number(saved);
    if (!Number.isFinite(y) || y <= 0) return;
    window.scrollTo(0, y);
  }

  function setupScrollSaver() {
    if (!state.rememberScroll) return;
    let timer = null;
    window.addEventListener(
      'scroll',
      () => {
        if (timer) return;
        timer = window.setTimeout(() => {
          timer = null;
          saveScrollPosition();
        }, 500);
      },
      { passive: true }
    );
    window.addEventListener('beforeunload', saveScrollPosition);
  }

  function toggleOptimize(button) {
    state.optimize = !state.optimize;
    document.documentElement.classList.toggle('hitomi-helper-opt', state.optimize);
    localStorage.setItem(LS_KEYS.optimize, state.optimize ? '1' : '0');
    if (button) {
      button.textContent = state.optimize ? 'Optimize: On' : 'Optimize: Off';
    }
  }

  function toggleRememberScroll(button) {
    state.rememberScroll = !state.rememberScroll;
    localStorage.setItem(
      LS_KEYS.rememberScroll,
      state.rememberScroll ? '1' : '0'
    );
    if (button) {
      button.textContent = state.rememberScroll ? 'Resume: On' : 'Resume: Off';
    }
  }

  async function copyTitleAndUrl() {
    const text = `${document.title}\n${window.location.href}`;
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      setStatus('Copied title + URL');
      return;
    }
    window.prompt('Copy title + URL', text);
  }

  function createPanel() {
    const panel = document.createElement('div');
    panel.id = 'hitomi-helper-panel';

    const row1 = document.createElement('div');
    row1.className = 'row';

    const row2 = document.createElement('div');
    row2.className = 'row';

    const status = document.createElement('div');
    status.className = 'status';
    status.textContent = 'Ready';

    const btnOptimize = document.createElement('button');
    btnOptimize.type = 'button';
    btnOptimize.textContent = state.optimize ? 'Optimize: On' : 'Optimize: Off';
    btnOptimize.dataset.action = 'optimize';
    btnOptimize.addEventListener('click', () => toggleOptimize(btnOptimize));

    const btnResume = document.createElement('button');
    btnResume.type = 'button';
    btnResume.textContent = state.rememberScroll ? 'Resume: On' : 'Resume: Off';
    btnResume.dataset.action = 'resume';
    btnResume.addEventListener('click', () => toggleRememberScroll(btnResume));

    const btnLoad = document.createElement('button');
    btnLoad.type = 'button';
    btnLoad.textContent = 'Load Lazy';
    btnLoad.dataset.action = 'load';
    btnLoad.addEventListener('click', () => {
      const touched = forceLoadLazyImages();
      setStatus(`Triggered ${touched} lazy images`);
    });

    const btnDownload = document.createElement('button');
    btnDownload.type = 'button';
    btnDownload.textContent = 'Download';
    btnDownload.dataset.action = 'download';
    btnDownload.addEventListener('click', async () => {
      if (state.downloading) return;
      const urls = collectImageUrls();
      if (!urls.length) {
        setStatus('No images found');
        return;
      }
      if (urls.length > CONFIG.maxAutoDownloads) {
        const ok = window.confirm(
          `Found ${urls.length} images. Start download anyway?`
        );
        if (!ok) return;
      }
      state.downloading = true;
      state.aborted = false;
      state.abortController = new AbortController();
      setStatus(`Downloading 0/${urls.length}`);
      btnDownload.disabled = true;
      btnCancel.disabled = false;
      try {
        const result = await downloadQueue(urls, (done, total, failed) => {
          setStatus(`Downloading ${done}/${total} (failed ${failed})`);
        });
        if (state.aborted) {
          setStatus('Canceled');
        } else {
          setStatus(
            `Done ${result.completed}/${urls.length} (failed ${result.failed})`
          );
        }
      } finally {
        state.downloading = false;
        state.abortController = null;
        btnDownload.disabled = false;
        btnCancel.disabled = true;
      }
    });

    const btnCancel = document.createElement('button');
    btnCancel.type = 'button';
    btnCancel.textContent = 'Cancel';
    btnCancel.dataset.action = 'cancel';
    btnCancel.disabled = true;
    btnCancel.addEventListener('click', () => {
      if (!state.downloading) return;
      state.aborted = true;
      if (state.abortController) {
        state.abortController.abort();
      }
      for (const handle of state.activeDownloads) {
        try {
          handle.abort();
        } catch (error) {
          // ignore
        }
      }
      state.activeDownloads.clear();
      setStatus('Cancel requested');
    });

    const btnCopy = document.createElement('button');
    btnCopy.type = 'button';
    btnCopy.textContent = 'Copy Info';
    btnCopy.dataset.action = 'copy';
    btnCopy.addEventListener('click', () => {
      copyTitleAndUrl().catch(() => {
        setStatus('Copy failed');
      });
    });

    row1.appendChild(btnOptimize);
    row1.appendChild(btnResume);
    row1.appendChild(btnLoad);
    row2.appendChild(btnDownload);
    row2.appendChild(btnCancel);
    row2.appendChild(btnCopy);

    panel.appendChild(row1);
    panel.appendChild(row2);
    panel.appendChild(status);

    document.body.appendChild(panel);
  }

  function setupKeyboardShortcuts() {
    document.addEventListener('keydown', (event) => {
      if (event.defaultPrevented || isTypingTarget(event.target)) return;
      const key = event.key.toLowerCase();
      if (event.shiftKey && key === 'o') {
        const button = document.querySelector(
          '#hitomi-helper-panel button[data-action="optimize"]'
        );
        toggleOptimize(button);
      }
      if (event.shiftKey && key === 'l') {
        const touched = forceLoadLazyImages();
        setStatus(`Triggered ${touched} lazy images`);
      }
      if (event.shiftKey && key === 'd') {
        const btn = document.querySelector(
          '#hitomi-helper-panel button[data-action="download"]'
        );
        if (btn && !btn.disabled) btn.click();
      }
    });
  }

  addStyle(styleText);
  document.documentElement.classList.toggle('hitomi-helper-opt', state.optimize);
  createPanel();
  setupKeyboardShortcuts();
  restoreScrollPosition();
  setupScrollSaver();
})();
