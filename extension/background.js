/*
 * Timemark: tło rozszerzenia.
 * Chrome: service worker (importScripts). Firefox: strona zdarzeń z lib/shared.js załadowanym wcześniej.
 */
if (typeof importScripts === 'function') importScripts('lib/shared.js');

const { api, t } = TM;
const IS_FIREFOX = api.runtime.getURL('').startsWith('moz-extension:');
const COLOR = { marker: '#FFB627', ink: '#241505', alert: '#FF8D72' };
const DONE_RATIO = 0.95; // zapis pod sam koniec = obejrzane
const MENU = {
  save: 'tm-save',
  saveTab: 'tm-save-tab',
  saveAction: 'tm-save-action',
  openList: 'tm-open-list',
};

/* ---------- Menu kontekstowe ---------- */

function createMenu(props) {
  try {
    api.contextMenus.create(props, () => void api.runtime.lastError);
  } catch {
    /* kontekst nieobsługiwany w tej przeglądarce */
  }
}

async function setupMenus() {
  await TM.ready;
  try {
    await api.contextMenus.removeAll();
  } catch {
    /* pierwsze uruchomienie */
  }
  createMenu({
    id: MENU.save,
    title: t('menuSave'),
    contexts: ['page', 'frame', 'video', 'audio', 'link', 'image', 'selection'],
  });
  // Menu na karcie istnieje tylko w Firefoksie, Chrome nie pozwala rozszerzeniom go zmieniać.
  if (IS_FIREFOX) createMenu({ id: MENU.saveTab, title: t('menuSave'), contexts: ['tab'] });
  createMenu({ id: MENU.saveAction, title: t('menuSaveAction'), contexts: ['action'] });
  createMenu({ id: MENU.openList, title: t('openInTab'), contexts: ['action'] });
  api.action.setTitle({ title: t('actionTitle') }).catch(() => {});
}

api.runtime.onInstalled.addListener(() => {
  void setupMenus();
  // Po instalacji lub aktualizacji osiągnięcia uzupełniają się z tego, co już jest na liście.
  void track('init');
});
api.runtime.onStartup.addListener(setupMenus);

// Zmiana języka w ustawieniach: menu dostaje nowe teksty od razu.
api.storage.onChanged.addListener(async (changes, area) => {
  const change = area === 'local' && changes.settings;
  if (!change || (change.oldValue || {}).lang === (change.newValue || {}).lang) return;
  await TM.useLanguage((change.newValue || {}).lang);
  await setupMenus();
});

api.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === MENU.openList) return void openList();
  if ([MENU.save, MENU.saveTab, MENU.saveAction].includes(info.menuItemId)) void saveFromTab(tab, { via: 'menu' });
});

api.commands.onCommand.addListener(async (command, tab) => {
  if (command !== 'save-timestamp') return;
  if (!tab) [tab] = await api.tabs.query({ active: true, lastFocusedWindow: true });
  void saveFromTab(tab, { via: 'shortcut' });
});

/* ---------- Magazyn ---------- */

let queue = Promise.resolve();
/** Zmiany listy idą po kolei, żeby dwa szybkie zapisy się nie nadpisały. */
const serial = (fn) => (queue = queue.then(fn, fn));

async function getEntries() {
  const { entries = {} } = await api.storage.local.get('entries');
  return entries;
}

/* ---------- Zapis momentu ---------- */

async function flashBadge(tabId, text, color = COLOR.marker) {
  try {
    await api.action.setBadgeBackgroundColor({ tabId, color });
    if (api.action.setBadgeTextColor) await api.action.setBadgeTextColor({ tabId, color: COLOR.ink });
    await api.action.setBadgeText({ tabId, text });
    setTimeout(() => api.action.setBadgeText({ tabId, text: '' }).catch(() => {}), 2500);
  } catch {
    /* karta zamknięta */
  }
}

async function blobToDataUrl(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return `data:${blob.type};base64,${btoa(bin)}`;
}

/** Kadr z miejsca, w którym zatrzymano nagranie: zrzut widocznej karty przycięty do odtwarzacza. */
async function captureThumb(tab, rect, dpr) {
  const shot = await api.tabs.captureVisibleTab(tab.windowId, { format: 'jpeg', quality: 88 });
  const bitmap = await createImageBitmap(await (await fetch(shot)).blob());
  // Tylko widoczna część odtwarzacza (px CSS * gęstość pikseli = px zrzutu).
  const x = Math.round(Math.max(0, rect.x) * dpr);
  const y = Math.round(Math.max(0, rect.y) * dpr);
  const w = Math.min(bitmap.width, Math.round((rect.x + rect.w) * dpr)) - x;
  const h = Math.min(bitmap.height, Math.round((rect.y + rect.h) * dpr)) - y;
  if (w < 60 || h < 40) {
    bitmap.close?.();
    return null;
  }

  const W = 320;
  const H = Math.min(240, Math.max(120, Math.round((W * h) / w)));
  const canvas = new OffscreenCanvas(W, H);
  const ctx = canvas.getContext('2d');
  // Kadr 16:9 (lub zbliżony) bez zniekształceń, przycięty do środka.
  const scale = Math.max(W / w, H / h);
  const sw = W / scale;
  const sh = H / scale;
  ctx.drawImage(bitmap, x + (w - sw) / 2, y + (h - sh) / 2, sw, sh, 0, 0, W, H);
  bitmap.close?.();

  // Materiały z DRM (Netflix, Disney+) dają czarny zrzut, wtedy lepszy jest obrazek strony.
  const px = ctx.getImageData(0, 0, W, H).data;
  let sum = 0;
  let n = 0;
  for (let i = 0; i < px.length; i += 4 * 37) {
    sum += px[i] * 0.2126 + px[i + 1] * 0.7152 + px[i + 2] * 0.0722;
    n++;
  }
  if (sum / n < 10) return null;

  return blobToDataUrl(await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.72 }));
}

/** Pozycja odtwarzacza względem karty, także gdy siedzi w osadzonej ramce (iframe). */
function absoluteRect(best, top) {
  if (best.frameId === 0) return best.media.rect;
  const frames = (top && top.meta && top.meta.frames) || [];
  const same = (a, b) => {
    try {
      const x = new URL(a);
      const y = new URL(b);
      return x.origin === y.origin && x.pathname === y.pathname;
    } catch {
      return false;
    }
  };
  const f = frames.find((fr) => same(fr.src, best.url));
  if (!f) return null;
  const r = best.media.rect;
  return { x: f.x + r.x, y: f.y + r.y, w: Math.min(r.w, f.w), h: Math.min(r.h, f.h) };
}

async function saveFromTab(tab, { silent = false, via = 'popup' } = {}) {
  if (!tab || tab.id == null) return { ok: false, reason: 'no-tab' };

  let results;
  try {
    results = await TM.runInTab(tab.id, 'probe');
  } catch {
    await flashBadge(tab.id, '!', COLOR.alert);
    return { ok: false, reason: 'restricted' };
  }

  const { best, top } = TM.pickBest(results);
  const settings = await TM.getSettings();
  await TM.ready;
  const toast = (payload) =>
    silent ? null : TM.runInTab(tab.id, 'toast', [{ ...payload, labels: pageLabels() }], [0]).catch(() => {});

  if (!best) {
    toast({ tone: 'error', label: t('toastNoMedia'), detail: t('toastNoMediaDetail') });
    await flashBadge(tab.id, '?', COLOR.alert);
    return { ok: false, reason: 'no-media' };
  }
  if (best.adShowing) {
    toast({ tone: 'error', label: t('toastAd'), detail: t('toastAdDetail') });
    await flashBadge(tab.id, '...', COLOR.alert);
    return { ok: false, reason: 'ad' };
  }

  const media = best.media;
  const meta = (top && top.meta) || {};
  const pageUrl = (top && top.url) || tab.url;
  const info = TM.parseVideoUrl(pageUrl) || { platform: 'web', key: 'web:' + pageUrl, id: null };

  // Kadr trzeba zrobić przed pokazaniem powiadomienia, żeby go nie złapać.
  let thumb = null;
  if (settings.thumbs && media.kind === 'video' && tab.active) {
    const rect = absoluteRect(best, top);
    if (rect) {
      await TM.runInTab(tab.id, 'hideToast', [], [0]).catch(() => {});
      thumb = await captureThumb(tab, rect, meta.dpr || 1).catch(() => null);
    }
  }

  const outcome = await serial(async () => {
    const entries = await getEntries();
    const previous = Object.values(entries).find((e) => e.key === info.key) || null;
    const id = previous ? previous.id : crypto.randomUUID();
    const now = Date.now();
    const finished = settings.autoDone && !!media.duration && media.time / media.duration >= DONE_RATIO;
    const favicon = tab.favIconUrl && tab.favIconUrl.length < 4096 ? tab.favIconUrl : meta.favicon || '';

    const entry = {
      id,
      key: info.key,
      platform: info.platform,
      url: pageUrl,
      title: meta.title || tab.title || TM.siteOf(pageUrl),
      site: TM.siteOf(pageUrl),
      favicon,
      image: info.platform === 'youtube' ? `https://i.ytimg.com/vi/${info.id}/mqdefault.jpg` : meta.image || '',
      time: media.time,
      duration: media.duration,
      live: !!media.live,
      kind: media.kind,
      status: finished ? 'done' : 'watching',
      hasThumb: !!thumb || !!(previous && previous.hasThumb),
      createdAt: previous ? previous.createdAt : now,
      updatedAt: now,
    };
    entries[id] = entry;

    try {
      await api.storage.local.set(thumb ? { entries, ['thumb:' + id]: thumb } : { entries });
    } catch {
      // Brak miejsca na kadr: zapisz sam moment.
      entry.hasThumb = !!(previous && previous.hasThumb);
      await api.storage.local.set({ entries });
    }
    return { entry, previous };
  });

  const { entry, previous } = outcome;
  const fresh = await track('save', { entry, previous, via });
  // Wyłączone powiadomienia: zostaje znaczek na ikonie (błędy wyżej pokazują się zawsze).
  if (settings.toasts) {
    toast({
      tone: 'ok',
      label: t(entry.status === 'done' ? 'toastSavedDone' : previous ? 'toastUpdated' : 'toastSaved'),
      time: entry.time,
      duration: entry.duration,
      live: entry.live,
      title: entry.title,
      achievements: settings.achievements ? announce(fresh) : [],
    });
  }
  await flashBadge(tab.id, '✓');
  return { ok: true, entry, previous: previous ? { time: previous.time, updatedAt: previous.updatedAt } : null };
}

/* ---------- Wznawianie ---------- */

async function openEntry(id) {
  const entries = await getEntries();
  const entry = entries[id];
  if (!entry) return { ok: false, reason: 'missing' };

  const resumeUrl = TM.buildResumeUrl(entry.url, entry.time);
  const scriptSeek = TM.needsScriptSeek(entry.platform);
  const fresh = await track('resume');
  const settings = await TM.getSettings();
  await TM.ready;
  const achievements = settings.toasts && settings.achievements ? announce(fresh) : [];

  // Jeśli to nagranie jest już otwarte, przełącz się na nie zamiast otwierać duplikat.
  const tabs = await api.tabs.query({});
  const open = tabs.find((t) => t.url && TM.parseVideoUrl(t.url)?.key === entry.key);
  if (open) {
    await api.tabs.update(open.id, { active: true });
    await api.windows.update(open.windowId, { focused: true });
    if (scriptSeek) {
      TM.runInTab(open.id, 'seek', [entry.time, await seekOptions(achievements)]).catch(() => {});
    } else {
      if (achievements.length) await setPending(open.id, null, achievements);
      await api.tabs.update(open.id, { url: resumeUrl });
    }
    return { ok: true };
  }

  const tab = await api.tabs.create({ url: resumeUrl });
  const seek = scriptSeek && entry.time >= 2;
  if (seek || achievements.length) await setPending(tab.id, seek ? entry.time : null, achievements);
  return { ok: true };
}

api.tabs.onUpdated.addListener((tabId, change) => {
  if (change.status === 'complete') void consumePendingSeek(tabId);
});

api.tabs.onRemoved.addListener((tabId) => {
  api.storage.session.remove('seek:' + tabId).catch(() => {});
});

/** Po załadowaniu karty: przewiń (jeśli trzeba) i pokaż odblokowane osiągnięcie. */
function setPending(tabId, time, achievements) {
  return api.storage.session.set({ ['seek:' + tabId]: { time, achievements, at: Date.now() } });
}

async function consumePendingSeek(tabId) {
  const key = 'seek:' + tabId;
  const pending = (await api.storage.session.get(key))[key];
  if (!pending) return;
  await api.storage.session.remove(key);
  if (Date.now() - pending.at > 120000) return;
  const achievements = Array.isArray(pending.achievements) ? pending.achievements : [];
  // Skrypt na stronie sam czeka na odtwarzacz i sam pokazuje powiadomienie.
  if (pending.time != null) TM.runInTab(tabId, 'seek', [pending.time, await seekOptions(achievements)]).catch(() => {});
  else if (achievements.length) TM.runInTab(tabId, 'toast', [{ tone: 'ok', achievements, labels: pageLabels() }], [0]).catch(() => {});
}

/** Teksty powiadomienia na stronie w języku z ustawień (skrypt strony zna tylko język przeglądarki). */
const pageLabels = () => Object.fromEntries(['toastResumed', 'newAchievement', 'newAchievements', 'live'].map((k) => [k, t(k)]));

async function seekOptions(achievements) {
  const settings = await TM.getSettings();
  await TM.ready;
  return { achievements, toast: settings.toasts, labels: pageLabels() };
}

async function openList() {
  await api.tabs.create({ url: api.runtime.getURL('popup/popup.html?view=page') });
}

/* ---------- Edycja listy ---------- */

async function updateEntry(id, patch) {
  const res = await serial(async () => {
    const entries = await getEntries();
    const entry = entries[id];
    if (!entry) return { ok: false, reason: 'missing' };
    const wasDone = entry.status === 'done';
    if (patch && (patch.status === 'watching' || patch.status === 'done')) entry.status = patch.status;
    await api.storage.local.set({ entries });
    return { ok: true, entry, becameDone: !wasDone && entry.status === 'done' };
  });
  if (res.becameDone) await track('done', { entry: res.entry });
  return res;
}

async function deleteEntry(id) {
  return serial(async () => {
    const entries = await getEntries();
    const entry = entries[id];
    if (!entry) return { ok: false, reason: 'missing' };
    const thumbKey = 'thumb:' + id;
    const thumb = (await api.storage.local.get(thumbKey))[thumbKey] || null;
    delete entries[id];
    await api.storage.local.set({ entries });
    await api.storage.local.remove(thumbKey);
    return { ok: true, entry, thumb };
  });
}

/** Usuwa wszystkie nagrania i kadry; osiągnięcia i ustawienia zostają. */
async function clearEntries() {
  return serial(async () => {
    const all = await api.storage.local.get(null);
    await api.storage.local.remove(['entries', ...Object.keys(all).filter((k) => k.startsWith('thumb:'))]);
    return { ok: true };
  });
}

async function restoreEntry(entry, thumb) {
  if (!entry || typeof entry.id !== 'string' || typeof entry.key !== 'string' || typeof entry.url !== 'string') {
    return { ok: false, reason: 'invalid' };
  }
  return serial(async () => {
    const entries = await getEntries();
    entries[entry.id] = entry;
    const write = { entries };
    if (typeof thumb === 'string' && thumb.startsWith('data:image/')) write['thumb:' + entry.id] = thumb;
    await api.storage.local.set(write);
    return { ok: true };
  });
}

/* ---------- Import listy z pliku ---------- */

const IMG_URL = /^(https:\/\/|data:image\/(png|jpe?g|webp|gif|svg\+xml|x-icon|vnd\.microsoft\.icon)[;,])/i;
const THUMB_DATA = /^data:image\/(jpeg|png|webp);base64,/;

/** Plik pochodzi od innej osoby: bierzemy tylko znane pola, z kontrolą typów i długości. */
function sanitizeImported(raw, now) {
  if (!raw || typeof raw !== 'object') return null;
  let url;
  try {
    url = new URL(String(raw.url));
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  const info = TM.parseVideoUrl(url.href);
  if (!info) return null;
  const num = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);
  const img = (v) => (typeof v === 'string' && v.length < 300000 && IMG_URL.test(v) ? v : '');
  const title = typeof raw.title === 'string' ? raw.title.trim().slice(0, 300) : '';
  const updatedAt = num(raw.updatedAt);
  return {
    id: crypto.randomUUID(),
    key: info.key,
    platform: info.platform,
    url: url.href,
    title: title || TM.siteOf(url.href),
    site: TM.siteOf(url.href),
    favicon: img(raw.favicon),
    image: img(raw.image),
    time: num(raw.time) || 0,
    duration: num(raw.duration),
    live: raw.live === true,
    kind: raw.kind === 'audio' ? 'audio' : 'video',
    status: raw.status === 'done' ? 'done' : 'watching',
    hasThumb: false,
    createdAt: now,
    updatedAt: updatedAt && updatedAt <= now ? updatedAt : now,
  };
}

/** Dodaje nagrania z pliku. Te, które już są na liście, zostają bez zmian. */
async function importEntries(list) {
  if (!Array.isArray(list)) return { ok: false, reason: 'invalid' };
  return serial(async () => {
    const entries = await getEntries();
    const keys = new Set(Object.values(entries).map((e) => e.key));
    const thumbs = {};
    const now = Date.now();
    let added = 0;
    let skipped = 0;
    let invalid = 0;

    for (const raw of list.slice(0, 5000)) {
      const entry = sanitizeImported(raw, now);
      if (!entry) {
        invalid++;
        continue;
      }
      if (keys.has(entry.key)) {
        skipped++;
        continue;
      }
      keys.add(entry.key);
      if (typeof raw.thumb === 'string' && raw.thumb.length < 200000 && THUMB_DATA.test(raw.thumb)) {
        entry.hasThumb = true;
        thumbs['thumb:' + entry.id] = raw.thumb;
      }
      entries[entry.id] = entry;
      added++;
    }

    try {
      await api.storage.local.set({ entries, ...thumbs });
    } catch {
      // Za mało miejsca na kadry: zapisz same nagrania.
      for (const e of Object.values(entries)) if (thumbs['thumb:' + e.id]) e.hasThumb = false;
      await api.storage.local.set({ entries });
    }
    return { ok: true, added, skipped, invalid };
  });
}

/* ---------- Osiągnięcia ---------- */

const KEEP = 20; // wystarczy do najwyższego progu, a lista się nie rozrasta

function addUnique(list, value) {
  if (value && !list.includes(value) && list.length < KEEP) list.push(value);
}

/** Liczniki odtworzone z listy, dla osób, które zapisywały momenty przed pojawieniem się osiągnięć. */
function seedStats(entries) {
  const stats = { v: 1, saves: 0, resumes: 0, shares: 0, shortcut: 0, night: 0, long: 0, live: 0, sites: [], doneKeys: [] };
  for (const e of Object.values(entries || {})) {
    stats.saves++;
    addUnique(stats.sites, e.site);
    if (e.status === 'done') addUnique(stats.doneKeys, e.key);
    if (e.live) stats.live = 1;
    else if (e.time >= 7200) stats.long = 1;
  }
  return stats;
}

function applyEvent(stats, event, data) {
  if (event === 'save') {
    const { entry, previous, via } = data;
    stats.saves++;
    addUnique(stats.sites, entry.site);
    if (new Date().getHours() < 4) stats.night = 1;
    if (entry.live) stats.live = 1;
    else if (entry.time >= 7200) stats.long = 1;
    if (via === 'shortcut') stats.shortcut = 1;
    if (entry.status === 'done' && !(previous && previous.status === 'done')) addUnique(stats.doneKeys, entry.key);
  } else if (event === 'done') {
    addUnique(stats.doneKeys, data.entry.key);
  } else if (event === 'resume') {
    stats.resumes++;
  } else if (event === 'share') {
    stats.shares++;
  }
}

let achQueue = Promise.resolve();

/** Liczy zdarzenie i zwraca osiągnięcia odblokowane właśnie teraz. Osobna kolejka niż lista, żeby się nie blokowały. */
function track(event, data = {}) {
  const run = async () => {
    const got = await api.storage.local.get(['stats', 'achievements', 'entries']);
    const stats = got.stats && got.stats.v === 1 ? got.stats : seedStats(got.entries);
    const unlocked = Object.assign({}, got.achievements);
    applyEvent(stats, event, data);
    const fresh = [];
    const now = Date.now();
    for (const a of TM.ACHIEVEMENTS) {
      if (!unlocked[a.id] && TM.achProgress(a, stats) >= a.goal) {
        unlocked[a.id] = now;
        fresh.push(a);
      }
    }
    await api.storage.local.set({ stats, achievements: unlocked });
    return fresh;
  };
  const result = achQueue.then(run, run).catch(() => []);
  achQueue = result;
  return result;
}

/** To, co powiadomienie na stronie pokazuje o nowym osiągnięciu. */
const announce = (fresh) => (fresh || []).map((a) => ({ title: a.title, desc: a.desc }));

/* ---------- Wiadomości z okienka ---------- */

async function handleMessage(msg) {
  switch (msg && msg.type) {
    case 'save':
      return saveFromTab(await api.tabs.get(msg.tabId), { silent: !!msg.silent });
    case 'open':
      return openEntry(msg.id);
    case 'update':
      return updateEntry(msg.id, msg.patch);
    case 'delete':
      return deleteEntry(msg.id);
    case 'restore':
      return restoreEntry(msg.entry, msg.thumb);
    case 'import':
      return importEntries(msg.entries);
    case 'clear':
      return clearEntries();
    case 'openList':
      await openList();
      return { ok: true };
    case 'track':
      // Z okienka przychodzi tylko udostępnienie; resztę liczy tło.
      if (msg.event !== 'share') return { ok: false, reason: 'unknown' };
      await track('share');
      return { ok: true };
    default:
      return { ok: false, reason: 'unknown' };
  }
}

api.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (sender.id !== api.runtime.id) return false;
  handleMessage(msg).then(sendResponse, (err) =>
    sendResponse({ ok: false, reason: 'error', message: String((err && err.message) || err) })
  );
  return true;
});
