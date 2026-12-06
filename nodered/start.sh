#!/bin/sh
set -eu
if [ ! -d /opt/gestor-deps/node_modules ]; then
  echo "ERROR: dependencias de Node-RED no instaladas" >&2
  exit 1
fi
if [ ! -e /data/node_modules ] && [ ! -L /data/node_modules ]; then
  ln -s /opt/gestor-deps/node_modules /data/node_modules
fi
exec /usr/src/node-red/entrypoint.sh "$@"
