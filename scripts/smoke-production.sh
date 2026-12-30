#!/bin/sh
set -eu

service=${1:-production}

for page in index.html flight.html benchmark.html models.html; do
  docker compose exec -T "$service" sh -ec \
    "wget -q -O - http://127.0.0.1:8080/$page | grep -qi '<!doctype html'"
  curl --fail --silent --show-error --max-time 10 --output /dev/null \
    "http://127.0.0.1:4173/$page"
done

curl --fail --silent --show-error --max-time 10 "http://127.0.0.1:4173/LICENSE" | cmp LICENSE -

docker compose exec -T "$service" sh -ec '
  wasm=$(find /usr/share/nginx/html/assets -maxdepth 1 -type f -name "*.wasm" | head -n 1)
  [ -n "$wasm" ]
  name=${wasm##*/}
  wget -S -O /dev/null "http://127.0.0.1:8080/assets/$name" 2>&1 |
    grep -qi "Content-Type: application/wasm"
  wget -S -O /dev/null "http://127.0.0.1:8080/assets/$name" 2>&1 |
    grep -qi "Cache-Control: public, max-age=31536000, immutable"
'

docker compose exec -T "$service" sh -ec '
  asset=$(find /usr/share/nginx/html/assets -maxdepth 1 -type f -name "*.js" | head -n 1)
  [ -n "$asset" ]
  name=${asset##*/}
  wget -S -O /dev/null "http://127.0.0.1:8080/assets/$name" 2>&1 |
    grep -qi "Cache-Control: public, max-age=31536000, immutable"
'

docker compose exec -T "$service" sh -ec '
  wget -S -O /dev/null http://127.0.0.1:8080/index.html 2>&1 |
    grep -qi "Content-Security-Policy:"
  ! wget -q -O /dev/null http://127.0.0.1:8080/not-found 2>/dev/null
'

echo "Production static server smoke checks passed."
