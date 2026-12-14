if (typeof importScripts === 'function') importScripts('lib/shared.js');

const { api, t } = TM;
const COLOR = { marker: '#FFB627', ink: '#241505', alert: '#FF8D72' };
const MENU = {
  save: 'tm-save',
  saveTab: 'tm-save-tab',
  saveAction: 'tm-save-action',
  openList: 'tm-open-list',
};
const STATUSES = ['watching', 'done'];
const DONE_RATIO = 0.95;
const MIN_SEEK_TIME = 2;
const LONG_VIDEO = 2 * 60 * 60;
const NIGHT_END_HOUR = 4;
const BADGE_MS = 2500;
const PENDING_TTL = 2 * 60 * 1000;
const MAX_FAVICON_URL = 4096;
const MAX_TITLE = 300;
const MAX_IMAGE_URL = 300000;
const MAX_IMPORT = 5000;
const MAX_IMPORT_THUMB = 200000;
const STAT_LIST_LIMIT = 20;
const THUMB = { width: 320, minHeight: 120, maxHeight: 240, minCropWidth: 60, minCropHeight: 40, sampleStep: 37, darkLimit: 10 };
const THUMB_DATA = /^data:image\/(jpeg|png|webp);base64,/;
const PAGE_LABELS = ['toastResumed', 'newAchievement', 'newAchievements', 'live'];

function createMenu(props) {
  try {
    api.contextMenus.create(props, () => void api.runtime.lastError);
  } catch {}
}

async function setupMenus() {
  await TM.ready;
  try {
    await api.contextMenus.removeAll();
  } catch {}
  createMenu({
    id: MENU.save,
    title: t('menuSave'),
    contexts: ['page', 'frame', 'video', 'audio', 'link', 'image', 'selection'],
  });
  if (TM.IS_FIREFOX) createMenu({ id: MENU.saveTab, title: t('menuSave'), contexts: ['tab'] });
  createMenu({ id: MENU.saveAction, title: t('menuSaveAction'), contexts: ['action'] });
  createMenu({ id: MENU.openList, title: t('openInTab'), contexts: ['action'] });
  api.action.setTitle({ title: t('actionTitle') }).catch(() => {});
}

api.runtime.onInstalled.addListener(() => {
  void setupMenus();
  void track('init');
});
api.runtime.onStartup.addListener(setupMenus);

api.storage.onChanged.addListener(async (changes, area) => {
  const change = area === 'local' && changes.settings;
  if (!change || change.oldValue?.lang === change.newValue?.lang) return;
  await TM.useLanguage(change.newValue?.lang);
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

let queue = Promise.resolve();
const serial = (fn) => (queue = queue.then(fn, fn));

async function flashBadge(tabId, text, color = COLOR.marker) {
  try {
    await api.action.setBadgeBackgroundColor({ tabId, color });
    if (api.action.setBadgeTextColor) await api.action.setBadgeTextColor({ tabId, color: COLOR.ink });
    await api.action.setBadgeText({ tabId, text });
    setTimeout(() => api.action.setBadgeText({ tabId, text: '' }).catch(() => {}), BADGE_MS);
  } catch {}
}

async function blobToDataUrl(blob) {
  const CHUNK = 0x8000;
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += CHUNK) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
  return `data:${blob.type};base64,${btoa(bin)}`;
}

function visibleCrop(rect, dpr, bitmap) {
  const x = Math.round(Math.max(0, rect.x) * dpr);
  const y = Math.round(Math.max(0, rect.y) * dpr);
  const w = Math.min(bitmap.width, Math.round((rect.x + rect.w) * dpr)) - x;
  const h = Math.min(bitmap.height, Math.round((rect.y + rect.h) * dpr)) - y;
  return w < THUMB.minCropWidth || h < THUMB.minCropHeight ? null : { x, y, w, h };
}

function drawCentered(bitmap, { x, y, w, h }) {
  const width = THUMB.width;
  const height = Math.min(THUMB.maxHeight, Math.max(THUMB.minHeight, Math.round((width * h) / w)));
  const canvas = new OffscreenCanvas(width, height);
  const scale = Math.max(width / w, height / h);
  const sw = width / scale;
  const sh = height / scale;
  canvas.getContext('2d').drawImage(bitmap, x + (w - sw) / 2, y + (h - sh) / 2, sw, sh, 0, 0, width, height);
  return canvas;
}

function isNearlyBlack(canvas) {
  const px = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
  let sum = 0;
  let n = 0;
  for (let i = 0; i < px.length; i += 4 * THUMB.sampleStep) {
    sum += px[i] * 0.2126 + px[i + 1] * 0.7152 + px[i + 2] * 0.0722;
    n++;
  }
  return sum / n < THUMB.darkLimit;
}

async function captureThumb(tab, rect, dpr) {
  const shot = await api.tabs.captureVisibleTab(tab.windowId, { format: 'jpeg', quality: 88 });
  const bitmap = await createImageBitmap(await (await fetch(shot)).blob());
  const crop = visibleCrop(rect, dpr, bitmap);
  const canvas = crop && drawCentered(bitmap, crop);
  bitmap.close?.();
  if (!canvas || isNearlyBlack(canvas)) return null;
  return blobToDataUrl(await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.72 }));
}

function samePage(a, b) {
  try {
    const x = new URL(a);
    const y = new URL(b);
    return x.origin === y.origin && x.pathname === y.pathname;
  } catch {
    return false;
  }
}

function absoluteRect(best, top) {
  if (best.frameId === 0) return best.media.rect;
  const frames = (top && top.meta && top.meta.frames) || [];
  const f = frames.find((frame) => samePage(frame.src, best.url));
  if (!f) return null;
  const r = best.media.rect;
  return { x: f.x + r.x, y: f.y + r.y, w: Math.min(r.w, f.w), h: Math.min(r.h, f.h) };
}

async function thumbOf(tab, best, top) {
  if (best.media.kind !== 'video' || !tab.active) return null;
  const rect = absoluteRect(best, top);
  if (!rect) return null;
  await TM.runInTab(tab.id, 'hideToast', [], [0]).catch(() => {});
  return captureThumb(tab, rect, top?.meta?.dpr || 1).catch(() => null);
}

function storeEntry(tab, best, top, thumb, autoDone) {
  const { media } = best;
  const meta = (top && top.meta) || {};
  const pageUrl = (top && top.url) || tab.url;
  const info = TM.parseVideoUrl(pageUrl) || { platform: 'web', key: 'web:' + pageUrl, id: null };

  return serial(async () => {
    const entries = await TM.getEntries();
    const previous = Object.values(entries).find((e) => e.key === info.key) || null;
    const hadThumb = !!(previous && previous.hasThumb);
    const id = previous ? previous.id : crypto.randomUUID();
    const now = Date.now();
    const finished = autoDone && !!media.duration && media.time / media.duration >= DONE_RATIO;

    const entry = {
      id,
      key: info.key,
      platform: info.platform,
      url: pageUrl,
      title: meta.title || tab.title || TM.siteOf(pageUrl),
      site: TM.siteOf(pageUrl),
      favicon: tab.favIconUrl && tab.favIconUrl.length < MAX_FAVICON_URL ? tab.favIconUrl : meta.favicon || '',
      image: info.platform === 'youtube' ? `https://i.ytimg.com/vi/${info.id}/mqdefault.jpg` : meta.image || '',
      time: media.time,
      duration: media.duration,
      live: !!media.live,
      kind: media.kind,
      status: finished ? 'done' : 'watching',
      hasThumb: !!thumb || hadThumb,
      createdAt: previous ? previous.createdAt : now,
      updatedAt: now,
    };
    entries[id] = entry;

    try {
      await api.storage.local.set(thumb ? { entries, [TM.thumbKey(id)]: thumb } : { entries });
    } catch {
      entry.hasThumb = hadThumb;
      await api.storage.local.set({ entries });
    }
    return { entry, previous };
  });
}

function savedLabel(entry, previous) {
  if (entry.status === 'done') return 'toastSavedDone';
  return previous ? 'toastUpdated' : 'toastSaved';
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
  const settings = await TM.currentSettings();
  const toast = (payload) => (silent ? null : showToast(tab.id, payload));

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

  const thumb = settings.thumbs ? await thumbOf(tab, best, top) : null;
  const { entry, previous } = await storeEntry(tab, best, top, thumb, settings.autoDone);
  const fresh = await track('save', { entry, previous, via });
  if (settings.toasts) {
    toast({
      tone: 'ok',
      label: t(savedLabel(entry, previous)),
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

const pageLabels = () => Object.fromEntries(PAGE_LABELS.map((key) => [key, t(key)]));

function showToast(tabId, payload) {
  return TM.runInTab(tabId, 'toast', [{ ...payload, labels: pageLabels() }], [0]).catch(() => {});
}

async function seekInTab(tabId, time, achievements) {
  const settings = await TM.currentSettings();
  TM.runInTab(tabId, 'seek', [time, { achievements, toast: settings.toasts, labels: pageLabels() }]).catch(() => {});
}

async function findTab(key) {
  const tabs = await api.tabs.query({});
  return tabs.find((tab) => tab.url && TM.parseVideoUrl(tab.url)?.key === key);
}

async function focusTab(tab) {
  await api.tabs.update(tab.id, { active: true });
  await api.windows.update(tab.windowId, { focused: true });
}

async function openEntry(id) {
  const entry = (await TM.getEntries())[id];
  if (!entry) return { ok: false, reason: 'missing' };

  const resumeUrl = TM.buildResumeUrl(entry.url, entry.time);
  const scriptSeek = TM.needsScriptSeek(entry.platform);
  const fresh = await track('resume');
  const settings = await TM.currentSettings();
  const achievements = settings.toasts && settings.achievements ? announce(fresh) : [];

  const open = await findTab(entry.key);
  if (open) {
    await focusTab(open);
    if (scriptSeek) {
      await seekInTab(open.id, entry.time, achievements);
    } else {
      if (achievements.length) await setPending(open.id, null, achievements);
      await api.tabs.update(open.id, { url: resumeUrl });
    }
    return { ok: true };
  }

  const tab = await api.tabs.create({ url: resumeUrl });
  const seek = scriptSeek && entry.time >= MIN_SEEK_TIME;
  if (seek || achievements.length) await setPending(tab.id, seek ? entry.time : null, achievements);
  return { ok: true };
}

const pendingKey = (tabId) => 'seek:' + tabId;

api.tabs.onUpdated.addListener((tabId, change) => {
  if (change.status === 'complete') void consumePending(tabId);
});

api.tabs.onRemoved.addListener((tabId) => {
  api.storage.session.remove(pendingKey(tabId)).catch(() => {});
});

function setPending(tabId, time, achievements) {
  return api.storage.session.set({ [pendingKey(tabId)]: { time, achievements, at: Date.now() } });
}

async function consumePending(tabId) {
  const key = pendingKey(tabId);
  const pending = (await api.storage.session.get(key))[key];
  if (!pending) return;
  await api.storage.session.remove(key);
  if (Date.now() - pending.at > PENDING_TTL) return;
  const achievements = Array.isArray(pending.achievements) ? pending.achievements : [];
  if (pending.time != null) await seekInTab(tabId, pending.time, achievements);
  else if (achievements.length) showToast(tabId, { tone: 'ok', achievements });
}

async function openList() {
  await api.tabs.create({ url: api.runtime.getURL('popup/popup.html?view=page') });
}

async function updateEntry(id, patch) {
  const res = await serial(async () => {
    const entries = await TM.getEntries();
    const entry = entries[id];
    if (!entry) return { ok: false, reason: 'missing' };
    const wasDone = entry.status === 'done';
    if (patch && STATUSES.includes(patch.status)) entry.status = patch.status;
    await api.storage.local.set({ entries });
    return { ok: true, entry, becameDone: !wasDone && entry.status === 'done' };
  });
  if (res.becameDone) await track('done', { entry: res.entry });
  return res;
}

async function deleteEntry(id) {
  return serial(async () => {
    const entries = await TM.getEntries();
    const entry = entries[id];
    if (!entry) return { ok: false, reason: 'missing' };
    const key = TM.thumbKey(id);
    const thumb = (await api.storage.local.get(key))[key] || null;
    delete entries[id];
    await api.storage.local.set({ entries });
    await api.storage.local.remove(key);
    return { ok: true, entry, thumb };
  });
}

async function clearEntries() {
  return serial(async () => {
    const all = await api.storage.local.get(null);
    await api.storage.local.remove(['entries', ...Object.keys(all).filter((key) => TM.isThumbKey(key))]);
    return { ok: true };
  });
}

async function restoreEntry(entry, thumb) {
  if (!entry || typeof entry.id !== 'string' || typeof entry.key !== 'string' || typeof entry.url !== 'string') {
    return { ok: false, reason: 'invalid' };
  }
  return serial(async () => {
    const entries = await TM.getEntries();
    entries[entry.id] = entry;
    const write = { entries };
    if (typeof thumb === 'string' && thumb.startsWith('data:image/')) write[TM.thumbKey(entry.id)] = thumb;
    await api.storage.local.set(write);
    return { ok: true };
  });
}

const validNumber = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);
const validImage = (v) => (typeof v === 'string' && v.length < MAX_IMAGE_URL && TM.IMG_URL.test(v) ? v : '');
const validThumb = (v) => typeof v === 'string' && v.length < MAX_IMPORT_THUMB && THUMB_DATA.test(v);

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
  const title = typeof raw.title === 'string' ? raw.title.trim().slice(0, MAX_TITLE) : '';
  const updatedAt = validNumber(raw.updatedAt);
  return {
    id: crypto.randomUUID(),
    key: info.key,
    platform: info.platform,
    url: url.href,
    title: title || TM.siteOf(url.href),
    site: TM.siteOf(url.href),
    favicon: validImage(raw.favicon),
    image: validImage(raw.image),
    time: validNumber(raw.time) || 0,
    duration: validNumber(raw.duration),
    live: raw.live === true,
    kind: raw.kind === 'audio' ? 'audio' : 'video',
    status: raw.status === 'done' ? 'done' : 'watching',
    hasThumb: false,
    createdAt: now,
    updatedAt: updatedAt && updatedAt <= now ? updatedAt : now,
  };
}

async function importEntries(list) {
  if (!Array.isArray(list)) return { ok: false, reason: 'invalid' };
  return serial(async () => {
    const entries = await TM.getEntries();
    const keys = new Set(Object.values(entries).map((e) => e.key));
    const thumbs = {};
    const now = Date.now();
    let added = 0;
    let skipped = 0;
    let invalid = 0;

    for (const raw of list.slice(0, MAX_IMPORT)) {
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
      if (validThumb(raw.thumb)) {
        entry.hasThumb = true;
        thumbs[TM.thumbKey(entry.id)] = raw.thumb;
      }
      entries[entry.id] = entry;
      added++;
    }

    try {
      await api.storage.local.set({ entries, ...thumbs });
    } catch {
      for (const e of Object.values(entries)) if (thumbs[TM.thumbKey(e.id)]) e.hasThumb = false;
      await api.storage.local.set({ entries });
    }
    return { ok: true, added, skipped, invalid };
  });
}

function addUnique(list, value) {
  if (value && !list.includes(value) && list.length < STAT_LIST_LIMIT) list.push(value);
}

function countSave(stats, entry) {
  stats.saves++;
  addUnique(stats.sites, entry.site);
  if (entry.live) stats.live = 1;
  else if (entry.time >= LONG_VIDEO) stats.long = 1;
}

function seedStats(entries) {
  const stats = { v: 1, saves: 0, resumes: 0, shares: 0, shortcut: 0, night: 0, long: 0, live: 0, sites: [], doneKeys: [] };
  for (const e of Object.values(entries || {})) {
    countSave(stats, e);
    if (e.status === 'done') addUnique(stats.doneKeys, e.key);
  }
  return stats;
}

function applyEvent(stats, event, data) {
  if (event === 'save') {
    const { entry, previous, via } = data;
    countSave(stats, entry);
    if (new Date().getHours() < NIGHT_END_HOUR) stats.night = 1;
    if (via === 'shortcut') stats.shortcut = 1;
    if (entry.status === 'done' && previous?.status !== 'done') addUnique(stats.doneKeys, entry.key);
  } else if (event === 'done') {
    addUnique(stats.doneKeys, data.entry.key);
  } else if (event === 'resume') {
    stats.resumes++;
  } else if (event === 'share') {
    stats.shares++;
  }
}

let achQueue = Promise.resolve();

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

const announce = (fresh) => (fresh || []).map((a) => ({ title: a.title, desc: a.desc }));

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
