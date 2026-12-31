# Film roku: plan aplikacji

Aplikacja webowa, która zbiera wyjazdy z wybranego roku (zdjęcia, trasy, notatki), proponuje sposób opowiedzenia ich filmem, pisze tekst lektora wyłącznie z faktów, nagrywa go i renderuje gotowy plik MP4 z animacjami (lot z domu na miejsce, trasy, liczby roku).

Wzorzec: „Film z wyjazdu” w Expedition Plannerze (dalej EP).

Plan z 30.12.2026, zrealizowany w całości za jednym razem, bez podziału na etapy. Opis gotowej aplikacji: [README](README.md).

## 1. Co zostaje z EP, a co się zmienia

| Obszar | EP dziś | Film roku |
|---|---|---|
| Zakres | jeden wyjazd, sceny = dni | cały rok, sceny = wyjazdy, przeloty, liczby, rankingi |
| Baza | Supabase (Postgres, RLS, Storage) | MySQL 8.4, uprawnienia w kodzie aplikacji, pliki na dysku |
| Klient | web i Android | tylko web |
| Obraz | liczony za każdym razem z planu | scenariusz zapisany w bazie i wersjonowany |
| Sposób prezentacji | stały układ: wstęp, dni, zakończenie | AI proponuje 3 koncepcje, użytkownik wybiera |
| Mapa | MapLibre + OpenFreeMap | to samo, do tego globus i animowane pojazdy |
| Lektor | Gemini TTS, scena po scenie | to samo |
| Eksport | `MediaRecorder` w przeglądarce, trwa tyle co film, karta musi być widoczna | render klatka po klatce w osobnym procesie, w tle |

### Kod do przeniesienia

| Plik w EP | Co daje |
|---|---|
| `packages/core/src/trip-show.ts` | odcisk nagrania (`narrationHash`, `audioFits`), blokada zatwierdzonego tekstu, wybór zdjęć, tempo zdjęć |
| `packages/core/src/trip-short.ts` | short 15–60 s cięty do rytmu, wykrywanie tempa muzyki (`estimateBeat`) |
| `packages/planner/src/show.ts` | prompt lektora i zasada „tylko fakty z danych” |
| `packages/ai/src/speech.ts` | Gemini TTS, 30 głosów, obsługa limitów 429 |
| `apps/web/src/components/show-player.tsx` | fazy sceny, rysowanie tras, napisy, Ken Burns (logika; komponenty do przepisania) |
| `apps/web/src/lib/show-backdrop.ts` | animowane tła plansz |
| `packages/core/src/photo-time.ts`, `gpx.ts`, `track-profile.ts` | czas z EXIF, ślady GPX, profil wysokości |

Kod kopiujemy. EP zostaje bez zmian, poza opcjonalnym eksportem (etap 5).

## 2. Jak to działa dla użytkownika

1. **Rok i dom.** Wybór roku, wskazanie domu na mapie. Dom ma daty od–do, więc przeprowadzka w środku roku nie psuje tras.
2. **Zbieranie danych.** Wrzucenie zdjęć (folder albo ZIP), GPX, import z EP, ręczne dopisanie wyjazdu.
3. **Oś roku.** Aplikacja sama proponuje wyjazdy; użytkownik łączy, dzieli, nazywa, odrzuca.
4. **Fakty.** Lista faktów każdego wyjazdu ze źródłem. Niepewne czekają na potwierdzenie. Kilka pytań pomocniczych: „co było najzabawniejsze?”, „co poszło nie tak?”.
5. **Koncepcja.** AI pokazuje 3 propozycje filmu, użytkownik wybiera jedną, długość i ton.
6. **Scenariusz.** Lista scen: przeciąganie, zmiana typu, zdjęć, tekstu, animacji. Podgląd na żywo.
7. **Lektor i muzyka.** Próbka głosu, nagranie wszystkich scen, własny podkład.
8. **Render.** MP4 1080p w tle, z postępem. Osobno short pionowy.

## 3. Skąd dane o roku

| Źródło | Co daje | Etap |
|---|---|---|
| Zdjęcia z EXIF (data, GPS) | wyjazdy, miejsca, trasa, przeloty | 1 |
| Formularz ręczny | wyjazdy bez zdjęć, uczestnicy, wrażenia | 1 |
| Ślady GPX | dokładna trasa, km, podejścia | 4 |
| Expedition Planner | miejsca, przejazdy, dziennik, zdjęcia | 5 |
| Klipy wideo | ujęcia 3–6 s w scenach | 5 |
| Pogoda historyczna | „najgorętszy dzień roku” | 5 |

**Google Photos:** od 31.03.2025 API nie daje dostępu do całej biblioteki, zostaje tylko ręczny wybór przez Picker. Dlatego droga podstawowa to eksport plików z telefonu albo Google Takeout. Do sprawdzenia w etapie 1: czy pliki z Takeout mają GPS w EXIF, czy tylko w dołączonym JSON.

### Wykrywanie wyjazdów (bez AI)

- Punkt „poza domem”: dalej niż 50 km od domu (próg do zmiany).
- Wyjazd: ciąg takich punktów z noclegiem albo dalej niż 100 km. Powrót do domu zamyka wyjazd.
- Przelot: dwa kolejne punkty odległe o ponad 300 km przy średniej prędkości ponad 250 km/h. Najbliższe lotniska z otwartej listy OurAirports. Zawsze propozycja do potwierdzenia.
- Zdjęcia bez GPS przypisywane po dacie, oznaczone jako niepewne.

### Fakty zamiast domysłów

Każdy fakt ma źródło (`exif`, `gpx`, `ep`, `user`, `computed`, `ai_vision`) i stan (`proposed`, `confirmed`, `rejected`).

- Do lektora idą tylko fakty potwierdzone i policzone z potwierdzonych danych.
- AI przy każdej scenie zwraca identyfikatory użytych faktów. Kod sprawdza, że istnieją i że **każda liczba w tekście występuje w tych faktach**. Niezgodna scena wraca do poprawy albo dostaje ostrzeżenie w edytorze.
- To, co AI widzi na zdjęciu, jest tylko propozycją.
- Plan z EP to nie fakt. Import odróżnia punkty zrobione od zaplanowanych i pominiętych.
- Wiedza ogólna (ciekawostka o miejscu) dozwolona tylko w oznaczonej scenie, jak `about` w EP.

## 4. Sposób prezentacji

AI dostaje podsumowanie roku (liczba wyjazdów, rozkład w miesiącach, rodzaje, liczba dobrych zdjęć) i proponuje 3 z poniższych koncepcji, każdą z uzasadnieniem i szkicem scen.

| Koncepcja | Kiedy pasuje |
|---|---|
| **Kronika**: miesiąc po miesiącu, kalendarz się zapełnia | wyjazdy rozłożone w całym roku |
| **Atlas**: kamera leci po globusie od miejsca do miejsca, dom jest węzłem | dużo dalekich podróży |
| **Rok w liczbach**: szybkie plansze w stylu „Wrapped” | dużo wyjazdów, mało opisów |
| **Ranking**: odliczanie od 10 do 1 | kilka wyraźnych hitów |
| **Tematy**: góry, morze, miasta, ze znajomymi | powtarzające się rodzaje wyjazdów |
| **Opowieść**: 2–3 najważniejsze wyprawy szeroko, reszta w skrócie | jedna duża wyprawa w roku |

Do wyboru także: długość (1, 3, 5 lub 10 min), ton (ciepły, żartobliwy, reporterski), format (16:9, 9:16), motyw graficzny.

Czas ekranowy dzielony według wagi wyjazdu: długość, odległość, liczba dobrych zdjęć, ocena użytkownika (1–5). Ręczna zmiana ma pierwszeństwo.

## 5. Animacje

**Wersja pierwsza (etapy 2–3)**
- **Lot z domu**: globus, zbliżenie na dom, samolot po łuku wielkiego koła, smuga, licznik kilometrów, lądowanie i zbliżenie na miejsce.
- **Inne środki transportu**: auto, pociąg, prom, rower, pieszo; ikona jedzie po linii trasy.
- **Plansza wyjazdu**: tytuł, daty, uczestnicy, liczby.
- **Zdjęcia**: Ken Burns, kolaż, polaroidy rzucane na mapę.
- **Liczby roku**: odliczanie w górę (km, dni poza domem, kraje, noce).
- **Finał „gwiazda”**: wszystkie trasy roku wybiegają z domu naraz.

**Później (etapy 4–5)**
- Karta pokładowa i tablica odlotów z klapkami przed przelotem.
- Pieczątki w paszporcie dla nowych krajów, mapa krajów, która się koloruje.
- Trasa GPX z rosnącym profilem wysokości.
- Kalendarz roku: podświetlone dni poza domem.
- Nagrody roku: najdalej, najwyżej, najzimniej, najwięcej zdjęć jednego dnia.
- „Ile razy dookoła Ziemi” z globusem.
- Mozaika ze wszystkich zdjęć roku układająca się w cyfry „2026”.
- „Rok w 12 sekund”: jedno zdjęcie z miesiąca, w rytm muzyki.
- „Za rok”: zapowiedź wyjazdów już zaplanowanych w EP.

## 6. Architektura

```
przeglądarka ── Next.js (UI + API) ── MySQL 8.4
                      │                  │  tabela jobs (kolejka)
                      │                  │
                 pliki na dysku ──── worker (Node)
                                      ├─ analiza zdjęć (EXIF, miniatury)
                                      ├─ AI: fakty, koncepcje, teksty, TTS
                                      └─ render: Remotion + ffmpeg
```

| Element | Wybór | Dlaczego |
|---|---|---|
| Web | Next.js, React, TypeScript, Tailwind, Zod | jak w EP, kod przechodzi bez przepisywania |
| Baza | MySQL 8.4 + Drizzle (`mysql2`) | typy w TS, migracje jako pliki SQL |
| Kolejka | tabela `jobs`, `FOR UPDATE SKIP LOCKED` | bez Redisa |
| Podgląd i render | Remotion | ta sama kompozycja w podglądzie i w pliku |
| Mapa | MapLibre (globus) + OpenFreeMap | bez klucza i limitu wyświetleń; podpis OSM musi być w kadrze |
| Dźwięk | ffmpeg | miks, ściszanie muzyki pod lektorem, wyrównanie głośności |
| Tekst i obraz AI | Gemini, klient wymienny | klucz i kod już są w EP |
| Lektor | Gemini TTS | polski sprawdzony w EP |

**Render scenami.** Każda scena to osobny klip z odciskiem treści. Po poprawce renderuje się tylko zmieniona, a ffmpeg skleja całość.

**Licencja Remotion:** bezpłatna dla osoby prywatnej i organizacji do 3 osób. Użycie w większej firmie wymaga płatnej licencji. Wersja 5.0 zmienia licencję, więc przypinamy wersję i sprawdzamy warunki przed aktualizacją.

**Gdzie działa.** Render wymaga Chromium i ffmpeg, więc zwykły hosting PHP/MySQL nie wystarczy. Założenie: całość na własnym komputerze w Docker Compose (`web`, `worker`, `mysql`). Przeniesienie na VPS nie zmienia kodu.

### Struktura repozytorium

```
apps/web          Next.js: UI i API
apps/worker       kolejka, analiza, AI, render
packages/core     wykrywanie wyjazdów, statystyki, sceny, Zod (czysty TS)
packages/film     kompozycje Remotion: sceny i animacje
packages/ai       klient Gemini, TTS, prompty
packages/db       schemat Drizzle i migracje
data/             zdjęcia, nagrania, rendery (poza gitem)
```

## 7. Baza danych (MySQL)

`utf8mb4`, czasy w UTC ze strefą w osobnej kolumnie, klucze `BINARY(16)` (UUIDv7), treści złożone w `JSON` sprawdzane przez Zod.

| Tabela | Najważniejsze kolumny |
|---|---|
| `users` | email, hash hasła, rola |
| `homes` | user_id, nazwa, lat, lng, od, do |
| `year_projects` | user_id, rok, tytuł, ustawienia (JSON) |
| `trips` | project_id, tytuł, od, do, rodzaj, ocena, waga, stan (`proposed`, `confirmed`, `rejected`), źródło, external_id |
| `trip_stops` | trip_id, kolejność, nazwa, kraj, lat, lng, od, do |
| `trip_legs` | trip_id, from_stop, to_stop, środek transportu, km, linia (JSON), stan |
| `people`, `trip_people` | imię, zgoda na użycie w filmie |
| `media` | project_id, trip_id, stop_id, typ, ścieżka, sha256, taken_at, tz, lat, lng, wymiary, ocena, ukryte |
| `media_analysis` | media_id, opis, ostrość, podobieństwo, model |
| `notes` | trip_id, data, treść |
| `facts` | project_id, trip_id, rodzaj, treść, wartość, jednostka, źródło, source_ref, stan |
| `films` | project_id, nazwa scenariusza, tytuł, wybrane wyjazdy (JSON, puste = wszystkie), koncepcja, długość, format, ton, głos, motyw, muzyka |
| `film_versions` | film_id, numer, scenariusz (JSON), utworzono |
| `scenes` | film_id, kolejność, typ, trip_id, parametry (JSON), tekst, zatwierdzone, fact_ids (JSON) |
| `narrations` | scene_id, odcisk, głos, model, ścieżka, czas trwania |
| `renders` | film_version_id, format, stan, postęp, ścieżka, błąd |
| `jobs` | typ, dane (JSON), stan, próby, zablokowane do, błąd |
| `ai_runs` | cel, model, tokeny, koszt, stan |
| `share_links` | film_id, hash tokenu, wygasa |

MySQL nie ma RLS, więc każde zapytanie przechodzi przez warstwę, która wymaga `user_id`. Testy sprawdzają, że cudzy projekt zwraca 404.

Migracje powstają jako pliki SQL, a nakłada je aplikacja przy starcie. Klient `mysql` (z kontenera bazy) służy tylko do podglądu danych i szukania błędów, na koncie z prawami wyłącznie do bazy tego projektu.

## 8. AI krok po kroku

| Krok | Wejście | Wynik |
|---|---|---|
| 1. Ocena zdjęć | miniatury 768 px | opis, jakość, propozycja najlepszych |
| 2. Koncepcje | podsumowanie roku | 3 propozycje ze szkicem scen |
| 3. Scenariusz | wybrana koncepcja i fakty | sceny z typem, czasem, zdjęciami |
| 4. Tekst lektora | fakty sceny | tekst i identyfikatory faktów |
| 5. Kontrola | tekst i fakty | zgodność liczb i nazw (kod, bez AI) |
| 6. Nagranie | zatwierdzony tekst | WAV na scenę |

- Duplikaty i nieostre zdjęcia odpadają lokalnie, przed wysłaniem do AI.
- Każda odpowiedź AI to JSON sprawdzony przez Zod. Zatwierdzonych tekstów AI nie nadpisuje.
- Długość sceny wynika z nagrania, a tekst jest pisany pod docelowy czas (ok. 15 znaków na sekundę, jak w EP).

**Koszt lektora:** od 1.01.2027 Google podwaja ceny TTS: 18 USD (Flash) i 12 USD (Flash-Lite) za milion tokenów dźwięku. Przy 25 tokenach na sekundę 10 minut mowy to ok. 0,27 lub 0,18 USD. Kosztu oceny zdjęć jeszcze nie policzyłem; aplikacja pokaże szacunek przed uruchomieniem.

## 9. Prywatność

- Oryginały zdjęć nie opuszczają komputera. Do AI idą tylko miniatury bez EXIF, i to po włączeniu zgody w projekcie. Bez niej zdjęcia wybiera kod (ostrość, różnorodność, data) i użytkownik.
- Gemini na płatnym poziomie, bo na darmowym Google może używać danych.
- Dokładny adres domu nie trafia do filmu ani do AI: na mapie jest punkt przesunięty do centrum miejscowości.
- Link do filmu z losowym tokenem i datą wygaśnięcia, domyślnie wyłączony.
- Domyślny podkład komponuje kod (`apps/worker/src/music.ts`), więc nie ma cudzych praw. Do muzyki z pliku użytkownika prawa są po jego stronie.

## 10. Etapy

Każdy etap kończy się czymś, co da się obejrzeć.

**Etap 0. Próba renderu (najpierw, bo tu jest największe ryzyko)**
- Jedna scena: globus, lot Wrocław → Marrakesz, licznik km, 15 s, 1080p, bez bazy i UI.
- Gotowe, gdy: MP4 bez brakujących kafli i migotania mapy, a dwa rendery wyglądają tak samo. Mierzymy czas renderu minuty filmu.
- Gdy się nie uda: mapę renderuje osobny skrypt Playwright do klipów, a Remotion składa resztę.

**Etap 1. Dane roku**
- Szkielet repo, Docker Compose, MySQL, logowanie, dom, wgrywanie zdjęć (także HEIC), wykrywanie wyjazdów, oś roku, formularz ręczny.
- Gotowe, gdy: z prawdziwych zdjęć z 2026 powstaje lista wyjazdów, którą wystarczy poprawić, a nie wpisać od nowa.

**Etap 2. Pierwszy film bez AI**
- Sceny: wstęp, przelot lub przejazd, plansza wyjazdu, zdjęcia, liczby, finał „gwiazda”. Koncepcja „Kronika”. Podgląd i render w tle.
- Gotowe, gdy: niemy film za 2026 pobiera się jako MP4.

**Etap 3. AI, lektor i muzyka: wersja używalna (MVP)**
- Fakty, 3 koncepcje, scenariusz, tekst z kontrolą liczb, edytor scen, Gemini TTS, napisy, podkład.
- Gotowe, gdy: film 3–5 min z lektorem, w którym każda liczba ma swoje źródło.

**Etap 4. Efekty i short**
- Pozostałe koncepcje, animacje z drugiej listy, GPX, short 9:16 cięty do rytmu.

**Etap 5. Dodatkowe źródła i udostępnianie**
- Import z EP: w EP zalogowany użytkownik pobiera plik roku (`/api/year-export?year=2026`: wyjazdy, przejazdy, ślady, dziennik, podpisane adresy zdjęć ważne dobę) i wgrywa go tutaj. Bez tokenów i bez dostępu do bazy EP.
- Klipy wideo, pogoda, link publiczny, zapowiedź kolejnego roku.

## 11. Ryzyka

| Ryzyko | Co robimy |
|---|---|
| Mapa WebGL w renderze: puste kafle, wolne klatki | etap 0; czekanie na wczytanie mapy przed klatką, pamięć kafli, render scenami |
| Zdjęcia bez GPS (komunikatory, skany) | przypisanie po dacie, ręczne miejsce dla całej grupy |
| Setki zdjęć i koszt AI | odsiew lokalny, limit zdjęć na wyjazd, szacunek kosztu |
| AI dopowiada fakty | identyfikatory faktów, kontrola liczb, zatwierdzanie tekstu |
| Limity TTS | kolejka z czekaniem, drugi model, gotowe nagrania zostają |
| Długi render | klipy scen z odciskiem, podgląd w niższej jakości |

## 12. Przyjęte założenia

Zmień, jeśli któreś się nie zgadza:

1. Aplikacja działa na Twoim komputerze w Dockerze, nie na hostingu.
2. Używasz jej prywatnie Ty i najbliżsi, więc bezpłatna licencja Remotion wystarcza.
3. Gemini do tekstów i lektora, na płatnym kluczu.
4. Import z EP dopiero w etapie 5. Jeśli większość wyjazdów z 2026 jest w EP, przesuwamy go do etapu 1.
5. Interfejs i lektor po polsku.

## Źródła

- Expedition Planner: `docs/USLUGI.md`, `CLAUDE.md` i pliki wymienione w punkcie 1
- Remotion: [licencja](https://www.remotion.dev/docs/license/pricing), [mapy](https://www.remotion.dev/docs/maps), [WebGL](https://www.remotion.dev/docs/gl-options)
- Google: [zmiany w Google Photos API](https://developers.google.com/photos/support/updates), [cennik TTS](https://cloud.google.com/text-to-speech/pricing)
