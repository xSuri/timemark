/*
 * Timemark: wspólne funkcje dla tła (background) i okienka (popup).
 * Bez importów: ładowane przez importScripts() w Chrome i przez "background.scripts" w Firefoksie.
 */
(function (g) {
  'use strict';

  const api = g.browser || g.chrome;

  /* ---------- Ustawienia ---------- */

  // storage.local.settings; brakujące pola biorą wartości domyślne.
  const DEFAULTS = { lang: 'auto', toasts: true, thumbs: true, achievements: true, autoDone: true };

  async function getSettings() {
    const { settings } = await api.storage.local.get('settings');
    return Object.assign({}, DEFAULTS, settings);
  }

  /* ---------- Język ---------- */

  // Język z _locales, który wybrała przeglądarka (pl, en albo de).
  const BROWSER_LANG = api.i18n.getMessage('lang') || 'en';
  const LANGS = ['pl', 'en', 'de'];
  let LANG = BROWSER_LANG;
  let dict = null; // teksty języka z ustawień; null oznacza teksty podawane przez przeglądarkę
  let pluralRules = new Intl.PluralRules(LANG);
  let rtf = new Intl.RelativeTimeFormat(LANG, { numeric: 'auto' });
  let pending = 0;

  /** 'auto' to język przeglądarki. chrome.i18n nie zmienia języka w locie, więc inny wczytujemy z _locales. */
  async function useLanguage(pref) {
    const lang = LANGS.includes(pref) ? pref : BROWSER_LANG;
    const call = ++pending;
    const next = lang === BROWSER_LANG ? null : await (await fetch(api.runtime.getURL(`_locales/${lang}/messages.json`))).json();
    if (call !== pending) return; // w międzyczasie wybrano inny język
    LANG = lang;
    dict = next;
    pluralRules = new Intl.PluralRules(lang);
    rtf = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' });
  }

  function message(key, subs) {
    if (!dict) return api.i18n.getMessage(key, subs);
    const m = dict[key];
    return m ? m.message.replace(/\$(\d)/g, (_, i) => subs[i - 1] ?? '') : '';
  }

  const t = (key, ...subs) => message(key, subs.map(String)) || key;
  /** Liczba z rzeczownikiem w dobrej formie, np. plural('recordings', 3) daje "3 nagrania". */
  const plural = (key, n) => message(`${key}_${pluralRules.select(n)}`, [String(n)]) || t(`${key}_other`, n);

  // Spełnione, gdy język z ustawień jest wczytany; przy błędzie zostaje język przeglądarki.
  const ready = getSettings()
    .then((s) => useLanguage(s.lang))
    .catch(() => {});

  // Parametry, które nie zmieniają tego, CO się ogląda (śledzenie, znaczniki czasu).
  const NOISE_PARAMS = /^(utm_.*|fbclid|gclid|dclid|msclkid|mc_.*|igsh|igshid|si|feature|ab_channel|pp|ref|ref_src|t|start|time_continue)$/i;

  const pad = (n) => String(n).padStart(2, '0');

  function formatTime(sec) {
    if (sec == null || !Number.isFinite(sec)) return '-';
    const s = Math.max(0, Math.floor(sec));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    return h ? `${h}:${pad(m)}:${pad(r)}` : `${m}:${pad(r)}`;
  }

  function timeAgo(ts, now = Date.now()) {
    const diff = Math.round((ts - now) / 1000);
    const abs = Math.abs(diff);
    if (abs < 45) return t('justNow');
    if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute');
    if (abs < 86400) return rtf.format(Math.round(diff / 3600), 'hour');
    if (abs < 86400 * 7) return rtf.format(Math.round(diff / 86400), 'day');
    const d = new Date(ts);
    const opts = { day: 'numeric', month: 'short' };
    if (d.getFullYear() !== new Date(now).getFullYear()) opts.year = 'numeric';
    return d.toLocaleDateString(LANG, opts);
  }

  function siteOf(raw) {
    try {
      return new URL(raw).hostname.replace(/^www\./, '');
    } catch {
      return '';
    }
  }

  /**
   * Rozpoznaje nagranie po adresie. Klucz (key) służy do łączenia zapisów tego samego wideo,
   * nawet jeśli adres różni się parametrami.
   */
  function parseVideoUrl(raw) {
    let u;
    try {
      u = new URL(raw);
    } catch {
      return null;
    }
    const host = u.hostname.toLowerCase().replace(/^(www|m)\./, '');
    let m;

    if (host === 'youtube.com' || host === 'music.youtube.com' || host === 'youtube-nocookie.com') {
      let id = u.searchParams.get('v');
      if (!id && (m = u.pathname.match(/^\/(?:shorts|live|embed|v)\/([\w-]{11})/))) id = m[1];
      if (id && /^[\w-]{11}$/.test(id)) {
        return { platform: 'youtube', id, key: 'youtube:' + id, list: u.searchParams.get('list'), music: host === 'music.youtube.com' };
      }
    }
    if (host === 'youtu.be' && (m = u.pathname.match(/^\/([\w-]{11})/))) {
      return { platform: 'youtube', id: m[1], key: 'youtube:' + m[1], list: u.searchParams.get('list'), music: false };
    }
    if (
      (host === 'vimeo.com' && (m = u.pathname.match(/^\/(?:.*\/)?(\d{6,})(?:\/|$)/))) ||
      (host === 'player.vimeo.com' && (m = u.pathname.match(/^\/video\/(\d+)/)))
    ) {
      return { platform: 'vimeo', id: m[1], key: 'vimeo:' + m[1] };
    }
    if (host === 'twitch.tv' && (m = u.pathname.match(/^\/videos\/(\d+)/))) {
      return { platform: 'twitch', id: m[1], key: 'twitch:' + m[1] };
    }
    if (host === 'dailymotion.com' && (m = u.pathname.match(/^\/video\/([a-z0-9]+)/i))) {
      return { platform: 'dailymotion', id: m[1], key: 'dailymotion:' + m[1] };
    }
    if (host === 'netflix.com' && (m = u.pathname.match(/^\/watch\/(\d+)/))) {
      return { platform: 'netflix', id: m[1], key: 'netflix:' + m[1] };
    }

    const params = [...u.searchParams]
      .filter(([k]) => !NOISE_PARAMS.test(k))
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    const qs = params.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
    const route = /^#[!/]/.test(u.hash) ? u.hash : ''; // trasy aplikacji SPA (#/..., #!...)
    const path = u.pathname.replace(/\/+$/, '') || '/';
    return { platform: 'web', id: null, key: `web:${host}${path}${qs ? '?' + qs : ''}${route}` };
  }

  function twitchTime(t) {
    const h = Math.floor(t / 3600);
    const m = Math.floor((t % 3600) / 60);
    const s = t % 60;
    return `${h}h${m}m${s}s`;
  }

  /** Adres, który otwiera nagranie od zapisanego momentu (tam, gdzie serwis to wspiera). */
  function buildResumeUrl(raw, seconds) {
    const info = parseVideoUrl(raw);
    const t = Math.max(0, Math.floor(seconds || 0));
    if (!info) return raw;
    try {
      let u;
      switch (info.platform) {
        case 'youtube':
          u = new URL(info.music ? 'https://music.youtube.com/watch' : 'https://www.youtube.com/watch');
          u.searchParams.set('v', info.id);
          if (info.list) u.searchParams.set('list', info.list);
          if (t) u.searchParams.set('t', t + 's');
          return u.href;
        case 'vimeo':
          u = new URL(raw);
          u.hash = t ? `t=${t}s` : '';
          return u.href;
        case 'twitch':
          u = new URL(raw);
          if (t) u.searchParams.set('t', twitchTime(t));
          return u.href;
        case 'dailymotion':
          u = new URL(raw);
          if (t) u.searchParams.set('start', String(t));
          return u.href;
        case 'netflix':
          u = new URL(raw);
          if (t) u.searchParams.set('t', String(t));
          return u.href;
        default:
          return raw;
      }
    } catch {
      return raw;
    }
  }

  /** Netflix psuje się przy ręcznym przewijaniu elementu <video>, więc tam zostaje tylko parametr t. */
  const needsScriptSeek = (platform) => platform !== 'netflix';

  /** Z wyników wszystkich ramek wybiera najlepszy odtwarzacz i dane ramki głównej. */
  function pickBest(results) {
    let best = null;
    let top = null;
    for (const r of results || []) {
      const v = r && r.result;
      if (!v || typeof v !== 'object') continue;
      if (v.isTop) top = v;
      if (v.media && (!best || v.media.score > best.media.score)) {
        best = Object.assign({}, v, { frameId: r.frameId });
      }
    }
    return { best, top };
  }

  const PAGE_VERSION = 5; // musi się zgadzać z VERSION w inject/page.js
  const MISSING = '__timemark:missing';

  /**
   * Wywołuje funkcję z inject/page.js w karcie. Skrypt wstrzykuje tylko do ramek,
   * w których go jeszcze nie ma (monitor w okienku pyta co sekundę).
   * Bez frameIds: wszystkie ramki, a gdy się nie da, tylko ramka główna.
   */
  async function runInTab(tabId, name, args = [], frameIds) {
    const call = (target) =>
      api.scripting.executeScript({
        target,
        func: (fn, fnArgs, version, missing) => {
          const tm = globalThis.__timemark;
          return tm && tm.v === version ? tm[fn](...fnArgs) : missing;
        },
        args: [name, args, PAGE_VERSION, MISSING],
      });
    const run = async (target) => {
      const results = await call(target);
      const missing = results.filter((r) => r.result === MISSING).map((r) => r.frameId);
      if (!missing.length) return results;
      const retry = { tabId, frameIds: missing };
      await api.scripting.executeScript({ target: retry, files: ['inject/page.js'] });
      const again = new Map((await call(retry)).map((r) => [r.frameId, r]));
      return results.map((r) => again.get(r.frameId) || r);
    };
    if (frameIds) return run({ tabId, frameIds });
    try {
      return await run({ tabId, allFrames: true });
    } catch {
      return run({ tabId, frameIds: [0] });
    }
  }

  /* ---------- Osiągnięcia ---------- */

  // stat: licznik w storage.local.stats, goal: ile trzeba, żeby odblokować. Nazwy i opisy: ach_<id> w _locales.
  const ACHIEVEMENTS = [
    { id: 'first-save', icon: 'bookmark', stat: 'saves', goal: 1 },
    { id: 'saves-10', icon: 'film', stat: 'saves', goal: 10 },
    { id: 'saves-50', icon: 'archive', stat: 'saves', goal: 50 },
    { id: 'resume', icon: 'replay', stat: 'resumes', goal: 1 },
    { id: 'done-1', icon: 'flag', stat: 'done', goal: 1 },
    { id: 'done-10', icon: 'trophy', stat: 'done', goal: 10 },
    { id: 'sites-5', icon: 'globe', stat: 'sites', goal: 5 },
    { id: 'night', icon: 'moon', stat: 'night', goal: 1 },
    { id: 'long', icon: 'hourglass', stat: 'long', goal: 1 },
    { id: 'live', icon: 'broadcast', stat: 'live', goal: 1 },
    { id: 'shortcut', icon: 'bolt', stat: 'shortcut', goal: 1 },
    { id: 'share', icon: 'share', stat: 'shares', goal: 1 },
  ].map((a) => {
    const key = 'ach_' + a.id.replace(/-/g, '_');
    // Odczyt przy każdym użyciu, bo język może się zmienić w trakcie.
    return Object.defineProperties(a, {
      title: { get: () => t(key), enumerable: true },
      desc: { get: () => t(key + '_desc'), enumerable: true },
    });
  });

  /** Postęp osiągnięcia: od 0 do goal. */
  function achProgress(a, stats) {
    if (!stats) return 0;
    const list = (k) => (Array.isArray(stats[k]) ? stats[k].length : 0);
    const value = a.stat === 'sites' ? list('sites') : a.stat === 'done' ? list('doneKeys') : Number(stats[a.stat]) || 0;
    return Math.max(0, Math.min(a.goal, value));
  }

  g.TM = {
    api,
    get LANG() {
      return LANG;
    },
    LANGS,
    ready,
    useLanguage,
    getSettings,
    t,
    plural,
    formatTime,
    timeAgo,
    siteOf,
    parseVideoUrl,
    buildResumeUrl,
    needsScriptSeek,
    pickBest,
    runInTab,
    ACHIEVEMENTS,
    achProgress,
  };
})(globalThis);
