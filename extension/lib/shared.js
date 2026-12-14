/*
 * Timemark: wspólne funkcje dla tła (background) i okienka (popup).
 * Bez importów: ładowane przez importScripts() w Chrome i przez "background.scripts" w Firefoksie.
 */
(function (g) {
  'use strict';

  const api = g.browser || g.chrome;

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

  const rtf = new Intl.RelativeTimeFormat('pl', { numeric: 'auto' });

  function timeAgo(ts, now = Date.now()) {
    const diff = Math.round((ts - now) / 1000);
    const abs = Math.abs(diff);
    if (abs < 45) return 'przed chwilą';
    if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute');
    if (abs < 86400) return rtf.format(Math.round(diff / 3600), 'hour');
    if (abs < 86400 * 7) return rtf.format(Math.round(diff / 86400), 'day');
    const d = new Date(ts);
    const opts = { day: 'numeric', month: 'short' };
    if (d.getFullYear() !== new Date(now).getFullYear()) opts.year = 'numeric';
    return d.toLocaleDateString('pl-PL', opts);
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

  const PAGE_VERSION = 3; // musi się zgadzać z VERSION w inject/page.js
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

  // stat: licznik w storage.local.stats, goal: ile trzeba, żeby odblokować.
  const ACHIEVEMENTS = [
    { id: 'first-save', icon: 'bookmark', title: 'Pierwszy kadr', desc: 'Zapisz pierwszy moment.', stat: 'saves', goal: 1 },
    { id: 'saves-10', icon: 'film', title: 'Kolekcjoner kadrów', desc: 'Zapisz 10 momentów.', stat: 'saves', goal: 10 },
    { id: 'saves-50', icon: 'archive', title: 'Archiwista', desc: 'Zapisz 50 momentów.', stat: 'saves', goal: 50 },
    { id: 'resume', icon: 'replay', title: 'Powrót na salę', desc: 'Wróć do nagrania z listy Timemark.', stat: 'resumes', goal: 1 },
    { id: 'done-1', icon: 'flag', title: 'Napisy końcowe', desc: 'Obejrzyj nagranie do końca.', stat: 'done', goal: 1 },
    { id: 'done-10', icon: 'trophy', title: 'Maratończyk', desc: 'Obejrzyj do końca 10 nagrań.', stat: 'done', goal: 10 },
    { id: 'sites-5', icon: 'globe', title: 'Obieżyświat', desc: 'Zapisz momenty z 5 różnych stron.', stat: 'sites', goal: 5 },
    { id: 'night', icon: 'moon', title: 'Nocny seans', desc: 'Zapisz moment między północą a czwartą rano.', stat: 'night', goal: 1 },
    { id: 'long', icon: 'hourglass', title: 'Wersja reżyserska', desc: 'Zapisz moment po ponad dwóch godzinach nagrania.', stat: 'long', goal: 1 },
    { id: 'live', icon: 'broadcast', title: 'Prosto z anteny', desc: 'Zapisz moment transmisji na żywo.', stat: 'live', goal: 1 },
    { id: 'shortcut', icon: 'bolt', title: 'Szybka ręka', desc: 'Zapisz moment skrótem klawiszowym.', stat: 'shortcut', goal: 1 },
    { id: 'share', icon: 'share', title: 'Pokaz dla znajomych', desc: 'Udostępnij listę jako tekst, Markdown albo stronę.', stat: 'shares', goal: 1 },
  ];

  /** Postęp osiągnięcia: od 0 do goal. */
  function achProgress(a, stats) {
    if (!stats) return 0;
    const list = (k) => (Array.isArray(stats[k]) ? stats[k].length : 0);
    const value = a.stat === 'sites' ? list('sites') : a.stat === 'done' ? list('doneKeys') : Number(stats[a.stat]) || 0;
    return Math.max(0, Math.min(a.goal, value));
  }

  g.TM = {
    api,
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
