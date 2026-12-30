#!/bin/sh
set -eu

usage() {
  echo "Usage: package-static-release.sh VERSION OUTPUT_DIR [SOURCE_ROOT]" >&2
  exit 64
}

[ "$#" -ge 2 ] && [ "$#" -le 3 ] || usage

version=${1#v}
output_dir=$2
source_root=${3:-$(pwd)}
nginx_image=${NGINX_IMAGE:-}
source_revision=${SOURCE_REVISION:-}
if ! printf '%s\n' "$nginx_image" | grep -Eq '^[-a-zA-Z0-9._/:]+@sha256:[a-f0-9]{64}$'; then
  echo "NGINX_IMAGE must be a pinned image digest." >&2
  exit 1
fi
if ! printf '%s\n' "$source_revision" | grep -Eq '^[a-f0-9]{40}$'; then
  echo "SOURCE_REVISION must be a full Git commit SHA." >&2
  exit 1
fi

case "$version" in
  ''|*[!0-9.]*|.*|*.) usage ;;
esac

node -e '
  const expected = process.argv[1];
  const actual = require(process.argv[2]).version;
  if (!/^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/.test(expected)) process.exit(2);
  if (actual !== expected) {
    console.error(`package.json version ${actual} does not match requested ${expected}`);
    process.exit(3);
  }
' "$version" "$source_root/package.json"

dist="$source_root/apps/game/dist"
for entry in index.html flight.html benchmark.html models.html assets; do
  [ -e "$dist/$entry" ] || {
    echo "Missing production build entry: apps/game/dist/$entry" >&2
    exit 1
  }
done
for config in default.conf security-headers.conf; do
  [ -f "$source_root/config/nginx/$config" ] || {
    echo "Missing production server configuration: $config" >&2
    exit 1
  }
done

find "$dist" -type l -print -quit | grep -q . && {
  echo "Production build must not contain symbolic links." >&2
  exit 1
}
if ! cmp -s "$source_root/LICENSE" "$dist/LICENSE"; then
  echo "Production build must include an exact copy of the project LICENSE." >&2
  exit 1
fi

source_date_epoch=${SOURCE_DATE_EPOCH:-0}
case "$source_date_epoch" in
  ''|*[!0-9]*)
    echo "SOURCE_DATE_EPOCH must be a non-negative integer." >&2
    exit 1
    ;;
esac

mkdir -p "$output_dir"
staging=$(mktemp -d "${TMPDIR:-/tmp}/voxel-strike-package.XXXXXX")
trap 'rm -rf -- "$staging"' EXIT HUP INT TERM

archive_root="$staging/voxel-strike-$version"
mkdir -p "$archive_root"
cp -R "$dist" "$archive_root/dist"
mkdir -p "$archive_root/config/nginx"
cp "$source_root/config/nginx/default.conf" "$source_root/config/nginx/security-headers.conf" "$archive_root/config/nginx/"

node -e 'const fs = require("node:fs"); const [path, version, sourceRevision, serverImage] = process.argv.slice(1); fs.writeFileSync(path, JSON.stringify({ version, tag: `v${version}`, sourceRevision, serverImage }, null, 2) + "\n");' \
  "$archive_root/RELEASE.json" "$version" "$source_revision" "$nginx_image"

cat > "$archive_root/compose.yaml" <<EOF
services:
  game:
    image: $nginx_image
    init: true
    ports:
      - "127.0.0.1:\${VOXEL_STRIKE_PORT:-4173}:8080"
    volumes:
      - ./dist:/usr/share/nginx/html:ro
      - ./config/nginx/default.conf:/etc/nginx/conf.d/default.conf:ro
      - ./config/nginx/security-headers.conf:/etc/nginx/security-headers.conf:ro
    read_only: true
    tmpfs:
      - /tmp:size=16m,mode=1777
      - /var/cache/nginx:size=16m,uid=101,gid=101,mode=0755
      - /var/run:size=1m,uid=101,gid=101,mode=0755
    cap_drop:
      - ALL
    security_opt:
      - no-new-privileges:true
    healthcheck:
      test: ["CMD", "wget", "-q", "-O", "/dev/null", "http://127.0.0.1:8080/index.html"]
      interval: 10s
      timeout: 2s
      retries: 3
    networks:
      - local
networks:
  local: {}
EOF

cat > "$archive_root/RUN.md" <<'EOF'
# Run Voxel Strike

From this extracted directory, start the pinned static server with Docker Compose.

```sh
docker compose up --wait
```

Open http://localhost:4173/ in a desktop browser. The browser handles interactive rendering,
and the server contains the prebuilt game. To choose another local port, set `VOXEL_STRIKE_PORT`
when starting the service. Saved sorties are local to the browser and port; portable export/import
is available in the game.

Stop this release with `docker compose down`.
EOF

for document in README.md CHANGELOG.md LICENSE LICENSE.md LICENSE.txt COPYING; do
  if [ -f "$source_root/$document" ]; then
    cp "$source_root/$document" "$archive_root/$document"
  fi
done
if [ -f "$source_root/docs/assets.md" ]; then
  cp "$source_root/docs/assets.md" "$archive_root/ASSETS.md"
fi

archive_name="voxel-strike-$version-static.tar.gz"
checksum_name="$archive_name.sha256"
archive_path="$output_dir/$archive_name"

LC_ALL=C TZ=UTC tar \
  --sort=name \
  --format=ustar \
  --mtime="@$source_date_epoch" \
  --owner=0 \
  --group=0 \
  --numeric-owner \
  --mode='u+rwX,go+rX,go-w' \
  -C "$staging" \
  -cf "$staging/static.tar" "voxel-strike-$version"
gzip -n -9 -c "$staging/static.tar" > "$staging/$archive_name"

(
  cd "$staging"
  sha256sum "$archive_name" > "$checksum_name"
)
mv "$staging/$archive_name" "$archive_path"
mv "$staging/$checksum_name" "$output_dir/$checksum_name"

echo "$archive_path"
echo "$output_dir/$checksum_name"
