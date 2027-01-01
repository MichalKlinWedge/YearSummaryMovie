# Film roku

Aplikacja webowa, która z rocznych zdjęć, klipów, śladów GPX i notatek składa film o wyjazdach: z animowaną mapą i lotami z domu, planszami z liczbami, lektorem i muzyką. Działa na własnym komputerze, dane trzyma w MySQL i w katalogu `data/`.

## Co robi

- **Znajduje wyjazdy** po dacie i miejscu zdjęć: noclegi, trasę, środek transportu. Ty je potwierdzasz, poprawiasz, łączysz albo dzielisz. Gdy część osób jedzie z innego miasta, dodajesz ich miejsce startu; kilometry i loty roku liczą się trasą z domu.
- **Przyjmuje** pojedyncze pliki, całe foldery, ZIP z Google Takeout, klipy, GPX i plik roku z Expedition Plannera.
- **Dobiera sposób opowieści** do materiału: kronika, rok w liczbach, atlas i inne.
- **Robi kilka wersji filmu.** Każda to nazwany scenariusz z własnymi wyjazdami, tekstami, lektorem, muzyką i ustawieniami. „Zapisz jako nowy” tworzy z niego kolejny, a poprzedni zostaje bez zmian. Do każdego wybierasz wyjazdy, także jednym kliknięciem w osobę albo środek transportu; liczby i teksty dotyczą tylko wybranych.
- **Oddaje Ci listę scen.** Usuwasz niepotrzebne, dodajesz własne w wybranym miejscu, przeciągasz i poprawiasz teksty oraz zdjęcia.
- **Układa fakty z luźnych notatek.** AI zamienia hasła i skróty w zdania i proponuje ciekawostki o odwiedzonych miejscach. W zakładce „Fakty” robisz to dla wielu wyjazdów naraz. Do filmu trafia tylko to, co zatwierdzisz.
- **Pisze teksty lektora tylko z faktów.** Liczba, której nie ma w danych, dostaje ostrzeżenie.
- **Nagrywa lektora** (Gemini TTS) i ścisza pod nim muzykę.
- **Komponuje podkład** pasujący do tonu filmu, bez opłat i licencji. Możesz poprosić o inny albo wgrać własny plik.
- **Renderuje** MP4 poziomy albo pionowy, a także krótki film cięty w rytm muzyki. Po poprawce liczy tylko zmienione sceny.
- **Udostępnia** film linkiem, który wygasa i który można wyłączyć.

## Uruchomienie w Dockerze

1. Skopiuj `.env.example` do `.env` i wpisz hasło bazy (dwa razy to samo). Klucz `GEMINI_API_KEY` jest opcjonalny.
2. Uruchom:

   ```
   docker compose --profile app up -d --build
   ```

3. Otwórz <http://localhost:3100> i załóż konto.

Na Linuksie utwórz wcześniej katalog `data/` ze swojego konta, bo kontenery nie działają jako root.

### Szybszy render

Kontener nie ma dostępu do karty graficznej, więc sceny z mapą rysuje procesor: ok. 1 klatki na sekundę w szkicu. Worker uruchomiony poza Dockerem korzysta z karty i minutę szkicu robi w ok. minutę. Potrzebuje Node 24 i `ffmpeg` w `PATH`:

```
docker compose --profile app up -d --build mysql web
npm install
npm run worker
```

## Uruchomienie bez Dockera (do pracy nad kodem)

Potrzebne: Node 24, Docker (sama baza) i `ffmpeg` w `PATH`.

```
npm install
npm run db:up
npm run worker
npm run web
```

`worker` i `web` działają w osobnych oknach. Migracje bazy wykonują się same. Przy pierwszym renderze pobierze się Chromium (ok. 130 MB).

`npm run demo` zakłada rok pokazowy z rysowanymi zdjęciami; konto jest w `.env.example`.

## Bez klucza Gemini

Wszystko działa poza lektorem, propozycjami AI i oceną zdjęć. Teksty powstają z reguł i idą jako napisy.

Na darmowym kluczu każdy model ma osobny dzienny limit. Lektor po jego wyczerpaniu sam przechodzi na kolejne darmowe modele. Do tekstów możesz wtedy wybrać inny w ustawieniach aplikacji, w części „Modele AI”. Obok widać dzisiejsze zużycie; wysokość limitu aplikacja poznaje, gdy Google pierwszy raz odmówi.

### Kilka kont Gemini

Klucze kolejnych kont wpisz w `.env` jako `GEMINI_API_KEY_2` i `GEMINI_API_KEY_3`, a własne nazwy (opcjonalnie) jako `GEMINI_NAME`, `GEMINI_NAME_2` i `GEMINI_NAME_3`. Potem uruchom ponownie aplikację i worker. Używane konto przełączasz w ustawieniach, w części „Konto Gemini”; zużycie i limity liczą się dla każdego osobno.

## Co wychodzi na zewnątrz

| Dokąd | Co | Kiedy |
|---|---|---|
| OpenFreeMap | zapytania o kafelki mapy | przy oglądaniu mapy i renderze |
| Google Gemini | fakty i notatki z wyjazdów, teksty do nagrania | gdy jest klucz i użyjesz AI |
| Google Gemini | miniatury zdjęć, bez daty i miejsca | po zgodzie w ustawieniach roku |
| Open-Meteo | daty i miejsca zaokrąglone do ok. 10 km | po zgodzie w ustawieniach roku |

Dokładny adres domu służy tylko do rozpoznawania wyjazdów. Film i AI dostają punkt miejscowości.

## Budowa

| Katalog | Zawartość |
|---|---|
| `packages/core` | wykrywanie wyjazdów, fakty, układ scen, kontrola tekstów (bez zależności od serwera) |
| `packages/db` | schemat MySQL (Drizzle), kolejka zadań, import plików |
| `packages/ai` | Gemini: propozycje, teksty, opis zdjęć, głos |
| `packages/film` | sceny Remotion i mapy MapLibre, wspólne dla podglądu i renderu |
| `apps/web` | Next.js: strona i API |
| `apps/worker` | miniatury, wykrywanie, AI, render |

Sprawdzenie zmian: `npm run check` (typy i testy) oraz `npm run test:db` (testy na działającej bazie).

## Licencje

Remotion jest darmowy dla osób prywatnych i małych firm; większe potrzebują [licencji](https://www.remotion.dev/license). Mapy: © OpenStreetMap, OpenMapTiles, OpenFreeMap.
