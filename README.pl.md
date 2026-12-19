# Timemark

[![Firefox Add-ons](https://img.shields.io/amo/v/timemark-moments?label=Firefox%20Add-ons&logo=firefoxbrowser&logoColor=white&color=ff7139)](https://addons.mozilla.org/firefox/addon/timemark-moments/)
[![CI](https://github.com/xSuri/timemark/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/xSuri/timemark/actions/workflows/ci.yml)

[English](README.md) | **Polski**

Rozszerzenie do Chrome i Firefoksa, które zapisuje moment oglądania nagrania: adres strony, minutę, na której jesteś, kadr z tego miejsca i tytuł. Działa na każdej stronie z elementem `<video>` lub `<audio>` (YouTube, Vimeo, Twitch, CDA, serwisy VOD, podcasty, osadzone odtwarzacze).

**[Zainstaluj w Firefoksie](https://addons.mozilla.org/firefox/addon/timemark-moments/)** albo [wczytaj w Chrome, Edge, Brave i Operze](#chrome--edge--brave--opera).

![Okienko Timemark: czas nagrania na żywo, pasek postępu i przycisk zapisu ze skrótem Alt+Shift+S](docs/images/save-moment-pl.webp)

## Jak zapisać moment

- **Ikona na pasku:** przycisk **Zapisz moment** (okienko pokazuje na żywo czas nagrania z bieżącej karty).
- **Prawy przycisk myszy na stronie:** **Zapisz moment oglądania**.
- **Prawy przycisk na karcie:** **Zapisz moment oglądania** (tylko Firefox, Chrome nie daje rozszerzeniom menu kart).
- **Prawy przycisk na ikonie rozszerzenia:** **Zapisz moment z tej karty**.
- **Skrót `Alt+Shift+S`** (lista: `Alt+Shift+L`). Skróty zmienisz w `chrome://extensions/shortcuts` lub w Firefoksie: `about:addons`, koło zębate, **Zarządzaj skrótami**.

Jedno nagranie = jeden wpis. Kolejny zapis tego samego wideo aktualizuje moment zamiast tworzyć duplikat. Zapis w ostatnich 5% nagrania przenosi je do obejrzanych.

Kliknięcie wpisu otwiera nagranie od zapisanej chwili. Jeśli jest już otwarte w jakiejś karcie, rozszerzenie przełącza się na nią i przewija.
YouTube, Vimeo, Twitch, Dailymotion i Netflix dostają czas w adresie (`?t=`), a pozostałe strony są przewijane skryptem po załadowaniu odtwarzacza.

Na liście działają strzałki (przejście między wpisami), `Delete` (usunięcie, z możliwością cofnięcia) i `/` (wyszukiwanie).

## Udostępnianie

Przycisk **Udostępnij** (w okienku i w widoku listy) pozwala wybrać nagrania w trakcie, obejrzane albo wszystkie, a potem:

- **Kopiuj jako tekst:** gotowa wiadomość z tytułami, minutami i linkami.
- **Kopiuj jako Markdown:** do notatek, Discorda czy GitHuba.
- **Pobierz stronę z listą:** jeden plik HTML z kadrami. Otworzy go każdy w przeglądarce, także bez rozszerzenia.
- **Importuj listę z pliku:** wczytuje taką stronę w Timemark (np. od znajomego albo z drugiego komputera). Nagrania, które już masz, zostają bez zmian.

Pojedynczy wpis udostępnisz ikoną łańcucha (**Kopiuj link z czasem**). Linki do YouTube, Vimeo, Twitcha, Dailymotion i Netfliksa otwierają nagranie od zapisanej chwili, a przy innych stronach link dostaje dopisek z czasem, np. (od 12:34).

![Panel udostępniania listy obok panelu osiągnięć, odblokowane 5 z 12](docs/images/share-achievements-pl.webp)

## Osiągnięcia

Puchar w okienku (i przycisk **Osiągnięcia** w widoku listy) pokazuje 12 osiągnięć z postępem, np. **Pierwszy kadr**, **Kolekcjoner kadrów** (10 zapisów), **Obieżyświat** (5 różnych stron), **Nocny seans** (zapis między północą a czwartą), **Wersja reżyserska** (moment po ponad 2 godzinach nagrania) czy **Szybka ręka** (zapis skrótem). Nowe osiągnięcie pojawia się w powiadomieniu na stronie albo w okienku, a kropka przy pucharze znika po obejrzeniu panelu. Po aktualizacji wtyczki osiągnięcia uzupełniają się z tego, co już jest na liście. Liczniki zostają lokalnie, jak reszta danych.

## Ustawienia

Zębatka w okienku (i **Ustawienia** w widoku listy) otwiera ustawienia:

- **Język:** Auto (język przeglądarki), Polski, English albo Deutsch. Zmiana działa od razu, także w menu kontekstowym i powiadomieniach na stronie.
- **Powiadomienie na stronie** po zapisie i wznowieniu. Błędy pokazują się zawsze.
- **Kadr z nagrania.** Po wyłączeniu lista pokazuje obrazek strony.
- **Przenoś obejrzane:** zapis w ostatnich 5% nagrania przenosi je do obejrzanych.
- **Osiągnięcia:** ukrywa puchar i powiadomienia; postęp dalej się liczy.
- **Skróty klawiszowe:** obecne klawisze i przycisk do ustawień skrótów przeglądarki.
- **Usuń wszystkie momenty:** wymaga drugiego kliknięcia; osiągnięcia zostają.

## Języki

Interfejs jest po polsku, angielsku i niemiecku. Domyślnie rozszerzenie bierze język przeglądarki, a w innych językach pokazuje angielski; w Ustawieniach można wybrać inny. Teksty są w `extension/_locales/<język>/messages.json`.

## Instalacja

Gotowe paczki są w [Releases](https://github.com/xSuri/timemark/releases).

### Chrome / Edge / Brave / Opera
1. Pobierz `timemark-chrome-<wersja>.zip` i rozpakuj go (albo sklonuj repozytorium i użyj folderu `extension`).
2. Otwórz `chrome://extensions` i włącz **Tryb dewelopera** (prawy górny róg).
3. **Załaduj rozpakowane** i wskaż rozpakowany folder.

### Firefox
Zainstaluj Timemark z [addons.mozilla.org](https://addons.mozilla.org/firefox/addon/timemark-moments/). Przy instalacji Firefox pyta o dostęp do stron. Jest potrzebny, żeby odczytać czas nagrania (także w osadzonych ramkach) i zrobić kadr.

Wersję z kodu zbudujesz poleceniem `python scripts/pack.py`. Firefox potrzebuje innego manifestu niż Chrome (tło jako `background.scripts`, bo nie obsługuje service workerów w rozszerzeniach), dlatego powstaje osobny folder `dist/firefox/` i plik `timemark-firefox-<wersja>.zip`. Zwykły Firefox na stałe trzyma tylko podpisane dodatki, więc taką wersję załaduj do restartu przeglądarki:
1. Otwórz `about:debugging#/runtime/this-firefox`.
2. **Załaduj tymczasowy dodatek** i wskaż plik zip albo `dist/firefox/manifest.json`.

W Firefox Developer Edition można też wyłączyć wymóg podpisu (`xpinstall.signatures.required = false` w `about:config`).

## Struktura

```
extension/
  manifest.json      Manifest V3 dla Chrome (wersję dla Firefoksa tworzy scripts/pack.py)
  background.js      menu kontekstowe, skrót, zapis, wznawianie
  lib/shared.js      rozpoznawanie nagrań po adresie, adresy z czasem, formatowanie, ustawienia, tłumaczenia
  inject/page.js     wstrzykiwany na żądanie: znajduje odtwarzacz, przewija, pokazuje powiadomienie
  popup/             okienko i pełna lista (popup.html?view=page)
  popup/share.js     tekst, Markdown, strona HTML do wysłania i odczyt pliku przy imporcie
  _locales/          teksty interfejsu: en (domyślny), pl, de
  icons/             ikona 48/128 z grafiki, 16/32 rysowane ręcznie (icon.svg) dla czytelności na pasku
  assets/            tło ze światłem projektora i ilustracja pustej listy (WebP)
scripts/pack.py      buduje dist/timemark-chrome-<wersja>.zip, dist/firefox/ i dist/timemark-firefox-<wersja>.zip
docs/images/         obrazki do plików README; nie trafiają do paczki
design/              SVG ikony 16 px (źródło icon-16/32.png); nie trafia do paczki
```

## Prywatność

Wszystko zostaje lokalnie w przeglądarce (`storage.local`). Rozszerzenie nie ma serwera, nie wysyła danych i nie działa w tle na stronach: skrypt trafia do karty dopiero po kliknięciu, skrócie lub przy wznawianiu.

## Ograniczenia

- Strony przeglądarki (`chrome://`, sklep z rozszerzeniami, `about:`) są niedostępne dla rozszerzeń.
- Serwisy z DRM (Netflix, Disney+, Max) dają czarny zrzut ekranu, więc zamiast kadru pojawia się obrazek strony albo ikona.
- Podczas reklamy na YouTube zapis jest wstrzymany, bo czas dotyczyłby reklamy, a nie filmu.
- Przy transmisjach na żywo zapisuje się sam link.

## Wsparcie

Autor: [xSuri na GitHubie](https://github.com/xSuri)

Timemark jest darmowy. Jeśli ci się przydaje, możesz wesprzeć jego rozwój: [github.com/sponsors/xSuri](https://github.com/sponsors/xSuri)

## Licencja

MIT, szczegóły w pliku [LICENSE](LICENSE).
