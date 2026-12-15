import assert from 'node:assert/strict';
import { test } from 'node:test';
import vm from 'node:vm';
import { loadExtension } from './load.mjs';

const NOW = 1_700_000_000_000;
const { sanitizeImported, validThumb } = vm.runInContext(
  '({ sanitizeImported, validThumb })',
  loadExtension('lib/shared.js', 'background.js'),
);
const { TM_SHARE } = loadExtension('lib/shared.js', 'popup/share.js');
const VIDEO = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';

test('import rejects addresses other than http and https', () => {
  for (const url of ['javascript:alert(1)', 'data:text/html,x', 'file:///etc/passwd', 'chrome://settings', '', null]) {
    assert.equal(sanitizeImported({ url }, NOW), null, String(url));
  }
  assert.equal(sanitizeImported(null, NOW), null);
  assert.equal(sanitizeImported('text', NOW), null);
});

test('import rebuilds the entry instead of trusting the file', () => {
  const entry = sanitizeImported(
    { url: VIDEO, id: 'evil', key: 'evil', platform: 'evil', status: 'evil', kind: 'evil', time: -5, duration: '9', extra: 1 },
    NOW,
  );
  assert.notEqual(entry.id, 'evil');
  assert.equal(entry.key, 'youtube:dQw4w9WgXcQ');
  assert.equal(entry.platform, 'youtube');
  assert.equal(entry.status, 'watching');
  assert.equal(entry.kind, 'video');
  assert.equal(entry.time, 0);
  assert.equal(entry.duration, null);
  assert.ok(!('extra' in entry));
});

test('import limits titles, images and dates', () => {
  const entry = sanitizeImported({ url: VIDEO, title: 'a'.repeat(5000), image: 'javascript:alert(1)', updatedAt: NOW + 1 }, NOW);
  assert.equal(entry.title.length, 300);
  assert.equal(entry.image, '');
  assert.equal(entry.updatedAt, NOW);
  assert.ok(validThumb('data:image/webp;base64,AAAA'));
  assert.ok(!validThumb('data:image/svg+xml;base64,AAAA'));
  assert.ok(!validThumb('https://example.com/a.png'));
});

test('the exported page escapes titles and drops unsafe links', () => {
  const entry = { id: 'a', platform: 'web', site: 'example.com', time: 5, duration: 10, status: 'watching' };
  const html = TM_SHARE.toHtml(
    [
      { ...entry, url: 'https://example.com/film', title: '</script><img src=x onerror=alert(1)>' },
      { ...entry, url: 'javascript:alert(1)', title: 'Unsafe link' },
    ],
    {},
    'My list',
    '1.0.0',
  );
  assert.ok(!html.includes('<img src=x'));
  assert.ok(html.includes('&lt;img src=x'));
  assert.ok(!html.includes('href="javascript:'));
});
