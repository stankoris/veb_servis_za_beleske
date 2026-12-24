#!/usr/bin/env bash
set -euo pipefail
set +x
umask 077
cd "$(dirname "$0")/.."
BASE=http://127.0.0.1:3000/api
JSON='Content-Type: application/json'
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
trap 'exit 130' INT
JAR="$tmp/kolacici"
OLD="$tmp/stari"
req() { curl --noproxy '*' --max-time 12 "$@"; }
step() {
  printf '\nEnter → %s ' "$1"
  read -r || exit 0
  if [[ -t 1 ]]; then printf '\033[2J\033[H'; fi
  restart_local
}
restart_local() {
  if ! docker compose restart beleske > "$tmp/restart.log" 2>&1; then
    cat "$tmp/restart.log" >&2
    return 1
  fi
  local id
  id=$(docker compose ps -q beleske)
  for ((n=0; n<90; n++)); do
    if req -fsS "$BASE/health" >/dev/null 2>&1 &&
       [[ $(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}healthy{{end}}' "$id") == healthy ]]; then
      return
    fi
    sleep 1
  done
  echo 'Servis nije spreman posle 90 sekundi.' >&2
  exit 1
}
cred() { printf '{"email":"%s","password":"%s"}' "$1" "$2"; }
register() {
  local status
  status=$(req -sS -o "$tmp/odgovor" -w '%{http_code}' -H "$JSON" -d "$(cred "$1" "$2")" "$BASE/auth/register")
  case "$status" in 201|409) ;; *) echo "Registracija $1: HTTP $status" >&2; return 1;; esac
}
login() {
  local status
  status=$(req -sS -o "$tmp/login" -w '%{http_code}' -H "$JSON" -d "$(cred "$1" "$2")" "$BASE/auth/login")
  if [[ "$status" != 200 ]]; then
    echo "Priprema: prijava $1 vratila je HTTP $status. Proveri lozinku ili trenutnu blokadu." >&2
    return 1
  fi
  node -e 'const t=JSON.parse(require("fs").readFileSync(process.argv[1])).accessToken;if(!t)process.exit(1);process.stdout.write(t)' "$tmp/login"
}
session_step() {
  local status expected label
  label=$1; expected=$2; shift 2
  status=$(req -sS -o /dev/null -w '%{http_code}' "$@")
  printf '%s: %s\n' "$label" "$status"
  [[ "$status" == "$expected" ]] || { echo "Očekivano: $expected" >&2; return 1; }
}
session_demo() {
  echo "1) Prijava (kolačić se čuva):"
  session_step prijava 200 -c "$JAR" -H "$JSON" -d "$(cred test@example.com test123456)" "$BASE/auth/login"
  echo; echo "2) Osvežavanje sa važećim kolačićem:"
  session_step refresh 200 -b "$JAR" -c "$JAR" -X POST "$BASE/auth/refresh"
  cp "$JAR" "$OLD"
  echo; echo "3) Odjava:"
  session_step odjava 204 -b "$JAR" -c "$JAR" -X POST "$BASE/auth/logout"
  echo; echo "4) Osvežavanje sa starim kolačićem posle odjave:"
  session_step refresh 401 -b "$OLD" -X POST "$BASE/auth/refresh"
}
[[ -f scripts/provera.sh && -d src ]] || { echo 'Postavi skriptu u scripts/ projekta.'; exit 1; }
endpoint=${DOCKER_HOST:-$(docker context inspect --format '{{.Endpoints.docker.Host}}')}
[[ "$endpoint" == unix://* ]] || { echo 'Potreban je lokalni Docker.'; exit 1; }

step '2. Helmet'
req -i "$BASE/health"; echo; echo; req -i "${BASE%/api}/nema"; echo

step '3. Parametrizovani upiti'
register test@example.com test123456
TOKEN=$(login test@example.com test123456)
AUTH="Authorization: Bearer $TOKEN"
echo 'A) Svi SQL upiti koriste ? umesto spajanja stringova:'
grep -rn -A1 'prepare(' src | grep -F '?' || true
echo; echo 'B1) Beleška sa SQL injection naslovom:'
req -sS "$BASE/notes" -H "$AUTH" -H "$JSON" -d "{\"title\":\"'); DROP TABLE notes; --\",\"body\":\"probni tekst\"}"
echo; echo; echo 'B2) Lista beleški (tabela notes i dalje postoji):'
req -sS "$BASE/notes" -H "$AUTH"
echo; echo; echo "B3) Prijava sa e-poštom ' OR 1=1 --:"
req -si "$BASE/auth/login" -H "$JSON" -d "$(cred "' OR 1=1 --" nebitno123)" | grep -iE '^HTTP/|error'
echo; echo; echo 'B4) SQL u adresi (ID):'
req -si "$BASE/notes/1%20OR%201=1" -H "$AUTH" | grep -iE '^HTTP/|error'
echo

step '5. CORS'
for origin in 'http://evil.example' 'null' 'http://127.0.0.1:3000'; do
  case "$origin" in
    *evil*) echo '1) Tuđ origin:' ;;
    null) echo '2) Origin null:' ;;
    *) echo '3) Dozvoljen origin:' ;;
  esac
  req -si -H "Origin: $origin" "$BASE/health" | grep -iE '^HTTP/|^access-control-allow-origin|error|status'
  echo
done

step '6. Provera lozinke'
register test@example.com test123456
echo '1) Prefiks heša u bazi (samo prvih 7 karaktera):'
docker compose exec -T beleske node -e 'const {DatabaseSync}=require("node:sqlite");console.table(new DatabaseSync("/data/beleske.db",{readOnly:true}).prepare("SELECT id, email, substr(password_hash,1,7) AS pocetak FROM users ORDER BY id DESC LIMIT 3").all())'
echo; echo '2) Pogrešna lozinka:'
req -si "$BASE/auth/login" -H "$JSON" -d "$(cred test@example.com pogresna123)" | grep -iE '^HTTP/|error'
echo; echo '3) Nepostojeći korisnik:'
req -si "$BASE/auth/login" -H "$JSON" -d "$(cred niko@example.com pogresna123)" | grep -iE '^HTTP/|error'
echo

step '8. Prijava, osvežavanje i odjava'
session_demo

step '9. Vlasništvo'
register ana@example.com anaLozinka123
register bojan@example.com bojanLozinka123
ANA=$(login ana@example.com anaLozinka123)
BOJAN=$(login bojan@example.com bojanLozinka123)
ID=$(req -fsS "$BASE/notes" -H "Authorization: Bearer $ANA" -H "$JSON" -d '{"title":"Anina privatna beleška","body":"Tajni tekst"}' | node -e 'const id=JSON.parse(require("fs").readFileSync(0)).id;if(!Number.isSafeInteger(id)||id<1)process.exit(1);console.log(id)')
echo "Ana je napravila belešku sa ID $ID"
echo; echo 'Bojan pokušava da pristupi Aninoj belešci:'
for method in GET PUT DELETE; do
  args=()
  if [[ "$method" == PUT ]]; then args=(-H "$JSON" -d '{"title":"Hakovano","body":"Bojan je ovo promenio"}'); fi
  echo "$method:"
  req -sS -w '  -> %{http_code}\n' -X "$method" "$BASE/notes/$ID" -H "Authorization: Bearer $BOJAN" "${args[@]}"
done
echo; echo 'Ana proverava svoju belešku (nepromenjena):'
req -sS -w '\n  -> %{http_code}\n' "$BASE/notes/$ID" -H "Authorization: Bearer $ANA"
# Samo beleška koju je napravilo ovo pokretanje.
req -fsS -o /dev/null -X DELETE "$BASE/notes/$ID" -H "Authorization: Bearer $ANA"

step '10. Ograničenje broja pokušaja prijave'
echo '1) Sedam neuspešnih pokušaja prijave:'
for i in {1..7}; do
  req -sS -o /dev/null -w "pokušaj $i: %{http_code}\n" "$BASE/auth/login" -H "$JSON" -d "$(cred test@example.com pogresna)"
done
echo; echo '2) Odgovor 429 (status, zaglavlja o ograničenju, Helmet i poruka):'
req -si "$BASE/auth/login" -H "$JSON" -d "$(cred test@example.com pogresna)" | grep -iE '^HTTP/|^ratelimit|^retry-after|^x-frame-options|^x-content-type-options|error'
echo; echo '3) Tačna lozinka tokom blokade:'
session_step 'prijava sa tačnom lozinkom' 429 "$BASE/auth/login" -H "$JSON" -d "$(cred test@example.com test123456)"

step '11. Automatske provere (Slika 11)'
echo '1) Status kontejnera:'
docker compose ps
echo; echo '2) Automatske provere:'
BASE="${BASE%/api}" ORIGIN="${BASE%/api}" npm run provera 2>&1 | grep -E '^(==|FAIL|Prošlo)'
# Tiho ukloni blokadu prijave koju ostave automatske provere.
restart_local
