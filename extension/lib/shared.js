(function (g) {
  'use strict';

  const api = g.browser || g.chrome;
  const VERSION = api.runtime.getManifest().version;
  const IS_FIREFOX = api.runtime.getURL('').startsWith('moz-extension:');

  const DEFAULTS = { lang: 'auto', toasts: true, thumbs: true, achievements: true, autoDone: true };

  async function getSettings() {
    const { settings } = await api.storage.local.get('settings');
    return Object.assign({}, DEFAULTS, settings);
  }

  const BROWSER_LANG = api.i18n.getMessage('lang') || 'en';
  const LANGS = ['pl', 'en', 'de'];
  let LANG = BROWSER_LANG;
  let dict = null;
  let pluralRules = new Intl.PluralRules(LANG);
  let rtf = new Intl.RelativeTimeFormat(LANG, { numeric: 'auto' });
  let languageRequest = 0;

  async function loadMessages(lang) {
    const res = await fetch(api.runtime.getURL(`_locales/${lang}/messages.json`));
    return res.json();
  }

  async function useLanguage(pref) {
    const lang = LANGS.includes(pref) ? pref : BROWSER_LANG;
    const request = ++languageRequest;
    const messages = lang === BROWSER_LANG ? null : await loadMessages(lang);
    if (request !== languageRequest) return;
    LANG = lang;
    dict = messages;
    pluralRules = new Intl.PluralRules(lang);
    rtf = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' });
  }

  function message(key, subs) {
    if (!dict) return api.i18n.getMessage(key, subs);
    const m = dict[key];
    return m ? m.message.replace(/\$(\d)/g, (_, i) => subs[i - 1] ?? '') : '';
  }

  const t = (key, ...subs) => message(key, subs.map(String)) || key;
  const plural = (key, n) => message(`${key}_${pluralRules.select(n)}`, [String(n)]) || t(`${key}_other`, n);

  const ready = getSettings()
    .then((s) => useLanguage(s.lang))
    .catch(() => {});

  async function currentSettings() {
    const settings = await getSettings();
    await ready;
    return settings;
  }

  async function getEntries() {
    const { entries = {} } = await api.storage.local.get('entries');
    return entries;
  }

  const THUMB_PREFIX = 'thumb:';
  const thumbKey = (id) => THUMB_PREFIX + id;
  const isThumbKey = (key) => key.startsWith(THUMB_PREFIX);
  const thumbIdOf = (key) => key.slice(THUMB_PREFIX.length);

  const IMG_URL = /^(https:\/\/|data:image\/(png|jpe?g|webp|gif|svg\+xml|x-icon|vnd\.microsoft\.icon)[;,])/i;

  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const progressOf = (e) => (e && e.duration && !e.live ? clamp(e.time / e.duration, 0, 1) : 0);

  const MINUTE = 60;
  const HOUR = 60 * MINUTE;
  const DAY = 24 * HOUR;
  const pad = (n) => String(n).padStart(2, '0');

  function formatTime(sec) {
    if (sec == null || !Number.isFinite(sec)) return '-';
    const s = Math.max(0, Math.floor(sec));
    const h = Math.floor(s / HOUR);
    const m = Math.floor((s % HOUR) / MINUTE);
    const r = s % MINUTE;
    return h ? `${h}:${pad(m)}:${pad(r)}` : `${m}:${pad(r)}`;
  }

  function timeAgo(ts, now = Date.now()) {
    const diff = Math.round((ts - now) / 1000);
    const abs = Math.abs(diff);
    if (abs < 45) return t('justNow');
    if (abs < HOUR) return rtf.format(Math.round(diff / MINUTE), 'minute');
    if (abs < DAY) return rtf.format(Math.round(diff / HOUR), 'hour');
    if (abs < 7 * DAY) return rtf.format(Math.round(diff / DAY), 'day');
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

  const IGNORED_PARAMS = /^(utm_.*|fbclid|gclid|dclid|msclkid|mc_.*|igsh|igshid|si|feature|ab_channel|pp|ref|ref_src|t|start|time_continue)$/i;

  const video = (platform, id, extra) => Object.assign({ platform, id, key: `${platform}:${id}` }, extra);

  function webPage(u, host) {
    const params = [...u.searchParams]
      .filter(([k]) => !IGNORED_PARAMS.test(k))
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    const qs = params.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
    const spaRoute = /^#[!/]/.test(u.hash) ? u.hash : '';
    const path = u.pathname.replace(/\/+$/, '') || '/';
    return { platform: 'web', id: null, key: `web:${host}${path}${qs ? '?' + qs : ''}${spaRoute}` };
  }

  function parseVideoUrl(raw) {
    let u;
    try {
      u = new URL(raw);
    } catch {
      return null;
    }
    const host = u.hostname.toLowerCase().replace(/^(www|m)\./, '');
    const path = u.pathname;
    let m;

    if (host === 'youtube.com' || host === 'music.youtube.com' || host === 'youtube-nocookie.com') {
      let id = u.searchParams.get('v');
      if (!id && (m = path.match(/^\/(?:shorts|live|embed|v)\/([\w-]{11})/))) id = m[1];
      if (id && /^[\w-]{11}$/.test(id)) {
        return video('youtube', id, { list: u.searchParams.get('list'), music: host === 'music.youtube.com' });
      }
    }
    if (host === 'youtu.be' && (m = path.match(/^\/([\w-]{11})/))) {
      return video('youtube', m[1], { list: u.searchParams.get('list'), music: false });
    }
    if (
      (host === 'vimeo.com' && (m = path.match(/^\/(?:.*\/)?(\d{6,})(?:\/|$)/))) ||
      (host === 'player.vimeo.com' && (m = path.match(/^\/video\/(\d+)/)))
    ) {
      return video('vimeo', m[1]);
    }
    if (host === 'twitch.tv' && (m = path.match(/^\/videos\/(\d+)/))) return video('twitch', m[1]);
    if (host === 'dailymotion.com' && (m = path.match(/^\/video\/([a-z0-9]+)/i))) return video('dailymotion', m[1]);
    if (host === 'netflix.com' && (m = path.match(/^\/watch\/(\d+)/))) return video('netflix', m[1]);
    return webPage(u, host);
  }

  function twitchTime(sec) {
    const h = Math.floor(sec / HOUR);
    const m = Math.floor((sec % HOUR) / MINUTE);
    const s = sec % MINUTE;
    return `${h}h${m}m${s}s`;
  }

  function youtubeUrl(info, sec) {
    const u = new URL(info.music ? 'https://music.youtube.com/watch' : 'https://www.youtube.com/watch');
    u.searchParams.set('v', info.id);
    if (info.list) u.searchParams.set('list', info.list);
    if (sec) u.searchParams.set('t', sec + 's');
    return u;
  }

  function withTime(platform, raw, sec) {
    const u = new URL(raw);
    if (platform === 'vimeo') u.hash = sec ? `t=${sec}s` : '';
    else if (!sec) return u;
    else if (platform === 'twitch') u.searchParams.set('t', twitchTime(sec));
    else if (platform === 'dailymotion') u.searchParams.set('start', String(sec));
    else if (platform === 'netflix') u.searchParams.set('t', String(sec));
    return u;
  }

  const TIME_IN_URL = new Set(['youtube', 'vimeo', 'twitch', 'dailymotion', 'netflix']);
  const urlCarriesTime = (platform) => TIME_IN_URL.has(platform);

  function buildResumeUrl(raw, seconds) {
    const info = parseVideoUrl(raw);
    if (!info || !urlCarriesTime(info.platform)) return raw;
    const sec = Math.max(0, Math.floor(seconds || 0));
    try {
      return (info.platform === 'youtube' ? youtubeUrl(info, sec) : withTime(info.platform, raw, sec)).href;
    } catch {
      return raw;
    }
  }

  const needsScriptSeek = (platform) => platform !== 'netflix';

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

  const MISSING = '__timemark:missing';

  async function runInTab(tabId, name, args = [], frameIds) {
    const call = (target) =>
      api.scripting.executeScript({
        target,
        func: (fn, fnArgs, version, missing) => {
          const tm = globalThis.__timemark;
          return tm && tm.v === version ? tm[fn](...fnArgs) : missing;
        },
        args: [name, args, VERSION, MISSING],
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
    return Object.defineProperties(a, {
      title: { get: () => t(key), enumerable: true },
      desc: { get: () => t(key + '_desc'), enumerable: true },
    });
  });

  const STAT_LISTS = { sites: 'sites', done: 'doneKeys' };

  function statValue(stats, stat) {
    const listKey = STAT_LISTS[stat];
    if (!listKey) return Number(stats[stat]) || 0;
    return Array.isArray(stats[listKey]) ? stats[listKey].length : 0;
  }

  const achProgress = (a, stats) => (stats ? clamp(statValue(stats, a.stat), 0, a.goal) : 0);

  g.TM = {
    api,
    VERSION,
    IS_FIREFOX,
    get LANG() {
      return LANG;
    },
    LANGS,
    ready,
    useLanguage,
    currentSettings,
    getEntries,
    thumbKey,
    isThumbKey,
    thumbIdOf,
    IMG_URL,
    progressOf,
    t,
    plural,
    formatTime,
    timeAgo,
    siteOf,
    parseVideoUrl,
    buildResumeUrl,
    urlCarriesTime,
    needsScriptSeek,
    pickBest,
    runInTab,
    ACHIEVEMENTS,
    achProgress,
  };
})(globalThis);
