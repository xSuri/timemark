'use strict';

const { api, VERSION, IS_FIREFOX, formatTime, timeAgo, siteOf, parseVideoUrl, pickBest, runInTab, progressOf, t } = TM;
const PARAMS = new URLSearchParams(location.search);
const IS_PAGE = PARAMS.get('view') === 'page';
const POLL_MS = 1000;
const LIST_REFRESH_MS = 60 * 1000;
const SNACK_MS = 3500;
const SNACK_UNDO_MS = 6000;
const FLASH_MS = 1600;
const SAVED_MS = 1800;
const ERROR_MS = 5000;
const POP_MS = 4200;
const POP_GAP_MS = 250;
const ARM_MS = 4000;
const ICON_FX_MS = 800;
const MAX_IMPORT_BYTES = 60 * 1024 * 1024;
const SVG_NS = 'http://www.w3.org/2000/svg';
const REDUCED_MOTION = matchMedia('(prefers-reduced-motion: reduce)');

document.body.classList.toggle('page', IS_PAGE);

const $ = (id) => document.getElementById(id);
const send = (msg) => api.runtime.sendMessage(msg);

const state = {
  entries: [],
  thumbs: new Map(),
  filter: 'watching',
  query: '',
  shortcut: '',
  openShortcut: '',
  tab: null,
  now: { status: 'loading' },
  saving: false,
  savedUntil: 0,
  error: '',
  focusIndex: null,
  settings: {},
};

const ICONS = {
  expand: ['M14 4h6v6M20 4l-8 8', 'M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4'],
  check: 'M5 12.5l4.5 4.5L19 7.5',
  undo: 'M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11',
  trash: ['M4 7h16M9 7V4h6v3', 'M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M10 11v6M14 11v6'],
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4',
  bookmark: 'M7 3.5h10v17l-5-4-5 4z',
  pointer: 'M5 3.5l13.5 6.8-5.8 1.9-1.9 5.8z',
  tab: 'M3 20V8.5h6.5L12 5h9v15z',
  keyboard: 'M3 6h18v12H3zM7 10h.01M11 10h.01M15 10h.01M7.5 14h9',
  share: ['M12 15V4M8 8l4-4 4 4', 'M5 13v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5'],
  heart: 'M12 20s-7.2-4.4-8.9-8.8C1.9 8 4 4.8 7.3 4.8c1.9 0 3.3 1 4.7 2.8 1.4-1.8 2.8-2.8 4.7-2.8 3.3 0 5.4 3.2 4.2 6.4C19.2 15.6 12 20 12 20z',
  link: ['M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1', 'M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1'],
  copy: 'M9 9h10v11H9zM5 15V5a1 1 0 0 1 1-1h9',
  markdown: 'M3 6h18v12H3zM6.5 15V9l2.5 3 2.5-3v6M16.5 9v6M14.5 13l2 2 2-2',
  download: 'M12 4v11M7.5 10.5 12 15l4.5-4.5M5 20h14',
  upload: 'M12 15V4M7.5 8.5 12 4l4.5 4.5M5 20h14',
  close: 'M6 6l12 12M18 6 6 18',
  gear: [
    'M10.1 4.9L10.6 2.5L13.4 2.5L13.9 4.9L15.7 5.6L17.7 4.3L19.7 6.3L18.4 8.3L19.1 10.1L21.5 10.6L21.5 13.4L19.1 13.9L18.4 15.7L19.7 17.7L17.7 19.7L15.7 18.4L13.9 19.1L13.4 21.5L10.6 21.5L10.1 19.1L8.3 18.4L6.3 19.7L4.3 17.7L5.6 15.7L4.9 13.9L2.5 13.4L2.5 10.6L4.9 10.1L5.6 8.3L4.3 6.3L6.3 4.3L8.3 5.6z',
    'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  ],
  trophy: 'M8 4h8v5a4 4 0 0 1-8 0zM8 6H5.5a2.5 2.5 0 0 0 2.6 3.9M16 6h2.5a2.5 2.5 0 0 1-2.6 3.9M12 13v4M8.5 20.5h7M9.5 17h5v3.5h-5z',
  film: 'M4 4.5h16v15H4zM8 4.5v15M16 4.5v15M4 9h4M4 15h4M16 9h4M16 15h4',
  archive: 'M3.5 4.5h17v4h-17zM5 8.5v11h14v-11M10 12.5h4',
  replay: 'M4.2 13.5A8 8 0 1 0 6.3 6.3L4 8.5M4 4v4.5h4.5M10.5 9.5v5l4-2.5z',
  flag: 'M5.5 21V4M5.5 4.5h11.5l-2.5 4 2.5 4H5.5',
  globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c2.4 2.6 3.6 5.6 3.6 9s-1.2 6.4-3.6 9c-2.4-2.6-3.6-5.6-3.6-9S9.6 5.6 12 3z',
  moon: 'M19.5 14.6A7.5 7.5 0 0 1 9.4 4.5a7.5 7.5 0 1 0 10.1 10.1z',
  hourglass: 'M7 3.5h10M7 20.5h10M8 3.5c0 4.5 8 4.5 8 8.5s-8 4-8 8.5M16 3.5c0 4.5-8 4.5-8 8.5s8 4 8 8.5',
  broadcast: 'M12 13.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM8.6 8.6a4.8 4.8 0 0 0 0 6.8M15.4 8.6a4.8 4.8 0 0 1 0 6.8M5.6 5.6a9 9 0 0 0 0 12.8M18.4 5.6a9 9 0 0 1 0 12.8',
  bolt: 'M13 3 5.5 13.5H12L11 21l7.5-10.5H12z',
  github: { fill: 'M12 .8a11.2 11.2 0 0 0-3.54 21.83c.56.1.77-.24.77-.54v-1.9c-3.12.68-3.77-1.5-3.77-1.5-.51-1.3-1.25-1.64-1.25-1.64-1.02-.7.08-.68.08-.68 1.12.08 1.71 1.15 1.71 1.15 1 1.72 2.62 1.22 3.26.93.1-.72.39-1.22.71-1.5-2.49-.28-5.11-1.25-5.11-5.54 0-1.22.44-2.22 1.15-3-.12-.29-.5-1.43.1-2.97 0 0 .95-.3 3.09 1.15a10.7 10.7 0 0 1 5.62 0c2.14-1.45 3.08-1.15 3.08-1.15.61 1.54.23 2.68.11 2.97.72.78 1.15 1.78 1.15 3 0 4.3-2.62 5.25-5.12 5.53.4.35.76 1.03.76 2.08v3.08c0 .3.2.65.78.54A11.2 11.2 0 0 0 12 .8z' },
  play: { fill: 'M10.09 6.03L18.11 10.87Q20 12 18.11 13.13L10.09 17.97Q8.2 19.1 8.2 16.9V7.1Q8.2 4.9 10.09 6.03z' },
  pause: {
    fill: 'M7 6.2A1.2 1.2 0 0 1 8.2 5h1.6A1.2 1.2 0 0 1 11 6.2v11.6a1.2 1.2 0 0 1-1.2 1.2H8.2A1.2 1.2 0 0 1 7 17.8zM13 6.2A1.2 1.2 0 0 1 14.2 5h1.6A1.2 1.2 0 0 1 17 6.2v11.6a1.2 1.2 0 0 1-1.2 1.2h-1.6a1.2 1.2 0 0 1-1.2-1.2z',
  },
  live: { fill: 'M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8z' },
  heartFill: { fill: 'M12 20s-7.2-4.4-8.9-8.8C1.9 8 4 4.8 7.3 4.8c1.9 0 3.3 1 4.7 2.8 1.4-1.8 2.8-2.8 4.7-2.8 3.3 0 5.4 3.2 4.2 6.4C19.2 15.6 12 20 12 20z' },
};

function icon(name) {
  const spec = ICONS[name];
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.dataset.i = name;
  const filled = typeof spec === 'object' && !Array.isArray(spec);
  if (filled) {
    svg.setAttribute('fill', 'currentColor');
  } else {
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.8');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
  }
  for (const d of filled ? [spec.fill] : [].concat(spec)) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k === 'style') for (const [sk, sv] of Object.entries(v)) el.style.setProperty(sk, sv);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid);
  return el;
}

function localize() {
  document.documentElement.lang = TM.LANG;
  for (const el of document.querySelectorAll('[data-i18n]')) {
    const lead = el.querySelector(':scope > svg');
    el.textContent = t(el.dataset.i18n);
    if (lead) el.prepend(lead);
  }
  for (const el of document.querySelectorAll('[data-i18n-label]')) {
    el.title = t(el.dataset.i18nLabel);
    el.setAttribute('aria-label', el.title);
  }
  for (const el of document.querySelectorAll('[data-i18n-aria]')) el.setAttribute('aria-label', t(el.dataset.i18nAria));
  for (const el of document.querySelectorAll('[data-i18n-placeholder]')) el.placeholder = t(el.dataset.i18nPlaceholder);
}

function keyChips(shortcut) {
  if (!shortcut) return [];
  const parts = shortcut.includes('+') ? shortcut.split('+') : [...shortcut];
  return parts.map((k) => h('kbd', { text: k.trim() }));
}

function iconButton(name, label, onClick, extraClass) {
  return h(
    'button',
    { class: 'icon-btn' + (extraClass ? ' ' + extraClass : ''), type: 'button', title: label, 'aria-label': label, onclick: onClick },
    icon(name)
  );
}

function setFavicon(img, url) {
  if (!url) {
    img.hidden = true;
    img.removeAttribute('src');
    return;
  }
  if (img.getAttribute('src') === url) return;
  img.hidden = false;
  img.referrerPolicy = 'no-referrer';
  img.onerror = () => {
    img.hidden = true;
  };
  img.src = url;
}

function placeIcons() {
  for (const el of document.querySelectorAll('[data-icon]')) el.prepend(icon(el.dataset.icon));
}

function restartAnimation(el, className) {
  el.classList.remove(className);
  void el.offsetWidth;
  el.classList.add(className);
}

const byRecent = (a, b) => b.updatedAt - a.updatedAt;

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = h('textarea', { style: { position: 'fixed', top: '0', left: '0', opacity: '0' } });
    ta.value = text;
    document.body.append(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}

function collapse(row) {
  if (!row || REDUCED_MOTION.matches) return Promise.resolve();
  row.style.overflow = 'hidden';
  return row
    .animate(
      [
        { height: row.offsetHeight + 'px', opacity: 1 },
        { height: '0px', opacity: 0 },
      ],
      { duration: 190, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' }
    )
    .finished.catch(() => {});
}

async function readThumbs(entries) {
  const keys = entries.map((e) => TM.thumbKey(e.id));
  const stored = keys.length ? await api.storage.local.get(keys) : {};
  return Object.entries(stored).map(([key, data]) => [TM.thumbIdOf(key), data]);
}

async function loadEntries() {
  state.entries = Object.values(await TM.getEntries());
  renderList();
  await loadThumbs();
}

async function loadThumbs() {
  const missing = state.entries.filter((e) => e.hasThumb && !state.thumbs.has(e.id));
  if (!missing.length) return;
  for (const [id, data] of await readThumbs(missing)) state.thumbs.set(id, data);
  renderList();
}

function ring() {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'thumb-ring');
  svg.setAttribute('viewBox', '0 0 36 36');
  svg.setAttribute('aria-hidden', 'true');
  const c = document.createElementNS(SVG_NS, 'circle');
  for (const [k, v] of Object.entries({ cx: 18, cy: 18, r: 17, pathLength: 100 })) c.setAttribute(k, v);
  svg.append(c);
  return svg;
}

function placeholder(e) {
  return h(
    'span',
    { class: 'thumb-ph' },
    e.favicon ? h('img', { src: e.favicon, alt: '', referrerpolicy: 'no-referrer', onerror: (ev) => ev.target.remove() }) : null
  );
}

function rowFor(e) {
  const src = state.thumbs.get(e.id) || e.image;
  const p = progressOf(e);

  const thumb = h(
    'span',
    { class: 'thumb' },
    src
      ? h('img', {
          src,
          alt: '',
          loading: 'lazy',
          decoding: 'async',
          referrerpolicy: 'no-referrer',
          onerror: (ev) => ev.target.replaceWith(placeholder(e)),
        })
      : placeholder(e),
    p > 0 ? h('span', { class: 'thumb-track', style: { '--p': p.toFixed(4) } }) : null,
    h('span', { class: 'thumb-play' }, h('span', { class: 'thumb-btn' }, ring(), icon('play')))
  );

  const body = h(
    'span',
    { class: 'row-body' },
    h(
      'span',
      { class: 'row-tc' },
      e.live ? h('span', { class: 'live', text: t('live') }) : h('span', { class: 'tc', text: formatTime(e.time) }),
      !e.live && e.duration ? h('span', { class: 'tc-of', text: '/ ' + formatTime(e.duration) }) : null
    ),
    h('span', { class: 'row-title', text: e.title || e.site }),
    h(
      'span',
      { class: 'row-meta' },
      e.favicon
        ? h('img', { class: 'fav', src: e.favicon, alt: '', referrerpolicy: 'no-referrer', onerror: (ev) => ev.target.remove() })
        : null,
      h('span', { class: 'row-site', text: e.site }),
      h('span', { class: 'row-ago', text: timeAgo(e.updatedAt), title: new Date(e.updatedAt).toLocaleString(TM.LANG) })
    )
  );

  const action = e.live ? t('openStream') : t('resumeAt', formatTime(e.time));
  const openLabel = `${action}: ${e.title || e.site}`;
  const rowOf = (ev) => ev.currentTarget.closest('.row');
  return h(
    'li',
    { class: 'row', 'data-id': e.id },
    h('button', { class: 'row-open', type: 'button', 'aria-label': openLabel, onclick: () => openEntry(e.id) }, thumb, body),
    h(
      'div',
      { class: 'row-actions' },
      iconButton('link', t('copyLink'), () => copyEntryLink(e)),
      e.status === 'done'
        ? iconButton('undo', t('moveToWatching'), (ev) => setStatus(e, 'watching', rowOf(ev)))
        : iconButton('check', t('markWatched'), (ev) => setStatus(e, 'done', rowOf(ev))),
      iconButton('trash', t('remove'), (ev) => removeEntry(e, rowOf(ev)), 'is-danger')
    )
  );
}

function renderList() {
  const sorted = [...state.entries].sort(byRecent);
  const watching = sorted.filter((e) => e.status !== 'done');
  const done = sorted.filter((e) => e.status === 'done');
  $('countWatching').textContent = watching.length;
  $('countDone').textContent = done.length;

  let items = state.filter === 'done' ? done : watching;
  const q = state.query.trim().toLocaleLowerCase(TM.LANG);
  if (q) items = items.filter((e) => `${e.title} ${e.site}`.toLocaleLowerCase(TM.LANG).includes(q));

  const active = document.activeElement;
  const focusedId = active && active.closest && $('list').contains(active) ? active.closest('.row')?.dataset.id : null;

  $('list').replaceChildren(...items.map(rowFor));
  renderEmpty(items.length, q);

  if (state.focusIndex == null && focusedId) {
    const same = document.querySelector(`.row[data-id="${CSS.escape(focusedId)}"] .row-open`);
    if (same) same.focus();
  } else if (state.focusIndex != null) {
    const rows = document.querySelectorAll('.row-open');
    const target = rows[Math.min(state.focusIndex, rows.length - 1)];
    state.focusIndex = null;
    if (target) target.focus();
    else $('search').focus();
  }
  if ($('shareSheet').open) renderShare();
}

function renderEmpty(count, q) {
  const box = $('empty');
  box.hidden = count > 0;
  if (count > 0) return void box.replaceChildren();

  if (q) {
    return void box.replaceChildren(
      h('h2', { text: t('noResults', state.query.trim()) }),
      h('p', { text: t('noResultsHint') })
    );
  }
  if (state.filter === 'done') {
    return void box.replaceChildren(
      h('h2', { text: t('doneEmpty') }),
      h('p', { text: t('doneEmptyText') })
    );
  }

  const ways = [
    ['bookmark', t(IS_PAGE ? 'wayIcon' : 'wayButton')],
    ['pointer', t('wayMenu')],
    IS_FIREFOX ? ['tab', t('wayTab')] : null,
    state.shortcut ? ['keyboard', h('span', null, t('wayShortcut') + ' ', ...keyChips(state.shortcut).flatMap((k, i) => (i ? [' ', k] : [k])))] : null,
  ].filter(Boolean);

  box.replaceChildren(
    h('img', { class: 'empty-art', src: '../assets/empty.webp', alt: '', decoding: 'async' }),
    h('h2', { text: t('emptyTitle') }),
    h('p', { text: t('emptyText') }),
    h('ul', null, ...ways.map(([ic, content]) => h('li', null, icon(ic), h('span', null, content))))
  );
}

async function openEntry(id) {
  await send({ type: 'open', id });
  if (!IS_PAGE) window.close();
}

async function setStatus(e, status, row) {
  const previous = e.status;
  await collapse(row);
  await send({ type: 'update', id: e.id, patch: { status } });
  showSnack(t(status === 'done' ? 'movedToWatched' : 'movedToWatching'), () =>
    send({ type: 'update', id: e.id, patch: { status: previous } })
  );
}

async function removeEntry(e, row) {
  await collapse(row);
  const res = await send({ type: 'delete', id: e.id });
  if (res && res.ok) showSnack(t('removed'), () => send({ type: 'restore', entry: res.entry, thumb: res.thumb }));
  else renderList();
}

async function copyEntryLink(e) {
  const link = TM_SHARE.linkFor(e);
  const hint = TM_SHARE.needsHint(e);
  const at = formatTime(e.time);
  const ok = await copyText(hint ? `${link} (${t('from', at)})` : link);
  if (!ok) return showSnack(t('copyFailed'));
  showSnack(hint ? t('copiedWithHint', at) : t('copiedLink'));
}

let snackTimer = 0;

function hideSnack() {
  clearTimeout(snackTimer);
  $('snack').hidden = true;
}

function showSnack(text, undo) {
  const snack = $('snack');
  $('snackText').textContent = text;
  $('snackUndo').hidden = !undo;
  snack.hidden = false;
  snack.style.animation = 'none';
  void snack.offsetWidth;
  snack.style.animation = '';
  $('snackUndo').onclick = undo
    ? async () => {
        hideSnack();
        await undo();
      }
    : null;
  clearTimeout(snackTimer);
  snackTimer = setTimeout(hideSnack, undo ? SNACK_UNDO_MS : SNACK_MS);
}

const SHEET_CLASSES = {
  shareSheet: ['sheet-open'],
  achSheet: ['sheet-open', 'ach-open'],
  setSheet: ['sheet-open', 'set-open'],
};

function showSheet(id) {
  hideSnack();
  document.body.classList.add(...SHEET_CLASSES[id]);
  $(id).showModal();
}

function bindSheet(id, closeId, onClose) {
  const sheet = $(id);
  $(closeId).addEventListener('click', () => sheet.close());
  sheet.addEventListener('click', (ev) => {
    if (ev.target === sheet) sheet.close();
  });
  sheet.addEventListener('close', () => {
    document.body.classList.remove(...SHEET_CLASSES[id]);
    if (onClose) onClose();
  });
}

const HEADINGS = { watching: 'headingWatching', done: 'headingDone', all: 'headingAll' };
const heading = (scope) => t(HEADINGS[scope]);
const FILE_NAMES = { watching: 'in-progress', done: 'watched', all: 'list' };
const OPENS_IN_TAB = new Set(['html', 'import']);

const share = { scope: 'watching' };

function scopeEntries(scope) {
  const sorted = [...state.entries].sort(byRecent);
  if (scope === 'all') return sorted;
  return sorted.filter((e) => (scope === 'done' ? e.status === 'done' : e.status !== 'done'));
}

function openShare(scope) {
  share.scope = HEADINGS[scope] ? scope : state.filter;
  renderShare();
  showSheet('shareSheet');
}

function renderShare() {
  for (const btn of document.querySelectorAll('.seg [data-scope]')) {
    btn.setAttribute('aria-checked', String(btn.dataset.scope === share.scope));
    btn.querySelector('.count').textContent = scopeEntries(btn.dataset.scope).length;
  }
  const empty = scopeEntries(share.scope).length === 0;
  for (const btn of document.querySelectorAll('.share-act')) {
    if (!('scopeFree' in btn.dataset)) btn.disabled = empty;
  }
}

const flashTimers = new WeakMap();

function flashAction(btn, label) {
  const labelEl = btn.querySelector('.share-label');
  const ico = btn.querySelector('.share-ico');
  const original = btn.dataset.label || (btn.dataset.label = labelEl.textContent);
  labelEl.textContent = label;
  ico.replaceChildren(icon('check'));
  btn.classList.add('is-done');
  clearTimeout(flashTimers.get(btn));
  const timer = setTimeout(() => {
    labelEl.textContent = original;
    ico.replaceChildren(icon(ico.dataset.icon));
    btn.classList.remove('is-done');
  }, FLASH_MS);
  flashTimers.set(btn, timer);
}

async function openPageView(params) {
  const query = new URLSearchParams({ view: 'page', ...params });
  await api.tabs.create({ url: api.runtime.getURL('popup/popup.html?' + query) });
  window.close();
}

const continueInPage = (action) => openPageView({ share: '1', scope: share.scope, do: action });

function downloadFile(name, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = h('a', { href: url, download: name, hidden: true });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

async function downloadHtml(scope) {
  const list = scopeEntries(scope);
  if (!list.length) return 0;
  const thumbs = Object.fromEntries(await readThumbs(list.filter((e) => e.hasThumb)));
  const html = TM_SHARE.toHtml(list, thumbs, heading(scope), VERSION);
  const day = new Date().toISOString().slice(0, 10);
  downloadFile(`timemark-${FILE_NAMES[scope]}-${day}.html`, html, 'text/html;charset=utf-8');
  return list.length;
}

const trackShare = () => send({ type: 'track', event: 'share' }).catch(() => {});

async function shareHtml(btn) {
  if (await downloadHtml(share.scope)) {
    flashAction(btn, t('downloaded'));
    trackShare();
  }
}

async function runShareAction(btn) {
  const act = btn.dataset.act;
  if (OPENS_IN_TAB.has(act) && !IS_PAGE) return continueInPage(act);
  if (act === 'import') return $('importFile').click();
  if (act === 'html') return shareHtml(btn);
  const format = act === 'md' ? TM_SHARE.toMarkdown : TM_SHARE.toText;
  if (await copyText(format(scopeEntries(share.scope), heading(share.scope)))) {
    flashAction(btn, t('copied'));
    trackShare();
  }
}

function importSummary(res) {
  if (!res || !res.ok) return t('importFailed');
  const { added, skipped } = res;
  if (!added && skipped) return t('importAllKnown');
  if (!added) return t('importNothing');
  const text = t('importAdded', TM_SHARE.countLabel(added));
  return skipped ? `${text} ${t('importSkipped', skipped)}` : text;
}

async function importFromFile(file) {
  if (!file) return;
  if (file.size > MAX_IMPORT_BYTES) return showSnack(t('fileTooBig'));
  let list;
  try {
    list = TM_SHARE.parseImport(await file.text());
  } catch {
    $('shareSheet').close();
    return showSnack(t('notTimemark'));
  }
  const res = await send({ type: 'import', entries: list }).catch(() => null);
  $('shareSheet').close();
  if (res && res.ok && res.added) setFilter('watching');
  showSnack(importSummary(res));
}

function bindShare() {
  $('shareBtn').addEventListener('click', () => openShare());
  bindSheet('shareSheet', 'shareClose');

  for (const btn of document.querySelectorAll('.seg [data-scope]')) {
    btn.addEventListener('click', () => {
      share.scope = btn.dataset.scope;
      renderShare();
    });
  }
  for (const btn of document.querySelectorAll('.share-act')) {
    if (!IS_PAGE && OPENS_IN_TAB.has(btn.dataset.act)) {
      btn.append(h('span', { class: 'share-trail', title: t('opensInTab') }, icon('expand')));
    }
    btn.addEventListener('click', () => runShareAction(btn));
  }
  $('importFile').addEventListener('change', (ev) => {
    const file = ev.target.files[0];
    ev.target.value = '';
    importFromFile(file);
  });
}

async function resumeShareFromParams() {
  if (!IS_PAGE || !PARAMS.get('share')) return;
  history.replaceState(null, '', '?view=page');
  openShare(PARAMS.get('scope'));
  const act = PARAMS.get('do');
  const btn = document.querySelector(`.share-act[data-act="${act}"]`);
  if (!btn) return;
  if (act === 'html') await shareHtml(btn);
  else if (act === 'import') btn.focus();
}

const ACH = TM.ACHIEVEMENTS;
const ach = { unlocked: {}, stats: null, seen: 0, highlightSince: 0, queue: [], popTimer: 0 };
const dateShort = (ts) => new Date(ts).toLocaleDateString(TM.LANG, { day: 'numeric', month: 'short' });

async function loadAchievements() {
  const got = await api.storage.local.get(['achievements', 'stats', 'achSeen']);
  ach.unlocked = got.achievements || {};
  ach.stats = got.stats || null;
  ach.seen = got.achSeen || 0;
  renderAchBadge();
}

function unlockedCount() {
  return ACH.filter((a) => ach.unlocked[a.id]).length;
}

function renderAchBadge() {
  const hasNew = ACH.some((a) => ach.unlocked[a.id] > ach.seen);
  const btn = $('achBtn');
  btn.classList.toggle('has-new', hasNew);
  const label = t(hasNew ? 'achBadgeNew' : 'achBadge', unlockedCount(), ACH.length);
  btn.title = label;
  btn.setAttribute('aria-label', label);
  $('achCount').textContent = `${unlockedCount()}/${ACH.length}`;
  if ($('achSheet').open) renderAchSheet();
}

function achItem(a) {
  const at = ach.unlocked[a.id];
  const progress = TM.achProgress(a, ach.stats);
  const status = at
    ? h('span', { class: 'ach-state', text: dateShort(at), title: t('unlockedAt', new Date(at).toLocaleString(TM.LANG)) })
    : a.goal > 1
      ? h(
          'span',
          { class: 'ach-state', title: t('progress', progress, a.goal) },
          `${progress}/${a.goal}`,
          h('span', { class: 'ach-meter', style: { '--p': (progress / a.goal).toFixed(3) } })
        )
      : null;
  return h(
    'li',
    { class: 'ach ' + (at ? 'is-unlocked' : 'is-locked') + (at && at > ach.highlightSince ? ' is-new' : '') },
    h('span', { class: 'ach-ico' }, icon(a.icon)),
    h('span', { class: 'ach-text' }, h('span', { class: 'ach-title', text: a.title }), h('span', { class: 'ach-desc', text: a.desc })),
    status
  );
}

function renderAchSheet() {
  const done = unlockedCount();
  $('achDone').textContent = done;
  $('achTotal').textContent = t('ofTotal', ACH.length);
  $('achTrack').style.setProperty('--p', (done / ACH.length).toFixed(4));
  $('achList').replaceChildren(...ACH.map(achItem));
}

function openAchievements() {
  hideAchPop(true);
  ach.highlightSince = ach.seen;
  ach.seen = Date.now();
  api.storage.local.set({ achSeen: ach.seen }).catch(() => {});
  renderAchSheet();
  renderAchBadge();
  showSheet('achSheet');
  $('achList').scrollTop = 0;
}

function onAchievementsChanged(key, change) {
  if (key === 'stats') {
    ach.stats = change.newValue || null;
  } else if (key === 'achSeen') {
    ach.seen = Math.max(ach.seen, change.newValue || 0);
  } else {
    const before = change.oldValue || {};
    ach.unlocked = change.newValue || {};
    if (state.settings.achievements) for (const a of ACH) if (ach.unlocked[a.id] && !before[a.id]) ach.queue.push(a);
    if (!$('achSheet').open) nextAchPop();
  }
  renderAchBadge();
}

function nextAchPop() {
  const pop = $('achPop');
  if (!pop.hidden || !ach.queue.length) return;
  const a = ach.queue.shift();
  const host = document.querySelector('dialog[open]') || document.body;
  if (pop.parentElement !== host) host.append(pop);
  $('achPopIco').replaceChildren(icon(a.icon));
  $('achPopTitle').textContent = a.title;
  pop.title = a.desc;
  pop.hidden = false;
  restartAnimation(pop, 'is-in');
  clearTimeout(ach.popTimer);
  ach.popTimer = setTimeout(() => hideAchPop(), POP_MS);
}

function hideAchPop(clearQueue) {
  clearTimeout(ach.popTimer);
  $('achPop').hidden = true;
  if (clearQueue) ach.queue = [];
  else setTimeout(nextAchPop, POP_GAP_MS);
}

function bindAchievements() {
  $('achBtn').addEventListener('click', openAchievements);
  bindSheet('achSheet', 'achClose', () => {
    ach.highlightSince = ach.seen;
  });
  $('achPop').addEventListener('click', openAchievements);
}

const ERRORS = { 'no-media': 'errNoMedia', ad: 'errAd', restricted: 'errRestricted' };

const EMPTY_COPY = {
  loading: ['checkingTab', ''],
  none: ['nothingPlaying', 'nothingPlayingText'],
  restricted: ['restrictedTitle', 'restrictedText'],
  permission: ['noAccessTitle', 'noAccessText'],
};

async function hasHostAccess() {
  try {
    return await api.permissions.contains({ origins: ['<all_urls>'] });
  } catch {
    return true;
  }
}

async function poll() {
  const tab = state.tab;
  if (!tab || !tab.url || !/^(https?|file):/i.test(tab.url)) {
    state.now = { status: tab && !tab.url && !(await hasHostAccess()) ? 'permission' : 'restricted' };
    return renderMonitor();
  }
  try {
    const { best, top } = pickBest(await runInTab(tab.id, 'probe'));
    state.now = best ? { status: best.adShowing ? 'ad' : 'media', best, top } : { status: 'none' };
  } catch {
    state.now = { status: (await hasHostAccess()) ? 'restricted' : 'permission' };
  }
  renderMonitor();
}

const PLAY_LABELS = { live: 'live', pause: 'paused', play: 'playing' };

function playGlyph(playState) {
  if (playState !== 'play') return icon(playState);
  return h('span', { class: 'eq', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'));
}

function patch(el, sig, build) {
  if (el.dataset.sig === sig) return;
  el.dataset.sig = sig;
  build();
}

function renderMonitor() {
  if (IS_PAGE) return;
  const mon = $('monitor');
  const { status, best, top } = state.now;
  mon.dataset.state = status;

  if (status !== 'media' && status !== 'ad') {
    const [title, text] = EMPTY_COPY[status] || EMPTY_COPY.none;
    $('monEmptyTitle').textContent = t(title);
    $('monEmptyText').textContent = text ? t(text) : '';
    $('grantBtn').hidden = status !== 'permission';
    return;
  }

  const m = best.media;
  const meta = (top && top.meta) || {};
  const url = (top && top.url) || state.tab.url;

  $('monSite').textContent = siteOf(url);
  setFavicon($('monFav'), state.tab.favIconUrl || meta.favicon);
  $('monTitle').textContent = meta.title || state.tab.title || '';
  $('monTime').textContent = m.live ? t('live') : formatTime(m.time);
  $('monDur').textContent = !m.live && m.duration ? '/ ' + formatTime(m.duration) : '';

  const track = $('monTrack');
  track.hidden = !m.duration || m.live;
  track.style.setProperty('--p', progressOf(m).toFixed(4));
  if (!mon.classList.contains('is-ticking')) {
    requestAnimationFrame(() => requestAnimationFrame(() => mon.classList.add('is-ticking')));
  }

  const playState = m.live ? 'live' : m.paused ? 'pause' : 'play';
  const playEl = $('monPlay');
  patch(playEl, playState, () => playEl.replaceChildren(playGlyph(playState), t(PLAY_LABELS[playState])));

  const info = parseVideoUrl(url);
  const saved = info ? state.entries.find((e) => e.key === info.key) : null;
  const justSaved = Date.now() < state.savedUntil;

  const btn = $('saveBtn');
  const [btnIcon, btnLabel] = justSaved ? ['check', t('saved')] : ['bookmark', t(saved ? 'updateMoment' : 'saveMoment')];
  patch(btn, btnLabel, () => btn.replaceChildren(icon(btnIcon), btnLabel));
  btn.classList.toggle('is-done', justSaved);
  btn.disabled = status === 'ad' || state.saving || justSaved;

  const note = $('monNote');
  let text = '';
  if (status === 'ad') text = t(ERRORS.ad);
  else if (state.error) text = state.error;
  else if (saved && !justSaved) {
    text = t('savedBefore', saved.live ? t('liveStream') : formatTime(saved.time), timeAgo(saved.updatedAt));
  }
  note.textContent = text;
  note.classList.toggle('is-error', !!state.error && status !== 'ad');
}

let errorTimer = 0;

async function save() {
  if (!state.tab || state.saving) return;
  state.saving = true;
  state.error = '';
  renderMonitor();

  let res;
  try {
    res = await send({ type: 'save', tabId: state.tab.id, silent: true });
  } catch {
    res = { ok: false };
  }
  state.saving = false;

  if (res && res.ok) {
    state.savedUntil = Date.now() + SAVED_MS;
    restartAnimation($('monitor'), 'is-saved');
    setTimeout(renderMonitor, SAVED_MS + 50);
  } else {
    state.error = t(ERRORS[res && res.reason] || 'saveFailed');
    clearTimeout(errorTimer);
    errorTimer = setTimeout(() => {
      state.error = '';
      renderMonitor();
    }, ERROR_MS);
  }
  renderMonitor();
}

async function grantAccess() {
  try {
    if (await api.permissions.request({ origins: ['<all_urls>'] })) await poll();
  } catch {}
}

async function initMonitor() {
  const [tab] = await api.tabs.query({ active: true, currentWindow: true });
  state.tab = tab || null;
  $('saveBtn').addEventListener('click', save);
  $('grantBtn').addEventListener('click', grantAccess);
  await poll();
  setInterval(poll, POLL_MS);
}

function applySettings() {
  document.body.classList.toggle('no-ach', !state.settings.achievements);
  if (!state.settings.achievements) hideAchPop(true);
}

function renderSettings() {
  const { settings } = state;
  for (const btn of document.querySelectorAll('#setLang [data-lang]')) {
    btn.setAttribute('aria-checked', String(btn.dataset.lang === settings.lang));
  }
  $('setLang').querySelector('[data-lang="auto"]').title = t('langAutoHint');
  for (const input of document.querySelectorAll('[data-set]')) input.checked = !!settings[input.dataset.set];

  const keyRow = (label, shortcut) => [
    h('dt', { text: label }),
    h('dd', null, ...(shortcut ? keyChips(shortcut) : [h('span', { class: 'set-none', text: t('shortcutNone') })])),
  ];
  $('setKeys').replaceChildren(...keyRow(t('saveMoment'), state.shortcut), ...keyRow(t('shortcutOpen'), state.openShortcut));
  $('setVersion').textContent = t('version', VERSION);
}

async function saveSetting(key, value) {
  state.settings = Object.assign({}, state.settings, { [key]: value });
  await api.storage.local.set({ settings: state.settings });
}

async function switchLanguage(lang) {
  await TM.useLanguage(lang);
  localize();
  document.title = IS_PAGE ? t('pageTitle') : 'Timemark';
  for (const el of document.querySelectorAll('[data-sig]')) delete el.dataset.sig;
  for (const btn of document.querySelectorAll('.share-act')) delete btn.dataset.label;
  for (const el of document.querySelectorAll('.share-trail')) el.title = t('opensInTab');
  renderList();
  renderAchBadge();
  renderMonitor();
  renderSettings();
}

async function onSettingsChanged(next) {
  const before = state.settings;
  state.settings = Object.assign({}, before, next);
  if (state.settings.lang !== before.lang) await switchLanguage(state.settings.lang);
  applySettings();
  if ($('setSheet').open) renderSettings();
}

let clearTimer = 0;

async function clearAll(btn) {
  if (!btn.classList.contains('is-armed')) {
    btn.classList.add('is-armed');
    btn.textContent = t('clearConfirm');
    clearTimeout(clearTimer);
    clearTimer = setTimeout(() => disarm(btn), ARM_MS);
    return;
  }
  disarm(btn);
  const res = await send({ type: 'clear' }).catch(() => null);
  $('setSheet').close();
  showSnack(res && res.ok ? t('cleared') : t('saveFailed'));
}

function disarm(btn) {
  clearTimeout(clearTimer);
  btn.classList.remove('is-armed');
  btn.textContent = t(btn.dataset.i18n);
}

async function openShortcutSettings() {
  if (api.commands.openShortcutSettings) await api.commands.openShortcutSettings();
  else await api.tabs.create({ url: 'chrome://extensions/shortcuts' });
  if (!IS_PAGE) window.close();
}

function openSettings() {
  renderSettings();
  showSheet('setSheet');
  $('setSheet').querySelector('.set-body').scrollTop = 0;
}

function bindSettings() {
  $('setBtn').addEventListener('click', openSettings);
  bindSheet('setSheet', 'setClose', () => disarm($('clearBtn')));

  for (const btn of document.querySelectorAll('#setLang [data-lang]')) {
    btn.addEventListener('click', async () => {
      if (btn.dataset.lang === state.settings.lang) return;
      await saveSetting('lang', btn.dataset.lang);
      await switchLanguage(btn.dataset.lang);
    });
  }
  for (const input of document.querySelectorAll('[data-set]')) {
    input.addEventListener('change', async () => {
      await saveSetting(input.dataset.set, input.checked);
      applySettings();
    });
  }
  $('setShortcutsBtn').addEventListener('click', openShortcutSettings);
  $('clearBtn').addEventListener('click', (ev) => clearAll(ev.currentTarget));
}

async function loadShortcut() {
  let commands = [];
  try {
    commands = await api.commands.getAll();
  } catch {}
  const keys = (name) => (commands.find((c) => c.name === name) || {}).shortcut || '';
  state.shortcut = keys('save-timestamp');
  state.openShortcut = keys('_execute_action');
  $('saveKeys').replaceChildren(...keyChips(state.shortcut));
}

function bindKeyboard() {
  const search = $('search');
  search.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && search.value) {
      ev.preventDefault();
      search.value = '';
      state.query = '';
      renderList();
    } else if (ev.key === 'ArrowDown') {
      const first = document.querySelector('.row-open');
      if (first) {
        ev.preventDefault();
        first.focus();
      }
    }
  });

  $('list').addEventListener('keydown', (ev) => {
    const rows = [...document.querySelectorAll('.row-open')];
    const i = rows.indexOf(document.activeElement);
    if (i < 0) return;
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      ev.preventDefault();
      const next = rows[i + (ev.key === 'ArrowDown' ? 1 : -1)];
      if (next) next.focus();
      else if (ev.key === 'ArrowUp') search.focus();
    } else if (ev.key === 'Delete') {
      ev.preventDefault();
      const row = rows[i].closest('.row');
      const entry = state.entries.find((e) => e.id === row.dataset.id);
      if (!entry) return;
      state.focusIndex = i;
      removeEntry(entry, row);
    }
  });

  document.addEventListener('keydown', (ev) => {
    if (ev.key === '/' && document.activeElement !== search && !document.querySelector('dialog[open]')) {
      ev.preventDefault();
      search.focus();
    }
  });
}

const FX = '.btn-save, .btn-ghost, .snack-undo, .foot-link, .btn-sponsor, .seg button, .ach-pop, .page .pill, .row-open, .share-act, .set-row';

function bindHoverFx() {
  let el = null;
  let x = -1;
  let y = -1;
  let raf = 0;
  const place = () => {
    raf = 0;
    if (!el) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty('--gx', `${Math.round(x - r.left)}px`);
    el.style.setProperty('--gy', `${Math.round(y - r.top)}px`);
  };
  const track = (target) => {
    const next = target instanceof Element ? target.closest(FX) : null;
    if (next === el) {
      if (el && !raf) raf = requestAnimationFrame(place);
      return;
    }
    el = next;
    cancelAnimationFrame(raf);
    place();
  };
  document.addEventListener(
    'pointermove',
    (e) => {
      x = e.clientX;
      y = e.clientY;
      track(e.target);
    },
    { passive: true }
  );
  document.addEventListener('scroll', () => x >= 0 && track(document.elementFromPoint(x, y)), { passive: true, capture: true });
}

function bindIconFx() {
  document.addEventListener('pointerover', (e) => {
    const btn = e.target instanceof Element ? e.target.closest('.icon-btn, .foot-link, .btn-sponsor') : null;
    if (!btn || btn.disabled || btn.contains(e.relatedTarget)) return;
    const svg = btn.querySelector('svg');
    if (!svg || svg.classList.contains('ico-go')) return;
    svg.classList.add('ico-go');
    setTimeout(() => svg.classList.remove('ico-go'), ICON_FX_MS);
  });
}

function setFilter(filter) {
  state.filter = filter;
  for (const tab of document.querySelectorAll('.tab')) tab.setAttribute('aria-selected', String(tab.dataset.filter === filter));
}

function onStorageChanged(changes, area) {
  if (area !== 'local') return;
  let dirty = false;
  for (const [key, change] of Object.entries(changes)) {
    if (key === 'entries') {
      state.entries = Object.values(change.newValue || {});
      dirty = true;
    } else if (key === 'achievements' || key === 'stats' || key === 'achSeen') {
      onAchievementsChanged(key, change);
    } else if (key === 'settings') {
      void onSettingsChanged(change.newValue);
    } else if (TM.isThumbKey(key)) {
      const id = TM.thumbIdOf(key);
      if (change.newValue) state.thumbs.set(id, change.newValue);
      else state.thumbs.delete(id);
      dirty = true;
    }
  }
  if (dirty) {
    renderList();
    renderMonitor();
  }
}

function bindControls() {
  placeIcons();
  bindHoverFx();
  bindIconFx();
  $('openPage').addEventListener('click', () => openPageView());

  const search = $('search');
  search.addEventListener('input', () => {
    state.query = search.value;
    renderList();
  });

  for (const tab of document.querySelectorAll('.tab')) {
    tab.addEventListener('click', () => {
      setFilter(tab.dataset.filter);
      $('listWrap').scrollTop = 0;
      renderList();
    });
  }

  api.storage.onChanged.addListener(onStorageChanged);
}

async function init() {
  state.settings = await TM.currentSettings();
  localize();
  applySettings();
  if (IS_PAGE) document.title = t('pageTitle');
  bindControls();
  bindShare();
  bindAchievements();
  bindSettings();
  bindKeyboard();
  await loadShortcut();
  await loadAchievements();
  await loadEntries();
  if (IS_PAGE) {
    setInterval(renderList, LIST_REFRESH_MS);
    await resumeShareFromParams();
  } else {
    await initMonitor();
  }
}

init();
