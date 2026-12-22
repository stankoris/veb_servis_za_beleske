#!/usr/bin/env bash
BASE=${BASE:-http://127.0.0.1:3000}
ORIGIN=${ORIGIN:-http://127.0.0.1:3000}
JSON='Content-Type: application/json'
ok=0; fail=0

check() {
  if [ "$2" = "$3" ]; then echo "PASS  $1"; ok=$((ok+1))
  else echo "FAIL  $1 (očekivano: $2, dobijeno: $3)"; fail=$((fail+1)); fi
}
code() { curl -s -o /dev/null -w "%{http_code}" "$@"; }
jget() { node -p "JSON.parse(require('fs').readFileSync(0,'utf8'))$1"; }
has() { echo "$1" | grep -qi -- "$2" && echo da || echo ne; }
cred() { echo "{\"email\":\"$1\",\"password\":\"$2\"}"; }

T=$(date +%s)
A="a$T@example.com"; B="b$T@example.com"; PW="proveraLozinka1"
JAR=$(mktemp); OLD=$(mktemp)

echo "== Zaglavlja i CORS =="
H=$(curl -si $BASE/api/health)
check "health vraća 200" 200 "$(code $BASE/api/health)"
check "CSP sa script-src 'self'" da "$(has "$H" "^content-security-policy:.*script-src 'self'")"
check "frame-ancestors 'none'" da "$(has "$H" "frame-ancestors 'none'")"
check "X-Frame-Options DENY" da "$(has "$H" "^x-frame-options: DENY")"
check "Referrer-Policy no-referrer" da "$(has "$H" "^referrer-policy: no-referrer")"
check "X-Content-Type-Options nosniff" da "$(has "$H" "^x-content-type-options: nosniff")"
check "nema X-Powered-By" ne "$(has "$H" "^x-powered-by")"
check "404 takođe ima Helmet zaglavlja" da "$(has "$(curl -si $BASE/nema)" "^content-security-policy:")"
check "tuđ origin dobija 403" 403 "$(code -H 'Origin: http://evil.example' $BASE/api/health)"
check "dozvoljen origin se vraća tačno" da "$(has "$(curl -si -H "Origin: $ORIGIN" $BASE/api/health)" "^access-control-allow-origin: $ORIGIN")"

echo "== Registracija =="
R=$(curl -s -X POST $BASE/api/auth/register -H "$JSON" -d "$(cred $A $PW)")
check "odgovor ne sadrži lozinku ni heš" ne "$(has "$R" "password\|hash")"
check "registracija drugog korisnika 201" 201 "$(code -X POST $BASE/api/auth/register -H "$JSON" -d "$(cred $B $PW)")"
check "duplikat email-a 409" 409 "$(code -X POST $BASE/api/auth/register -H "$JSON" -d "$(cred $A $PW)")"
check "neispravan unos 400" 400 "$(code -X POST $BASE/api/auth/register -H "$JSON" -d '{"email":"nije-email","password":"123"}')"

echo "== Prijava i sesija =="
check "pogrešna lozinka 401" 401 "$(code -X POST $BASE/api/auth/login -H "$JSON" -d "$(cred $A pogresna)")"
LH=$(curl -si -c $JAR -X POST $BASE/api/auth/login -H "$JSON" -d "$(cred $A $PW)")
check "prijava 200" 200 "$(echo "$LH" | head -1 | awk '{print $2}')"
check "kolačić je HttpOnly" da "$(has "$LH" "^set-cookie: refresh_token=.*HttpOnly")"
check "kolačić je SameSite=Strict" da "$(has "$LH" "^set-cookie: refresh_token=.*SameSite=Strict")"
TA=$(echo "$LH" | tail -1 | jget .accessToken)
TB=$(curl -s -X POST $BASE/api/auth/login -H "$JSON" -d "$(cred $B $PW)" | jget .accessToken)
check "access token važi 900 s (15 min)" 900 "$(node -p "const p=JSON.parse(Buffer.from('$TA'.split('.')[1],'base64url'));p.exp-p.iat")"
check "/me bez tokena 401" 401 "$(code $BASE/api/auth/me)"
check "/me sa tokenom 200" 200 "$(code $BASE/api/auth/me -H "Authorization: Bearer $TA")"
check "refresh 200" 200 "$(code -b $JAR -X POST $BASE/api/auth/refresh)"
cp $JAR $OLD
check "odjava 204" 204 "$(code -b $JAR -c $JAR -X POST $BASE/api/auth/logout)"
check "refresh starim tokenom posle odjave 401" 401 "$(code -b $OLD -X POST $BASE/api/auth/refresh)"

echo "== Beleške i vlasništvo =="
AUTH_A="Authorization: Bearer $TA"; AUTH_B="Authorization: Bearer $TB"
check "beleške bez tokena 401" 401 "$(code $BASE/api/notes)"
N=$(curl -s -w "\n%{http_code}" -X POST $BASE/api/notes -H "$AUTH_A" -H "$JSON" -d '{"title":"Naslov","body":"Tajni tekst"}')
check "kreiranje beleške 201" 201 "$(echo "$N" | tail -1)"
ID=$(echo "$N" | head -1 | jget .id)
check "vlasnik čita svoju belešku 200" 200 "$(code $BASE/api/notes/$ID -H "$AUTH_A")"
check "tuđa beleška GET 404" 404 "$(code $BASE/api/notes/$ID -H "$AUTH_B")"
check "tuđa beleška /html 404" 404 "$(code $BASE/api/notes/$ID/html -H "$AUTH_B")"
check "tuđa beleška PUT 404" 404 "$(code -X PUT $BASE/api/notes/$ID -H "$AUTH_B" -H "$JSON" -d '{"title":"Hak","body":"Hak"}')"
check "tuđa beleška DELETE 404" 404 "$(code -X DELETE $BASE/api/notes/$ID -H "$AUTH_B")"
check "lista drugog korisnika je prazna" "[]" "$(curl -s $BASE/api/notes -H "$AUTH_B")"
check "originalna beleška nije izmenjena" Naslov "$(curl -s $BASE/api/notes/$ID -H "$AUTH_A" | jget .title)"
LONG=$(printf 'a%.0s' {1..101})
check "naslov od 101 karaktera 400" 400 "$(code -X POST $BASE/api/notes -H "$AUTH_A" -H "$JSON" -d "{\"title\":\"$LONG\",\"body\":\"x\"}")"
check "SQL u adresi (ID) 400" 400 "$(code "$BASE/api/notes/1%20OR%201=1" -H "$AUTH_A")"
check "pokvaren JSON 400" 400 "$(code -X POST $BASE/api/notes -H "$AUTH_A" -H "$JSON" -d '{"title":')"

echo "== Enkodiranje izlaza (XSS) =="
X=$(curl -s -X POST $BASE/api/notes -H "$AUTH_A" -H "$JSON" -d '{"title":"<script>alert(1)</script>","body":"<img src=x onerror=alert(1)>"}')
XID=$(echo "$X" | jget .id)
HTML=$(curl -s $BASE/api/notes/$XID/html -H "$AUTH_A")
check "HTML izlaz sadrži &lt;script&gt;" da "$(has "$HTML" "&lt;script&gt;")"
check "HTML izlaz nema sirov <script>" ne "$(has "$HTML" "<script>")"
check "JSON ostaje sirov (bez dvostrukog enkodiranja)" da "$(has "$(curl -s $BASE/api/notes/$XID -H "$AUTH_A")" "<script>")"
check "brisanje 204" 204 "$(code -X DELETE $BASE/api/notes/$ID -H "$AUTH_A")"
check "obrisana beleška 404" 404 "$(code $BASE/api/notes/$ID -H "$AUTH_A")"

echo "== Rate limiting (poslednji, blokira prijavu 15 minuta) =="
PRE=0; GOT429=ne
for i in 1 2 3 4 5 6 7 8; do
  c=$(code -X POST $BASE/api/auth/login -H "$JSON" -d "$(cred $A pogresna)")
  if [ "$c" = 429 ]; then GOT429=da; break; fi
  PRE=$((PRE+1))
done
check "429 se pojavljuje" da "$GOT429"
check "najviše 5 neuspešnih pokušaja pre 429" da "$([ $((PRE+1)) -le 5 ] && echo da || echo ne)"

rm -f $JAR $OLD
echo; echo "Prošlo: $ok, palo: $fail"
[ $fail -eq 0 ]