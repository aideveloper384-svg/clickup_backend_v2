<h1 align='center'>Click up - clone</h1>

<div align='center'>

![Static Badge](https://img.shields.io/badge/15.0.3-white?logo=nextdotjs&label=nextjs) ![Static Badge](https://img.shields.io/badge/5.62.2-red?logo=reactquery&logoColor=white&label=react-query) ![Static Badge](https://img.shields.io/badge/8.20.5-white?logo=reacttable&logoColor=white&label=react-table&labelColor=blue) ![Static Badge](https://img.shields.io/badge/Supabase-3FCF8E?logo=supabase&logoColor=white&label=backend)

</div>

 <p align='center'>
<b > Niekomercyjny projekt grupowy stworzony z myślą o pogłębianiu swoich umiejętności.</b>
</p>

## Spis treści

- [Spis treści](#spis-treści)
- [Wprowadzenie](#wprowadzenie)
- [Wersja live](#wersja-live)
- [🛠️ Użyte technologie](#️-użyte-technologie)
  - [📦 Frameworki i biblioteki](#-frameworki-i-biblioteki)
  - [📋 Formularze i walidacja](#-formularze-i-walidacja)
  - [📊 Zarządzanie danymi](#-zarządzanie-danymi)
  - [✉️ E-maile](#️-e-maile)
  - [🧪 Testowanie](#-testowanie)
  - [👨‍💻 Inne](#-inne)
  - [Jak uruchomić lokalnie](#jak-uruchomić-lokalnie)
  - [🧪 Testowanie](#-testowanie-1)
- [Backend Supabase](#backend-supabase)
  - [Konfiguracja projektu Supabase](#konfiguracja-projektu-supabase)
  - [Zmienne środowiskowe](#zmienne-środowiskowe)
  - [Migracje i weryfikacja na żywo](#migracje-i-weryfikacja-na-żywo)
- [Opis stron i ich elementów](#opis-stron-i-ich-elementów)
  - [Strona logowania](#strona-logowania)
    - [Jak korzystać](#jak-korzystać)
  - [Strona rejestracji](#strona-rejestracji)
    - [Jak korzystać](#jak-korzystać-1)
  - [Home](#home)
  - [Dashboard](#dashboard)
  - [Sidebar](#sidebar)
  - [Elementy dolnej nawigacji](#elementy-dolnej-nawigacji)
    - [Subbar](#subbar)
- [👥 Zespół](#-zespół)

## Wprowadzenie

ClickUp Clone to niekomercyjny projekt zespołowy inspirowany aplikacją ClickUp. Celem było praktyczne poznanie nowoczesnych technologii webowych (Nextjs) i praca w środowisku zbliżonym do produkcyjnego. Nie jest planowana wersja komercyjna.

## Wersja live

Historyczna wersja live (sprzed migracji backendu) jest dostępna pod adresem https://clickup-clone-sable.vercel.app/login. Bieżąca gałąź używa hostowanego Supabase i jest uruchamiana lokalnie zgodnie z poniższą instrukcją.

⚠️ Prosimy o niepodawanie prawdziwych adresów e-mail. Sugerujemy użycie jednego z generatorów skrzynek mailowych do testów. Mail jest wymagany w procesie logowania! Prosimy również byście drodzy testerzy - nie rozwalili naszej apki w pierwszym tygodniu jej upublicznia :)

## 🛠️ Użyte technologie

### 📦 Frameworki i biblioteki

- ⚛️ **React 18.3.1**
- ⏭️ **Next.js 15.0.3**
- 🟢 **Supabase** (Auth, Postgres, RLS, `@supabase/ssr`)
- 🎨 **TailwindCSS 3.4.1**

### 📋 Formularze i walidacja

- 🪝 **React Hook Form**
- ✅ **Yup** (walidacja)
- 🔄 **@hookform/resolvers**

### 📊 Zarządzanie danymi

- 🔺 **@tanstack/react-query** (cache, fetching)
- 🧮 **@tanstack/react-table** (tabele danych)

### ✉️ E-maile

- 📧 **react-email** & **@react-email/components**
- 📨 **nodemailer**
- 💌 **emailjs-com**

### 🧪 Testowanie

- 🧫 **Jest** + **jest-environment-jsdom**
- 🧪 **@testing-library/react** & **jest-dom**
- 🟢 **npm run db:verify** (testy RLS i CRUD na hostowanym Supabase)

### 👨‍💻 Inne

- 📄 **TypeScript**
- 🧰 **ESLint**
- 🖼️ **react-loading-skeleton**
- 🎨 **react-icons**

### Jak uruchomić lokalnie

1. **Sklonuj repozytorium:**

   ```bash
   git clone https://github.com/molszewski34/clickup-clone.git
   cd clickup-clone

   ```

2. **Zainstaluj zależności:**

   ```
   npm install
   ```

3. **Utwórz plik `.env.local` na podstawie `.env.example` i uzupełnij zmienne:**

   ```
   NEXT_PUBLIC_SUPABASE_URL=
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=
   DATABASE_URL=
   EMAIL_FROM=
   PASS=
   ```

   `NEXT_PUBLIC_*` są bezpieczne dla przeglądarki. `DATABASE_URL` jest wyłącznie serwerowy — skrypty migracji czytają `.env.local`, a jeśli go nie ma, `.env`. Nigdy nie umieszczaj `DATABASE_URL` ani klucza `service_role` w kodzie klienckim.

4. **Zaaplikuj migracje i zweryfikuj backend:**

   ```
   npm run db:migrate
   npm run db:migrate:check
   npm run db:verify
   ```

5. **Uruchom projekt:**
   ```
   npm run dev
   ```
6. **Przejdź do http://localhost:3000**

### 🧪 Testowanie

Projekt korzysta z [Jest](https://jestjs.io/) do testów jednostkowych.

Aby uruchomić testy:

```bash
npm run test
```

Dodatkowo:

```bash
npm run typecheck
npm run build
```

`npm run build` używa `scripts/build.js`, który dzieli kompilację i generację statycznych stron na dwa etapy, aby ograniczyć zużycie pamięci na maszynach CI.

## Backend Supabase

Aplikacja nie używa Firebase Auth, Cloud Firestore ani Data Connect. Dane są przechowywane w hostowanym Postgresie Supabase, autoryzacją zajmują się polityki RLS, a sesje są obsługiwane przez `@supabase/ssr` w przeglądarce, Server Componentach, Route Handlerach i middleware. Klienci czytają tylko `NEXT_PUBLIC_SUPABASE_URL` oraz publishable key; `service_role` nie jest używany.

### Konfiguracja projektu Supabase

1. Utwórz projekt Supabase i włącz **Email** jako dostawcę Auth (email/password).
2. Włącz **Confirm email**, aby rejestracja wymagała potwierdzenia adresu. Route `/auth/confirm` obsługuje linki `token_hash`; po potwierdzeniu loguje użytkownika i wywołuje idempotentny bootstrap.
3. Włącz dostawcę **Google** i uzupełnij Google Client ID/Secret w panelu Supabase.
4. W **Authentication → URL Configuration** ustaw Site URL oraz redirect URLs:

   ```
   http://localhost:3000/auth/callback
   http://localhost:3000/auth/confirm
   ```

   Dodaj odpowiednie adresy produkcyjne przy wdrożeniu.

Skrypt weryfikacyjny sprawdza tylko rozpoczęcie przepływu OAuth (przekierowanie do Google); pełne zalogowanie przez Google wymaga prawdziwego konta i przeglądarki.

### Zmienne środowiskowe

| Zmienna | Przeznaczenie |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Adres projektu Supabase; używany także w przeglądarce. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Klucz publiczny (anon/publishable); bezpieczny dla klienta. |
| `DATABASE_URL` | Tylko serwerowy URL Postgresa do migracji i weryfikacji RLS. |
| `EMAIL_FROM`, `PASS` | Opcjonalne dane konta SMTP dla `/api/send-email`. |

Skrypty czytają `.env.local`, a gdy go nie ma, `.env`. Wartości nie są wypisywane. Jeśli bezpośredni host `db.<ref>.supabase.co` nie ma osiągalnego IPv4, skrypty używają oficjalnego session poolera Supabase. TLS zawsze weryfikuje certyfikat; opcjonalny korzeń CA można umieścić w `certs/supabase-pooler-ca.pem`.

### Migracje i weryfikacja na żywo

Migracje w `supabase/migrations/` są wersjonowane i stosowane przez `scripts/migrate.js`:

| Plik | Zawartość |
| --- | --- |
| `0001_schema.sql` | Normalizacja danych, ograniczenia, indeksy, wyzwalacze. |
| `0002_rls.sql` | Polityki RLS, helpery membership i uprawnienia. |
| `0003_rpc.sql` | `bootstrap_current_user`, zaproszenia, tworzenie workspace i RPC profili. |
| `0004_self_service_account_deletion.sql` | Usuwanie własnego konta przez `auth.uid()`. |
| `0005_allow_workspace_cascade_cleanup.sql` | Poprawka pozwalająca na usuwanie workspace/użytkownika bez blokady „ostatniego ADMIN-a”. |
| `0006_self_service_deletion_and_last_admin_cascade.sql` | Usuwanie własnego konta wraz z prywatnymi workspace'ami; bezpieczne cascade przy usunięciu użytkownika. |

Polecenia:

```bash
npm run db:migrate          # stosuje tylko nowe pliki; sumy kontrolne chronią przed zmianą historii
npm run db:migrate:check    # sprawdza, że wszystkie pliki są zaaplikowane i niezmienione
npm run db:verify           # live testy Auth/RLS/CRUD
```

`npm run db:verify` tworzy dwóch tymczasowych użytkowników, sprawdza rejestrację, logowanie, odświeżanie sesji i logout, idempotentność bootstrapu, CRUD tasków/subtasków oraz trwałość danych w Postgresie. Następnie próbuje odczytać i zmienić dane pierwszego użytkownika z konta drugiego oraz anonimowo — te operacje muszą zostać zablokowane przez RLS. Na końcu usuwa obu użytkowników i ich workspace'y. Skrypt nie drukuje tajemnic i nie wymaga klucza `service_role`.

## Opis stron i ich elementów

### Strona logowania

![Imgur](https://imgur.com/HWwqH95.png)

**Odpowiedzialni za stronę**: Mariusz Olszewski, Karol Słupiński

- Karol Słupiński - user interface i walidacja danych za pomocą react-hook-form i yup.
- Mariusz Olszewski - tworzenie routes, połączenie z bazą danych, zapisywanie danych do bazy danych.

#### Jak korzystać

Strona przyjmuje adres email i hasło. Hasło musi składać się z przynajmniej 8 znaków i zawierać jedną dużą litere.

### Strona rejestracji

![Imgur](https://imgur.com/jvoLAfP.png)

**Odpowiedzialni za stronę**: Mariusz Olszewski, Karol Słupiński

- Karol Słupiński - user interface, walidacja danych za pomocą react-hook-form i yup. Stworzenie i wdrożenie kolekcji w której są zapisywane powiązania użytkownikiem z workspace.
- Mariusz Olszewski - tworzenie routes, połączenie z bazą danych, zapisywanie danych do bazy danych, ustawienie skrzynki pocztowej do wysyłania mailów z zaproszeniem do rejestracji

#### Jak korzystać

1. **Wpisz Imię i Nazwisko.** Nazwa użytkownika jest w dalszych etapach przekształcana w inicjały. Twoje imię i nazwisko będzie widniało w wielu miejscach aplikacji więc dobrze abyś nie posługiwał się nazwami którymi nie chcesz być przywitany przez następną stronę.
2. **Wpisz Email.** Zaleca się z korzystania mailów używanych do testowania aplikacji. Supabase Auth może odrzucać niektóre skrzynki mailowe. Jeśli potwierdzanie e-maila jest włączone, po rejestracji przyjdzie link potwierdzający.
3. **Hasło.** Hasło musi składać się z przynajmniej 8 znaków i zawierać jedną dużą literę.

### Home

**Assigned to me**

Element interface użytkownika ukazujący przypisane do niego zadania. Zadania podzielone są na 3 kategorie: In progress, To do i ukryte Completed.

Aby ukazać kategorie Compleded należy naciśnąć przycisk Closed.

**My work**

Element w przygotowaniu

### Dashboard

Dashboard jest główną częścią aplikacji. W związku z czym nie będzie omawiany jako jedna strona, a na podstawie elementów.

### Sidebar

![Imgur](https://imgur.com/OD7nvDG.png)

**Odpowiedzialni za element**: Mariusz Olszewski, Jakub King

- Jakub King - tworzenie user interface wszystkich elementów listy i elementów typu pop-up. Integracja elementów i osadzenie na stronie.
- Mariusz Olszewski - integracja user interface z bazą danych.

**Górna część nawigacji**
Na ten moment większość linków jest nie aktywna do czasu wprowadzenia przypisanych dla nich funkcjonalności. Po naciśnięciu linku użytkownik zostanie przeniesiony do odpowiadającej nazwie strony.

**Dolna część nawigacji - spaces**
Ta część nawigacji bocznej jest odpowiedzialna za pokazywanie w formie folderów - workspaces i projects.

### Elementy dolnej nawigacji

**Lista**
Po kliknięciu któregoś z folderów użytkownik jest odsyłany do ścieżki strony składającej się z workspace `workspaceId/l/projectId`. Adres jest dynamicznie ustalana za pomocą providera `useData.tsx` i `useUser.tsx` które otrzymują id od elementów danej listy. sW dynamicznym generowaniu stron kluczowy był `params` i `useRouter` w `SidebarContent.tsx`.

**Workspace**
Workspace jest folderem przechowującym space z listami zawierającymi taski. Gdy dodawany jest space to wraz z nim umieszczany jest pierwszy domyślny List o nazwie "List".

Dodawanie space:
Workspace jest dodawany z modala
![Imgur](https://imgur.com/zji5801.png)

Usuwanie Space:
Menu pojawia się po nacisnieciu przycisku który pojawia się po najechaniu na element listy.

![Imgur](https://imgur.com/rRGAx47.png)

Po wybraniu opcji Delete pojawia się ten modal

![Imgur](https://imgur.com/DREFBXG.png)

W celu usunięcia workspace należy wpisać nazwe listy i zatwierdzić.

**Sprawy techniczne**
Na ten moment spaces jest pod kolekcją obiektu Workspace. Podobnie jak Workspace - Space zawiera podkolekcje list i tasków.

Główne pliki uczestniczące w procesach space:
`getSpaces.ts` - pobieranie wszystkich space
`createSpace.ts`- tworzenie nowego space
`deleteSpace.ts`
`updateSpace.ts`

Pliki te są akcjami które są później obsługiwane poprzez react-query. Podczas badania powiązań można natrafić zarówno na hooki jak i komponenty. W procesie tym pośredniczy też Provider - WorkspaceFormProvider który zbiera informacje z poszczególnych input.

#### Subbar

![Imgur](https://imgur.com/J3RQfdi.png)

**Odpowiedzialny za element** : Jakub Skrzeczowski
Subbar występuje w dwóch głównych formach:

1. **Prosty subbar** (subbar pod górną częścią nawigacji):

   - Zawiera linki, tekst lub buttony, w zależnośći który link z **Górna część nawigacji** jest aktywny. Większość obecnie jest nieaktywna i czeka na dostarcznie funkcjonalności im odpowiadającym

2. **view subBar** (workspaceId/l/projectId):
   - Ten element zawiera przyciski do otwierania modali, otwierania dodatkowego navbaru bezpośredio nad view subBar, a także dodatkowy subbar zawierający filtry umożliwiające zarządzanie listami w workspace.

## 👥 Zespół

- 👨‍💻 Mariusz Olszewski – Backend, Frontend, testy, zarządzanie projektem: przydzielanie zadań, ustalanie priorytetów i podejmowanie decyzji odnośnie końcowego kształtu projektu.
- 🎨 Karol Słupiński – Frontend, Backend (integracje danych)
- 🧩 Jakub King – UI, logika komponentów
- 🧩 Jakub Skrzeczowski – UI, logika komponentów
- 🧪 Magdalena Jarzombek – testy manualne
- 🧪 Karolina Kozieł – testy manualne

**MIT License**

Copyright (c) [2024] Mariusz Olszewski

Zezwala się na korzystanie, kopiowanie, modyfikowanie, scalanie, publikowanie, dystrybucję, sublicencjonowanie i/lub sprzedaż kopii Oprogramowania wyłącznie do celów naukowych, badawczych lub edukacyjnych. Oprogramowanie nie może być używane do celów komercyjnych. Wszelkie kopiowanie i dystrybucja oprogramowania muszą zawierać powyższą notkę licencyjną oraz powiadomienie o braku gwarancji.

Oprogramowanie jest dostarczane "w takim stanie, w jakim jest", bez żadnej gwarancji, wyrażonej ani domniemanej, w tym m. in. gwarancji przydatności handlowej czy przydatności do określonego celu. W żadnym wypadku autorzy ani właściciele praw autorskich nie ponoszą odpowiedzialności za jakiekolwiek roszczenia, szkody lub inne zobowiązania wynikające z umowy, czynu niedozwolonego lub w inny sposób wynikające z używania Oprogramowania.

**MIT License**

Copyright (c) [2024] Mariusz Olszewski

Permission is hereby granted, free of charge, to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software solely for academic, research, or educational purposes. The Software may not be used for commercial purposes. Copies of the Software must include the above copyright notice and this permission notice.

The Software is provided "as is", without warranty of any kind, express or implied, including but not limited to the warranties of merchantability, fitness for a particular purpose, or non-infringement. In no event shall the authors or copyright holders be liable for any claims, damages, or other liabilities, whether in an action of contract, tort, or otherwise, arising from, out of, or in connection with the Software or the use or other dealings in the Software.
