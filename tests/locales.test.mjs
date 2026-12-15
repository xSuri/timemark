import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readJson, readText } from './load.mjs';

const PLURAL = /_(one|few|many|other)$/;
const LANGS = ['en', 'pl', 'de'];
const locales = Object.fromEntries(LANGS.map((lang) => [lang, readJson(`_locales/${lang}/messages.json`)]));
const baseKeys = (messages) => [...new Set(Object.keys(messages).map((key) => key.replace(PLURAL, '')))].sort();
const placeholders = (text) => [...new Set(text.match(/\$\d/g))].sort();

for (const lang of ['pl', 'de']) {
  test(`${lang} has the same texts as en`, () => {
    assert.deepEqual(baseKeys(locales[lang]), baseKeys(locales.en));
  });

  test(`${lang} uses the same placeholders as en`, () => {
    for (const [key, { message }] of Object.entries(locales.en)) {
      if (locales[lang][key]) assert.deepEqual(placeholders(locales[lang][key].message), placeholders(message), key);
    }
  });
}

for (const lang of LANGS) {
  test(`${lang} has every plural form its language needs`, () => {
    const stems = Object.keys(locales[lang]).filter((key) => key.endsWith('_other')).map((key) => key.replace(PLURAL, ''));
    const forms = new Intl.PluralRules(lang).resolvedOptions().pluralCategories;
    for (const stem of stems) for (const form of forms) assert.ok(locales[lang][`${stem}_${form}`], `${stem}_${form}`);
  });
}

test('every text used by the manifest and the code exists', () => {
  const used = [...readText('manifest.json').matchAll(/__MSG_(\w+)__/g)];
  for (const file of ['background.js', 'lib/shared.js', 'popup/popup.js', 'popup/share.js']) {
    used.push(...readText(file).matchAll(/\bt\('(\w+)'/g));
  }
  assert.ok(used.length > 20);
  for (const [, key] of used) assert.ok(locales.en[key], key);
});
