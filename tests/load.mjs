import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../extension/', import.meta.url);

export const readText = (path) => readFileSync(new URL(path, root), 'utf8');
export const readJson = (path) => JSON.parse(readText(path));

const event = () => ({ addListener() {} });

function fakeBrowser() {
  const messages = readJson('_locales/en/messages.json');
  return {
    runtime: {
      getManifest: () => readJson('manifest.json'),
      getURL: (path) => `chrome-extension://test/${path}`,
      onInstalled: event(),
      onStartup: event(),
      onMessage: event(),
    },
    i18n: {
      getMessage: (key, subs = []) => (messages[key]?.message ?? '').replace(/\$(\d)/g, (_, i) => subs[i - 1] ?? ''),
    },
    storage: {
      local: {
        get: async () => ({}),
      },
      onChanged: event(),
    },
    contextMenus: { onClicked: event() },
    commands: { onCommand: event() },
    tabs: { onUpdated: event(), onRemoved: event() },
  };
}

export function loadExtension(...files) {
  const context = vm.createContext({ chrome: fakeBrowser(), URL, crypto });
  for (const file of files) vm.runInContext(readText(file), context, { filename: file });
  return context;
}
