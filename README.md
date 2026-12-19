# Timemark

[![Firefox Add-ons](https://img.shields.io/amo/v/timemark-moments?label=Firefox%20Add-ons&logo=firefoxbrowser&logoColor=white&color=ff7139)](https://addons.mozilla.org/firefox/addon/timemark-moments/)
[![CI](https://github.com/xSuri/timemark/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/xSuri/timemark/actions/workflows/ci.yml)

**English** | [Polski](README.pl.md)

A Chrome and Firefox extension that saves the moment you stopped watching: the page address, the minute you are at, a thumbnail from that spot and the title. It works on any page with a `<video>` or `<audio>` element (YouTube, Vimeo, Twitch, CDA, streaming services, podcasts, embedded players).

**[Install for Firefox](https://addons.mozilla.org/firefox/addon/timemark-moments/)** or [load it in Chrome, Edge, Brave and Opera](#chrome--edge--brave--opera).

![Timemark popup: the live playback time, a progress bar and the Update moment button with the Alt+Shift+S shortcut](docs/images/save-moment-en.webp)

## Saving a moment

- **Toolbar icon:** the **Save moment** button (the popup shows the live playback time of the current tab).
- **Right-click on the page:** **Save this moment**.
- **Right-click on a tab:** **Save this moment** (Firefox only, Chrome has no tab menu for extensions).
- **Right-click on the extension icon:** **Save the moment from this tab**.
- **Shortcut `Alt+Shift+S`** (list: `Alt+Shift+L`). Change shortcuts at `chrome://extensions/shortcuts`, or in Firefox: `about:addons`, gear icon, **Manage Extension Shortcuts**.

One recording is one entry. Saving the same video again updates the moment instead of adding a duplicate. A save in the last 5% of a recording moves it to Watched.

Clicking an entry opens the recording at the saved moment. If it is already open in a tab, Timemark switches to that tab and seeks there.
YouTube, Vimeo, Twitch, Dailymotion and Netflix get the time in the address (`?t=`). Other sites are seeked by a script once the player has loaded.

In the list, arrow keys move between entries, `Delete` removes one (with undo) and `/` jumps to search.

## Sharing

The **Share** button (in the popup and in the list view) lets you pick recordings in progress, watched or all of them, and then:

- **Copy as text:** a ready message with titles, times and links.
- **Copy as Markdown:** for notes, Discord or GitHub.
- **Download the list as a page:** a single HTML file with thumbnails. Anyone can open it in a browser, even without the extension.
- **Import a list from a file:** loads such a page into Timemark (from a friend or another computer). Recordings you already have stay as they are.

The chain icon on an entry (**Copy link with time**) shares a single recording. Links to YouTube, Vimeo, Twitch, Dailymotion and Netflix open at the saved moment. For other sites the link gets the time added as a note, e.g. (from 12:34).

![The Share list panel next to the Achievements panel with 5 of 12 unlocked](docs/images/share-achievements-en.webp)

## Achievements

The trophy in the popup (and the **Achievements** button in the list view) shows 12 achievements with progress, such as **First frame**, **Frame collector** (10 saves), **Globetrotter** (5 different sites), **Midnight screening** (a save between midnight and 4 a.m.), **Director's cut** (a moment more than two hours in) and **Quick draw** (a save with the shortcut). A new achievement shows up in a notification on the page or in the popup, and the dot on the trophy disappears once you open the panel. After an update, achievements are filled in from what is already on the list. Counters stay local, like the rest of the data.

## Settings

The gear in the popup (and **Settings** in the list view) opens the settings:

- **Language:** Auto (the browser language), Polski, English or Deutsch. The change applies at once, also to the context menu and notifications on the page.
- **Notification on the page** after saving and resuming. Errors always show.
- **Thumbnail from the video.** Turned off, the list shows the page image instead.
- **Move finished recordings** to Watched when saved in the last 5%.
- **Achievements:** hides the trophy and the alerts; progress is still counted.
- **Keyboard shortcuts:** the current keys and a button that opens the browser's shortcut settings.
- **Delete all moments:** needs a second click; achievements stay.

## Languages

The interface is available in English, Polish and German. By default Timemark follows the browser language and falls back to English; Settings can pick another one. Texts live in `extension/_locales/<language>/messages.json`.

## Installation

Ready-made packages are on the [Releases](https://github.com/xSuri/timemark/releases) page.

### Chrome / Edge / Brave / Opera
1. Download `timemark-chrome-<version>.zip` and unzip it (or clone the repository and use the `extension` folder).
2. Open `chrome://extensions` and turn on **Developer mode** (top right).
3. Click **Load unpacked** and select the unzipped folder.

### Firefox
Install Timemark from [addons.mozilla.org](https://addons.mozilla.org/firefox/addon/timemark-moments/). Firefox asks for access to websites during installation. Timemark needs it to read the playback time (also inside embedded frames) and to take the thumbnail.

To run it from source, build the Firefox package with `python scripts/pack.py`. Firefox needs a different manifest than Chrome (the background runs as `background.scripts`, because Firefox does not support service workers in extensions), so the build creates `dist/firefox/` and `timemark-firefox-<version>.zip`. Regular Firefox keeps only signed add-ons installed, so load it until the browser restarts:
1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on** and select the zip or `dist/firefox/manifest.json`.

Firefox Developer Edition can also turn off the signing requirement (`xpinstall.signatures.required = false` in `about:config`).

## Structure

```
extension/
  manifest.json      Manifest V3 for Chrome (scripts/pack.py creates the Firefox version)
  background.js      context menus, shortcut, saving, resuming
  lib/shared.js      recognising recordings by address, links with time, formatting, settings, translations
  inject/page.js     injected on demand: finds the player, seeks, shows the notification
  popup/             popup and full list (popup.html?view=page)
  popup/share.js     text, Markdown, the shareable HTML page and reading files on import
  _locales/          interface texts: en (default), pl, de
  icons/             48/128 icon from artwork, 16/32 drawn by hand (icon.svg) to stay sharp in the toolbar
  assets/            projector light background and the empty list illustration (WebP)
scripts/pack.py      builds dist/timemark-chrome-<version>.zip, dist/firefox/ and dist/timemark-firefox-<version>.zip
docs/images/         pictures used in the README files; not part of the package
design/              16 px icon SVG (source of icon-16/32.png); not part of the package
```

## Privacy

Everything stays in your browser (`storage.local`). Timemark has no server, sends no data and does not run in the background on pages: its script is injected only after a click, the shortcut or when resuming.

## Limitations

- Browser pages (`chrome://`, extension stores, `about:`) are off limits to extensions.
- DRM services (Netflix, Disney+, Max) produce a black screenshot, so the page image or icon is used instead of a thumbnail.
- Saving is paused during YouTube ads, since the time would belong to the ad rather than the video.
- For live streams only the link is saved.

## ☕ Support My Work

If my open-source tools, full-stack templates, or security write-ups saved you time or helped you learn something new, consider sponsoring my work on GitHub:

[![Sponsor xSuri](https://img.shields.io/badge/Sponsor-%40xSuri-ea4aaa?style=for-the-badge&logo=githubsponsors&logoColor=white)](https://github.com/sponsors/xSuri)

Author: [xSuri on GitHub](https://github.com/xSuri)

## License

MIT, see [LICENSE](LICENSE).
