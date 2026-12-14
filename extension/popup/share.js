/*
 * Timemark: udostępnianie jako tekst, Markdown, samodzielna strona HTML oraz odczyt plików do importu.
 * Wszystko lokalnie, bez serwera.
 */
(function (g) {
  'use strict';

  const { formatTime, buildResumeUrl } = g.TM;

  // Serwisy, które przyjmują czas w adresie (?t=), więc link sam otwiera właściwą chwilę.
  const URL_TIME = new Set(['youtube', 'vimeo', 'twitch', 'dailymotion', 'netflix']);

  function plural(n, one, few, many) {
    const n10 = n % 10;
    const n100 = n % 100;
    if (n === 1) return one;
    if (n10 >= 2 && n10 <= 4 && (n100 < 12 || n100 > 14)) return few;
    return many;
  }

  const countLabel = (n) => `${n} ${plural(n, 'nagranie', 'nagrania', 'nagrań')}`;
  const linkFor = (e) => buildResumeUrl(e.url, e.live ? 0 : e.time);
  const hasUrlTime = (e) => URL_TIME.has(e.platform) && !e.live && e.time >= 1;
  const needsHint = (e) => !e.live && e.time >= 1 && !hasUrlTime(e);

  function position(e) {
    if (e.live) return 'transmisja na żywo';
    return e.duration ? `od ${formatTime(e.time)} z ${formatTime(e.duration)}` : `od ${formatTime(e.time)}`;
  }

  /* ---------- Wiadomość ---------- */

  function toText(entries, heading) {
    const lines = [heading, ''];
    entries.forEach((e, i) => {
      lines.push(`${i + 1}. ${e.title}`);
      lines.push(`   ${position(e)}, ${e.site}${needsHint(e) ? ' (przewiń ręcznie)' : ''}`);
      lines.push(`   ${linkFor(e)}`);
      lines.push('');
    });
    return lines.join('\n').trim() + '\n';
  }

  const mdText = (s) => String(s).replace(/([\\`*_[\]<>|])/g, '\\$1');
  const mdUrl = (u) => u.replace(/\(/g, '%28').replace(/\)/g, '%29').replace(/ /g, '%20');

  function toMarkdown(entries, heading) {
    return (
      [`**${mdText(heading)}**`, '', ...entries.map((e) => `- [${mdText(e.title)}](${mdUrl(linkFor(e))}), ${position(e)}`)].join('\n') +
      '\n'
    );
  }

  /* ---------- Strona HTML ---------- */

  const esc = (s) =>
    String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  function safeHref(u) {
    try {
      const x = new URL(u);
      return x.protocol === 'http:' || x.protocol === 'https:' ? x.href : '';
    } catch {
      return '';
    }
  }

  const IMG_URL = /^(https:\/\/|data:image\/(png|jpe?g|webp|gif|svg\+xml|x-icon|vnd\.microsoft\.icon)[;,])/i;
  const safeImg = (u) => (typeof u === 'string' && IMG_URL.test(u) ? u : '');

  const LOGO =
    '<svg viewBox="0 0 32 32" aria-hidden="true"><defs><linearGradient id="tmT" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#143A40"/><stop offset="1" stop-color="#061114"/></linearGradient><linearGradient id="tmA" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFD36B"/><stop offset="1" stop-color="#FF9F1C"/></linearGradient></defs><rect x=".5" y=".5" width="31" height="31" rx="7.5" fill="url(#tmT)" stroke="#3FBFB3" stroke-opacity=".55"/><rect x="4" y="20" width="24" height="4" rx="2" fill="#2E6266"/><rect x="4" y="20" width="16" height="4" rx="2" fill="url(#tmA)"/><rect x="17.5" y="12" width="3" height="12" fill="url(#tmA)"/><path d="M14 5.5h10v5l-5 4.5-5-4.5z" fill="url(#tmA)"/></svg>';

  // Ten sam styl co rozszerzenie: ciemna sala i światło projektora (sam CSS, bez obrazków).
  const PAGE_CSS = `
:root{color-scheme:dark;--night:#061114;--ink:#eaf3f2;--warm:#fff3dc;--mute:#8da7aa;--faint:#5f7a7e;--line:rgba(170,225,225,.09);--glass:rgba(170,225,225,.05);--amber:#ffb627;
--ui:"Segoe UI Variable Text","Segoe UI",system-ui,-apple-system,BlinkMacSystemFont,"Helvetica Neue",Roboto,sans-serif;
--tc:Bahnschrift,"DIN Alternate","DIN Condensed","Barlow Semi Condensed","Roboto Condensed","Arial Narrow",sans-serif}
*{box-sizing:border-box}
html{background:var(--night)}
body{margin:0;min-height:100vh;color:var(--ink);font:15px/1.45 var(--ui);-webkit-font-smoothing:antialiased;background:radial-gradient(30% 34% at 100% 0%,rgba(255,180,70,.34),transparent 72%),conic-gradient(from 196deg at 100% 0%,transparent 0deg,rgba(255,176,60,.2) 14deg,rgba(255,176,60,.12) 26deg,rgba(255,176,60,.05) 38deg,transparent 54deg),radial-gradient(50% 45% at 0% 100%,rgba(63,191,179,.1),transparent 70%),var(--night);background-attachment:fixed}
main{max-width:820px;margin:0 auto;padding:52px 24px 64px}
header{display:flex;align-items:center;gap:16px;margin-bottom:30px}
header svg{width:52px;height:52px;flex:none;filter:drop-shadow(0 6px 18px rgba(255,160,30,.3))}
h1{margin:0;font:600 clamp(26px,4vw,34px)/1.1 var(--tc);letter-spacing:.01em}
header p{margin:6px 0 0;color:var(--mute);font-size:14px}
ol{list-style:none;margin:0;padding:0;border:1px solid var(--line);border-radius:18px;overflow:hidden;background:linear-gradient(180deg,rgba(12,32,38,.78),rgba(8,22,26,.86));box-shadow:inset 0 1px 0 rgba(255,236,200,.05),0 30px 60px -30px rgba(0,0,0,.85)}
li+li{border-top:1px solid var(--line)}
.card{display:grid;grid-template-columns:184px 1fr;gap:20px;padding:16px 20px;color:inherit;text-decoration:none;transition:background-color .14s}
.card:hover{background:var(--glass)}
.card:focus-visible{outline:2px solid var(--amber);outline-offset:-2px}
.thumb{position:relative;aspect-ratio:16/9;border-radius:11px;overflow:hidden;background:#0b1d22;align-self:start}
.shot{width:100%;height:100%;object-fit:cover;display:block}
.ph{position:absolute;inset:0;display:grid;place-items:center}.ph img{width:24px;height:24px}
.track{position:absolute;left:0;right:0;bottom:0;height:3px;background:rgba(6,17,20,.6)}
.track::before{content:"";position:absolute;inset:0 auto 0 0;width:calc(var(--p)*100%);background:linear-gradient(90deg,#ff9416,#ffc54a);box-shadow:0 0 8px rgba(255,160,30,.7)}
.track::after{content:"";position:absolute;bottom:0;left:calc(var(--p)*100%);width:2px;height:9px;border-radius:1px 1px 0 0;background:#ffc23d;box-shadow:0 0 6px rgba(255,168,38,.9);transform:translateX(-50%)}
.body{min-width:0;display:flex;flex-direction:column;gap:4px}
.tc{display:flex;align-items:baseline;gap:8px;font-family:var(--tc);font-variant-numeric:tabular-nums}
.tc b{font-size:26px;font-weight:600;font-stretch:semi-condensed;line-height:1;color:var(--warm)}
.tc small{font-size:13px;color:var(--faint)}
.live,.tag{font:600 11px/1 var(--ui);padding:3px 7px;border-radius:5px;align-self:center}
.live{color:var(--amber);background:rgba(255,182,39,.1);box-shadow:inset 0 0 0 1px rgba(255,182,39,.45)}
.tag{color:var(--mute);box-shadow:inset 0 0 0 1px rgba(170,225,225,.17)}
.title{font-size:15px;line-height:1.35;overflow-wrap:anywhere}
.site{display:flex;align-items:center;gap:6px;font-size:13px;color:var(--mute)}
.site img{width:14px;height:14px;border-radius:3px}
.hint{margin-left:auto;color:var(--warm)}
footer{margin-top:22px;color:var(--mute);font-size:13px;max-width:62ch}
@media (max-width:560px){main{padding-top:28px}.card{grid-template-columns:116px 1fr;gap:12px;padding:12px 14px}.tc b{font-size:20px}.title{font-size:14px}.hint{display:none}}
`;

  function card(e, i, thumbs) {
    const href = safeHref(linkFor(e));
    const shot = safeImg(thumbs[e.id] || e.image);
    const fav = safeImg(e.favicon);
    const favImg = fav ? `<img src="${esc(fav)}" alt="" referrerpolicy="no-referrer">` : '';
    const p = e.duration && !e.live ? Math.max(0, Math.min(1, e.time / e.duration)) : 0;
    const tc = e.live
      ? '<span class="live">Na żywo</span>'
      : `<b>${formatTime(e.time)}</b>${e.duration ? `<small>/ ${formatTime(e.duration)}</small>` : ''}`;
    return (
      `<li data-i="${i}"><a class="card" href="${esc(href)}" target="_blank" rel="noopener noreferrer">` +
      `<span class="thumb">${shot ? `<img class="shot" src="${esc(shot)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<span class="ph">${favImg}</span>`}` +
      `${p ? `<span class="track" style="--p:${p.toFixed(4)}"></span>` : ''}</span>` +
      `<span class="body"><span class="tc">${tc}${e.status === 'done' ? '<span class="tag">Obejrzane</span>' : ''}</span>` +
      `<span class="title">${esc(e.title)}</span>` +
      `<span class="site">${favImg}${esc(e.site)}${needsHint(e) ? `<span class="hint">przewiń do ${formatTime(e.time)}</span>` : ''}</span>` +
      `</span></a></li>`
    );
  }

  /** Samodzielna strona do wysłania: działa u każdego, a Timemark umie ją zaimportować. */
  function toHtml(entries, thumbs, heading, version) {
    const date = new Date().toLocaleDateString('pl-PL', { day: 'numeric', month: 'long', year: 'numeric' });
    const payload = {
      app: 'timemark',
      format: 1,
      version,
      exportedAt: new Date().toISOString(),
      entries: entries.map((e) => ({
        title: e.title,
        url: e.url,
        site: e.site,
        favicon: e.favicon,
        image: e.image,
        time: e.time,
        duration: e.duration,
        live: !!e.live,
        kind: e.kind,
        status: e.status,
        updatedAt: e.updatedAt,
      })),
    };
    // Znak < jako \u003c: tytuł strony nie może zamknąć bloku <script>.
    const data = JSON.stringify(payload).replace(/</g, '\\u003c');

    return `<!doctype html>
<html lang="pl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="Timemark ${esc(version)}">
<title>${esc(heading)}</title>
<style>${PAGE_CSS}</style>
</head>
<body>
<main>
<header>${LOGO}<div><h1>${esc(heading)}</h1><p>${countLabel(entries.length)}, udostępniono ${esc(date)}</p></div></header>
<ol>
${entries.map((e, i) => card(e, i, thumbs)).join('\n')}
</ol>
<footer>Linki do YouTube, Vimeo, Twitcha, Dailymotion i Netfliksa otwierają nagranie od zapisanej chwili. Na pozostałych stronach przewiń do podanego czasu. Lista zapisana w rozszerzeniu Timemark, które może ją też zaimportować.</footer>
</main>
<script type="application/json" id="timemark-data">${data}</script>
</body>
</html>
`;
  }

  /* ---------- Import ---------- */

  /** Czyta stronę HTML z Timemark (lub plik JSON). Zwraca surowe wpisy; tło i tak je sprawdza. */
  function parseImport(text) {
    let payload;
    const shots = [];
    const trimmed = text.trimStart();
    if (trimmed.startsWith('{')) {
      payload = JSON.parse(trimmed);
    } else {
      // DOMParser nie uruchamia skryptów ani nie ładuje obrazków.
      const doc = new DOMParser().parseFromString(text, 'text/html');
      const node = doc.getElementById('timemark-data');
      if (!node) throw new Error('not-timemark');
      payload = JSON.parse(node.textContent);
      for (const li of doc.querySelectorAll('li[data-i]')) {
        const src = li.querySelector('img.shot')?.getAttribute('src') || '';
        if (src.startsWith('data:image/')) shots[Number(li.dataset.i)] = src;
      }
    }
    if (!payload || payload.app !== 'timemark' || !Array.isArray(payload.entries)) throw new Error('not-timemark');
    return payload.entries.map((e, i) => Object.assign({}, e, { thumb: shots[i] || (e && e.thumb) || null }));
  }

  g.TM_SHARE = { countLabel, linkFor, hasUrlTime, needsHint, toText, toMarkdown, toHtml, parseImport };
})(globalThis);
