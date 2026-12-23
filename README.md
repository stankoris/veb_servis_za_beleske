# Veb servis za beleške

Zaštićeni veb-servis za lične beleške (predmet Zaštita na vebu, Kolokvijum 2). Korisnik se registruje, prijavljuje i upravlja isključivo sopstvenim beleškama (dodavanje, pregled, izmena i brisanje) kroz HTML interfejs u pretraživaču.

Tehnologije: Node.js v26, Express, TypeScript, SQLite (`node:sqlite`).

Primenjena zaštita: bcrypt heševi lozinki, kratkotrajni access token i refresh token u HttpOnly kolačiću, provera vlasništva nad beleškama, Helmet zaglavlja (CSP, X-Frame-Options, Referrer-Policy), CORS samo za jedan origin, parametrizovani upiti, enkodiranje izlaza, validacija ulaza i ograničenje broja pokušaja prijave (429).

## 1. Konfiguracija

U korenu projekta nalazi se fajl `.env`:

```dotenv
PORT=3000
HOST=127.0.0.1
ALLOWED_ORIGIN=http://127.0.0.1:3000
JWT_SECRET=OVDE_UNETI_GENERISANU_VREDNOST
DB_PATH=beleske.db
```

Ako fajl ne postoji, kreiramo ga sa gornjim sadržajem. `JWT_SECRET` mora imati najmanje 32 karaktera, a nasumičnu vrednost generišemo komandom `openssl rand -hex 32` (ili `node -p "crypto.randomBytes(32).toString('hex')"`). Ako promenljiva nedostaje ili je neispravna, server se ne pokreće.

## 2. Pokretanje bez Dockera

Potreban je Node.js v26.

```bash
npm ci
npm start
```

## 3. Pokretanje pomoću Dockera

Potrebni su Docker i Docker Compose. Komande izvršavamo iz korenskog direktorijuma projekta.

```bash
docker compose up -d --build
docker compose ps
```

Kada servis `beleske` prikaže status `healthy`, aplikacija radi. Zaustavljanje: `docker compose stop`. Brisanje kontejnera i sačuvanih podataka: `docker compose down -v`.

U kontejneru server sluša na `0.0.0.0`, ali je port objavljen samo na adresi `127.0.0.1` računara, pa je aplikacija dostupna isključivo sa tog računara.

## 4. Pristup aplikaciji

Aplikacija se otvara na adresi [http://127.0.0.1:3000/](http://127.0.0.1:3000/). Adresa mora biti `127.0.0.1`, a ne `localhost`, jer je to drugi origin i CORS politika bi zahteve odbila. Novi nalog pravimo preko forme za registraciju (lozinka najmanje 8 karaktera).

## 5. Automatska provera

Dok server radi, komanda `npm run provera` izvršava testove zaglavlja, registracije, prijave, sesije, vlasništva nad beleškama, enkodiranja izlaza i ograničenja prijave (potrebni su `bash` i `curl`). Na kraju aktivira ograničenje prijave, pa pre ponovnog pokretanja restartujemo server (`docker compose restart` ili ponovo `npm start`).