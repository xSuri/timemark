/*
 * Timemark: skrypt wstrzykiwany na żądanie (świat izolowany rozszerzenia).
 * Nie działa w tle: uruchamia się tylko po kliknięciu, skrócie albo przy wznawianiu nagrania.
 * Style ustawiane są przez CSSOM (element.style), więc CSP strony ich nie blokuje.
 */
(() => {
  const VERSION = 5; // podbij razem z PAGE_VERSION w lib/shared.js, gdy zmienia się ten plik
  if (globalThis.__timemark && globalThis.__timemark.v === VERSION) return;

  const FONT_UI = '"Segoe UI Variable Text","Segoe UI",system-ui,-apple-system,BlinkMacSystemFont,"Helvetica Neue",sans-serif';
  const FONT_TC = 'Bahnschrift,"DIN Alternate","DIN Condensed","Roboto Condensed","Arial Narrow",sans-serif';
  const C = {
    bg: 'radial-gradient(120% 100% at 100% 0%, rgba(255,178,60,.14), rgba(255,178,60,0) 60%), linear-gradient(180deg, #10282E, #081619)',
    ink: '#EAF3F2',
    warm: '#FFF3DC',
    mute: '#8DA7AA',
    track: 'rgba(170,225,225,.14)',
    marker: '#FFB627',
    fill: 'linear-gradient(90deg, #FF9416, #FFC54A)',
    alert: '#FF8D72',
  };
  const LIVE_DURATION = 1e7; // strumienie na żywo raportują ogromny czas trwania
  const i18n = (globalThis.browser || globalThis.chrome).i18n;
  // Teksty w języku z ustawień przysyła tło (labels); bez nich zostaje język przeglądarki.
  let labels = {};
  const t = (key) => labels[key] || i18n.getMessage(key) || key;

  const isYouTube = () => /(^|\.)youtube(-nocookie)?\.com$/.test(location.hostname);
  const adShowing = () => isYouTube() && !!document.querySelector('.html5-video-player.ad-showing');

  function shadowOf(el) {
    if (el.shadowRoot) return el.shadowRoot;
    if (!el.localName.includes('-')) return null; // zamknięte shadow rooty mają zwykle tylko własne komponenty
    try {
      if (typeof chrome !== 'undefined' && chrome.dom && chrome.dom.openOrClosedShadowRoot) {
        return chrome.dom.openOrClosedShadowRoot(el);
      }
      if (typeof el.openOrClosedShadowRoot === 'function') return el.openOrClosedShadowRoot();
    } catch {
      /* brak dostępu */
    }
    return null;
  }

  function collectMedia() {
    const found = [];
    const seen = new Set();
    const visit = (root, depth) => {
      if (depth > 8) return;
      for (const el of root.querySelectorAll('video, audio')) {
        if (!seen.has(el)) {
          seen.add(el);
          found.push(el);
        }
      }
      for (const el of root.querySelectorAll('*')) {
        const sr = shadowOf(el);
        if (sr) visit(sr, depth + 1);
      }
    };
    visit(document, 0);
    return found;
  }

  function describe(el) {
    const vw = window.innerWidth || document.documentElement.clientWidth;
    const vh = window.innerHeight || document.documentElement.clientHeight;
    const r = el.getBoundingClientRect();
    const visW = Math.max(0, Math.min(r.right, vw) - Math.max(r.left, 0));
    const visH = Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0));
    const d = el.duration;
    const live = d === Infinity || (Number.isFinite(d) && d > LIVE_DURATION);
    const duration = !live && Number.isFinite(d) && d > 0 ? d : null;
    const kind = el.localName;
    const time = el.currentTime || 0;

    let score = 0;
    if (!el.paused && !el.ended && el.readyState > 2) score += 1000;
    else if (!el.paused) score += 600;
    if (time > 0.5) score += 300;
    if (kind === 'video') score += 100;
    score += Math.min((visW * visH) / 2000, 400);
    if (duration !== null && duration < 4) score -= 2000; // wypełniacze, animacje, dźwięki interfejsu
    if (el.readyState === 0 && !time && !duration) score -= 500;

    return {
      kind,
      time,
      duration,
      live,
      paused: el.paused,
      area: Math.round(visW * visH),
      rect: { x: r.left, y: r.top, w: r.width, h: r.height },
      score: Math.round(score),
    };
  }

  function fmt(sec) {
    const s = Math.max(0, Math.floor(sec || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = String(s % 60).padStart(2, '0');
    return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
  }

  function readMeta() {
    const q = (sel, attr = 'content') => {
      const n = document.querySelector(sel);
      return n ? (n.getAttribute(attr) || '').trim() : '';
    };
    const abs = (u) => {
      if (!u) return '';
      try {
        return new URL(u, location.href).href;
      } catch {
        return '';
      }
    };

    let title = (document.title || '').trim();
    if (isYouTube() && location.pathname === '/watch') {
      const h = document.querySelector('ytd-watch-metadata h1');
      if (h && h.textContent.trim()) title = h.textContent.trim();
    }
    if (!title) title = q('meta[property="og:title"]') || q('meta[name="twitter:title"]');
    title = title.replace(/^\(\d+\+?\)\s*/, '').replace(/\s+[-\u2013\u2014|]\s+YouTube$/i, '').trim();

    const icon = document.querySelector('link[rel~="icon"][href]') || document.querySelector('link[rel="apple-touch-icon"][href]');
    const frames = [];
    for (const f of document.querySelectorAll('iframe')) {
      const r = f.getBoundingClientRect();
      if (r.width * r.height < 4000 || !f.src) continue;
      frames.push({ src: f.src, x: r.left + f.clientLeft, y: r.top + f.clientTop, w: r.width, h: r.height });
      if (frames.length >= 40) break;
    }

    return {
      title: title.slice(0, 300),
      image: abs(q('meta[property="og:image"]') || q('meta[property="og:image:url"]') || q('meta[name="twitter:image"]')),
      favicon: abs(icon ? icon.getAttribute('href') : '/favicon.ico'),
      dpr: window.devicePixelRatio || 1,
      frames,
    };
  }

  /** Odczyt stanu: najlepszy odtwarzacz w tej ramce + metadane (w ramce głównej). */
  function probe() {
    const isTop = window === window.top;
    let best = null;
    let count = 0;
    for (const el of collectMedia()) {
      count++;
      const info = describe(el);
      if (!best || info.score > best.score) best = info;
    }
    const res = { isTop, url: location.href, media: best, count, adShowing: adShowing() };
    if (isTop) res.meta = readMeta();
    return res;
  }

  /** Przewija nagranie do podanej sekundy, czekając, aż odtwarzacz się załaduje (i skończy reklama). */
  function seek(target, opts = {}) {
    const maxWait = opts.maxWait || 45000;
    if (opts.labels) labels = opts.labels;
    const started = Date.now();
    const achievements = Array.isArray(opts.achievements) && opts.achievements.length ? opts.achievements : null;
    const announce = () => achievements && toast({ tone: 'ok', achievements });
    return new Promise((resolve) => {
      if (!(target >= 2)) {
        announce();
        return resolve({ ok: true, skipped: true });
      }
      const tick = () => {
        const ad = adShowing();
        if (!ad) {
          let pick = null;
          for (const el of collectMedia()) {
            const d = el.duration;
            if (el.readyState < 1 || !Number.isFinite(d) || d < target + 1) continue;
            const s = describe(el).score;
            if (!pick || s > pick.s) pick = { el, s };
          }
          if (pick) {
            try {
              pick.el.currentTime = target;
            } catch {
              announce();
              return resolve({ ok: false });
            }
            if (opts.toast !== false) {
              toast({ tone: 'ok', label: t('toastResumed'), time: target, duration: pick.el.duration, achievements });
            } else announce();
            return resolve({ ok: true });
          }
        }
        const limit = ad ? Math.max(maxWait, 150000) : maxWait;
        if (Date.now() - started > limit) {
          announce();
          return resolve({ ok: false });
        }
        setTimeout(tick, 400);
      };
      tick();
    });
  }

  /* ---------- Powiadomienie na stronie ---------- */

  let current = null;
  const SVG = 'http://www.w3.org/2000/svg';

  function styled(tag, styles, text) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(styles)) el.style.setProperty(k, v);
    if (text != null) el.textContent = text;
    return el;
  }

  function svgEl(tag, attrs) {
    const el = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    return el;
  }

  function glyph(tone) {
    const svg = svgEl('svg', { viewBox: '0 0 24 24', width: '22', height: '22', 'aria-hidden': 'true' });
    svg.style.setProperty('flex', 'none');
    svg.style.setProperty('margin-top', '1px');
    if (tone === 'medal') {
      svg.append(
        svgEl('path', { d: 'M7 1.5h3.6l2.2 6.4H9.2z', fill: '#3FBFB3' }),
        svgEl('path', { d: 'M17 1.5h-3.6l-2.2 6.4h3.6z', fill: '#2B8E86' }),
        svgEl('circle', { cx: '12', cy: '15', r: '7', fill: C.marker }),
        svgEl('circle', { cx: '12', cy: '15', r: '4.3', fill: 'none', stroke: '#B86A00', 'stroke-width': '1.4' })
      );
    } else if (tone === 'error') {
      svg.append(
        svgEl('circle', { cx: '12', cy: '12', r: '9', fill: 'none', stroke: C.alert, 'stroke-width': '2' }),
        svgEl('rect', { x: '11', y: '7', width: '2', height: '7', rx: '1', fill: C.alert }),
        svgEl('circle', { cx: '12', cy: '16.6', r: '1.25', fill: C.alert })
      );
    } else {
      svg.append(
        svgEl('rect', { x: '2', y: '15', width: '20', height: '3.5', rx: '1.75', fill: C.track }),
        svgEl('rect', { x: '2', y: '15', width: '12.5', height: '3.5', rx: '1.75', fill: C.marker }),
        svgEl('path', { d: 'M10 2.5h8V7l-4 3.8L10 7z', fill: C.marker }),
        svgEl('rect', { x: '13', y: '8', width: '2', height: '14', rx: '1', fill: C.marker })
      );
    }
    return svg;
  }

  function toast(p) {
    if (p.labels) labels = p.labels;
    try {
      if (current) {
        current.remove();
        current = null;
      }
      const host = document.createElement('timemark-toast');
      const hostStyles = {
        all: 'initial',
        position: 'fixed',
        top: '16px',
        right: '16px',
        'z-index': '2147483647',
        display: 'block',
        'pointer-events': 'none',
      };
      for (const [k, v] of Object.entries(hostStyles)) host.style.setProperty(k, v, 'important');

      const root = host.attachShadow({ mode: 'closed' });
      const isError = p.tone === 'error';
      const achievements = Array.isArray(p.achievements) ? p.achievements.filter((x) => x && x.title).slice(0, 3) : [];
      // Samo osiągnięcie (np. po wznowieniu bez przewijania): medal zamiast głowicy.
      const onlyAchievement = !p.label && achievements.length > 0;
      const newLabel = t(achievements.length > 1 ? 'newAchievements' : 'newAchievement');
      if (onlyAchievement) p = Object.assign({}, p, { label: newLabel });
      const card = styled('div', {
        display: 'flex',
        gap: '12px',
        'align-items': 'flex-start',
        width: '276px',
        'box-sizing': 'border-box',
        padding: '12px 14px 13px 12px',
        background: C.bg,
        color: C.ink,
        'border-radius': '14px',
        border: '1px solid rgba(255,214,150,.2)',
        'font-family': FONT_UI,
        'font-size': '12px',
        'line-height': '1.35',
        'text-align': 'left',
        '-webkit-font-smoothing': 'antialiased',
      });
      card.setAttribute('role', 'status');

      const body = styled('div', { flex: '1', 'min-width': '0' });
      body.append(
        styled(
          'div',
          isError
            ? { color: C.ink, 'font-size': '13px', 'font-weight': '600' }
            : { color: C.mute, 'font-size': '12px', 'font-weight': '500' },
          p.label
        )
      );

      if (p.time != null || p.live) {
        const row = styled('div', { display: 'flex', 'align-items': 'baseline', gap: '6px', 'margin-top': '1px' });
        row.append(
          styled(
            'span',
            {
              'font-family': FONT_TC,
              'font-size': '27px',
              'font-weight': '600',
              'font-stretch': 'condensed',
              'line-height': '1.05',
              'font-variant-numeric': 'tabular-nums',
              color: p.live ? C.marker : C.warm,
            },
            p.live ? t('live') : fmt(p.time)
          )
        );
        if (p.duration && !p.live) {
          row.append(styled('span', { 'font-family': FONT_TC, 'font-size': '13px', color: C.mute }, '/ ' + fmt(p.duration)));
        }
        body.append(row);
      }
      if (p.detail) body.append(styled('div', { color: C.mute, 'margin-top': '2px' }, p.detail));

      if (p.duration && !p.live && p.time != null) {
        const pct = Math.max(0, Math.min(1, p.time / p.duration)) * 100;
        const track = styled('div', {
          position: 'relative',
          height: '4px',
          'margin-top': '10px',
          'border-radius': '2px',
          background: C.track,
        });
        track.append(
          styled('div', {
            position: 'absolute',
            left: '0',
            top: '0',
            bottom: '0',
            width: pct + '%',
            background: C.fill,
            'border-radius': '2px',
          }),
          styled('div', {
            position: 'absolute',
            left: pct + '%',
            top: '-4px',
            width: '2px',
            height: '12px',
            background: '#FFC23D',
            'border-radius': '1px',
            transform: 'translateX(-50%)',
          })
        );
        body.append(track);
      }
      if (p.title) {
        body.append(
          styled(
            'div',
            {
              color: '#B9CDCF',
              'margin-top': '8px',
              overflow: 'hidden',
              'white-space': 'nowrap',
              'text-overflow': 'ellipsis',
            },
            p.title
          )
        );
      }

      if (onlyAchievement) {
        for (const x of achievements) {
          body.append(
            styled('div', { color: C.warm, 'font-size': '15px', 'font-weight': '600', 'margin-top': '3px' }, x.title),
            styled('div', { color: C.mute, 'margin-top': '1px' }, x.desc || '')
          );
        }
      } else if (achievements.length) {
        const row = styled('div', {
          display: 'flex',
          'align-items': 'center',
          gap: '8px',
          'margin-top': '10px',
          'padding-top': '9px',
          'border-top': '1px solid rgba(170,225,225,.12)',
        });
        const medal = glyph('medal');
        medal.setAttribute('width', '18');
        medal.setAttribute('height', '18');
        medal.style.setProperty('margin-top', '0');
        const text = styled('div', { 'min-width': '0', color: C.mute });
        text.append(
          document.createTextNode(newLabel + ': '),
          styled('span', { color: C.warm, 'font-weight': '600' }, achievements.map((x) => x.title).join(', '))
        );
        row.append(medal, text);
        body.append(row);
      }

      card.append(glyph(onlyAchievement ? 'medal' : p.tone), body);
      root.append(card);

      const fs = document.fullscreenElement;
      const parent = fs && !['video', 'iframe', 'audio'].includes(fs.localName) ? fs : document.documentElement;
      parent.appendChild(host);
      current = host;

      const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      card.animate(
        reduce
          ? [{ opacity: 0 }, { opacity: 1 }]
          : [
              { opacity: 0, transform: 'translateY(-8px) scale(.98)' },
              { opacity: 1, transform: 'none' },
            ],
        { duration: 220, easing: 'cubic-bezier(.2,.9,.25,1)' }
      );
      setTimeout(
        () => {
          if (current !== host) return;
          const out = card.animate(
            [{ opacity: 1 }, { opacity: 0, transform: reduce ? 'none' : 'translateY(-4px)' }],
            { duration: 180, easing: 'ease-in', fill: 'forwards' }
          );
          out.onfinish = () => {
            host.remove();
            if (current === host) current = null;
          };
        },
        (isError ? 4200 : 3000) + (achievements.length ? 2200 : 0)
      );
    } catch {
      /* strona nie pozwala wstawić elementu, zostaje plakietka na ikonie */
    }
  }

  /** Chowa powiadomienie przed zrzutem kadru i czeka, aż strona się przerysuje. */
  function hideToast() {
    if (!current) return true;
    current.remove();
    current = null;
    return Promise.race([
      new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true)))),
      new Promise((r) => setTimeout(() => r(true), 120)),
    ]);
  }

  globalThis.__timemark = { v: VERSION, probe, seek, toast, hideToast };
})();
