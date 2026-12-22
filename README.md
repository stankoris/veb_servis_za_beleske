# Veb servis za beleške

## 1. Priprema

Za lokalno pokretanje aplikacije koristimo Docker i Docker Compose. Nakon preuzimanja projekta, komande izvršavamo iz njegovog korenskog direktorijuma, u kojem se nalaze `Dockerfile` i `docker-compose.yml`.

## 2. Podešavanje okruženja

U korenskom direktorijumu kreiramo fajl `.env` sa sledećim promenljivama okruženja.

```dotenv
JWT_SECRET=OVDE_UNETI_GENERISANU_VREDNOST
ALLOWED_ORIGIN=http://127.0.0.1:3000
```

Za `JWT_SECRET` koristimo novu nasumičnu vrednost. Možemo je generisati komandom `openssl rand -hex 32` i uneti umesto prikazane vrednosti `OVDE_UNETI_GENERISANU_VREDNOST`. Fajl `.env` čuvamo lokalno, van Git repozitorijuma.

## 3. Pokretanje

Prvom komandom izgrađujemo Docker sliku i pokrećemo kontejner u pozadini. Drugom proveravamo status servisa.

```bash
docker compose up -d --build
docker compose ps
```

Kada servis `beleske` prikaže status `Up (healthy)`, aplikaciji pristupamo na adresi [http://127.0.0.1:3000/](http://127.0.0.1:3000/). Aplikacija nastavlja da radi i nakon zatvaranja terminala.

Ako se servis ne pokrene, pregledamo poslednjih 50 redova njegovog dnevnika.

```bash
docker compose logs --tail=50 beleske
```

## 4. Zaustavljanje

Kontejner zaustavljamo sledećom komandom.

```bash
docker compose stop
```

Za ponovno pokretanje koristimo `docker compose up -d`. Nakon izmene izvornog koda koristimo `docker compose up -d --build` kako bi kontejner koristio novu sliku.