import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadExtension } from './load.mjs';

const { TM } = loadExtension('lib/shared.js');
const keyOf = (url) => TM.parseVideoUrl(url)?.key;

test('different addresses of one YouTube video share a key', () => {
  const urls = [
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s',
    'https://m.youtube.com/watch?v=dQw4w9WgXcQ',
    'https://youtu.be/dQw4w9WgXcQ?si=abc',
    'https://www.youtube.com/embed/dQw4w9WgXcQ',
    'https://www.youtube.com/shorts/dQw4w9WgXcQ',
  ];
  for (const url of urls) assert.equal(keyOf(url), 'youtube:dQw4w9WgXcQ', url);
});

test('other platforms are recognised', () => {
  assert.equal(keyOf('https://vimeo.com/123456789'), 'vimeo:123456789');
  assert.equal(keyOf('https://player.vimeo.com/video/123456789'), 'vimeo:123456789');
  assert.equal(keyOf('https://www.twitch.tv/videos/987654321'), 'twitch:987654321');
  assert.equal(keyOf('https://www.dailymotion.com/video/x8abcd'), 'dailymotion:x8abcd');
  assert.equal(keyOf('https://www.netflix.com/watch/80100172'), 'netflix:80100172');
});

test('tracking parameters do not create a separate recording', () => {
  assert.equal(keyOf('https://example.com/film/?utm_source=x&id=7&fbclid=y'), keyOf('https://www.example.com/film?id=7'));
  assert.notEqual(keyOf('https://example.com/film?id=7'), keyOf('https://example.com/film?id=8'));
});

test('an invalid address is rejected', () => {
  assert.equal(TM.parseVideoUrl('not a url'), null);
});

test('resume links carry the saved time', () => {
  assert.equal(TM.buildResumeUrl('https://youtu.be/dQw4w9WgXcQ', 754.9), 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=754s');
  assert.equal(TM.buildResumeUrl('https://vimeo.com/123456789', 90), 'https://vimeo.com/123456789#t=90s');
  assert.equal(TM.buildResumeUrl('https://www.twitch.tv/videos/1', 3725), 'https://www.twitch.tv/videos/1?t=1h2m5s');
  assert.equal(TM.buildResumeUrl('https://example.com/film', 90), 'https://example.com/film');
});

test('time is formatted with and without hours', () => {
  assert.equal(TM.formatTime(0), '0:00');
  assert.equal(TM.formatTime(754), '12:34');
  assert.equal(TM.formatTime(3725), '1:02:05');
  assert.equal(TM.formatTime(null), '-');
});
