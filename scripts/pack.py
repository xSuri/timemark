"""Buduje paczki Timemark dla Chrome i Firefoksa.

Folder extension/ to wersja dla Chrome (service worker). Firefox nie obsługuje
service workerów w rozszerzeniach, więc dostaje kopię z innym manifestem:
tło jako "background.scripts".

Wynik:
  dist/timemark-chrome-<wersja>.zip    Chrome Web Store
  dist/firefox/                        do opcji Załaduj tymczasowy dodatek w Firefoksie
  dist/timemark-firefox-<wersja>.zip   addons.mozilla.org (podpisanie)

Ścieżki w archiwach mają ukośniki "/", czego wymaga addons.mozilla.org.

Użycie:  python scripts/pack.py
"""

import json
import pathlib
import shutil
import zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "extension"
DIST = ROOT / "dist"
SKIP = {".DS_Store", "Thumbs.db", "desktop.ini"}


def files(folder: pathlib.Path):
    for path in sorted(folder.rglob("*")):
        if path.is_file() and path.name not in SKIP:
            yield path


def zip_folder(folder: pathlib.Path, out: pathlib.Path) -> None:
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for path in files(folder):
            z.write(path, path.relative_to(folder).as_posix())


def firefox_manifest(manifest: dict) -> dict:
    m = json.loads(json.dumps(manifest))
    m["background"] = {"scripts": ["lib/shared.js", "background.js"]}
    m.pop("minimum_chrome_version", None)
    return m


def main() -> None:
    manifest = json.loads((SRC / "manifest.json").read_text(encoding="utf-8"))
    version = manifest["version"]
    DIST.mkdir(exist_ok=True)

    chrome_zip = DIST / f"timemark-chrome-{version}.zip"
    zip_folder(SRC, chrome_zip)

    ff_dir = DIST / "firefox"
    shutil.rmtree(ff_dir, ignore_errors=True)
    shutil.copytree(SRC, ff_dir, ignore=shutil.ignore_patterns(*SKIP))
    (ff_dir / "manifest.json").write_text(
        json.dumps(firefox_manifest(manifest), ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    ff_zip = DIST / f"timemark-firefox-{version}.zip"
    zip_folder(ff_dir, ff_zip)

    for out in (chrome_zip, ff_dir, ff_zip):
        print(out)


if __name__ == "__main__":
    main()
