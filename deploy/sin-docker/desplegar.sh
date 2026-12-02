#!/usr/bin/env bash
# Actualiza Grúas Aro desde GitHub en una instalación sin Docker.
# Uso (como root):  /opt/gruasaro/app/deploy/sin-docker/desplegar.sh [rama]
# Las migraciones de la base de datos se aplican solas al reiniciar el backend.
set -euo pipefail
H=/opt/gruasaro
R=$H/app
RAMA=${1:-main}
como() { sudo -u gruasaro -H "$@"; }

cd "$R"
como git fetch -q origin "$RAMA"
ANTES=$(como git rev-parse --short HEAD)
como git reset -q --hard "origin/$RAMA"
AHORA=$(como git rev-parse --short HEAD)
echo "» Versión $ANTES -> $AHORA"

echo "» Backend"
como "$H/venv/bin/pip" install -q -r backend/requirements.txt

COMPILAR=${FORZAR_APP:-0}
if [ ! -d frontend/dist ]; then COMPILAR=1; fi
if [ "$ANTES" != "$AHORA" ] && ! como git diff --quiet "$ANTES" "$AHORA" -- frontend; then COMPILAR=1; fi
if [ "$COMPILAR" = 1 ]; then
  echo "» App (compilando, tarda un par de minutos)"
  cd frontend
  como npm ci --no-audit --no-fund --loglevel=error
  como npx ng build --output-path dist-nuevo/frontend > /tmp/gruasaro-build.log 2>&1 || { tail -30 /tmp/gruasaro-build.log; exit 1; }
  # Cambio de golpe: los móviles nunca ven una versión a medias
  rm -rf dist-viejo; [ -d dist ] && mv dist dist-viejo; mv dist-nuevo dist; rm -rf dist-viejo
  chmod -R o+rX dist
  cd ..
else
  echo "» App sin cambios"
fi

if systemctl list-unit-files gruasaro-cartrack.service >/dev/null 2>&1 && [ -d "$H/venv-cartrack" ]; then
  echo "» Cartrack"
  como "$H/venv-cartrack/bin/pip" install -q -r cartrack/requirements.txt
  systemctl restart gruasaro-cartrack
fi

systemctl restart gruasaro
sleep 3
systemctl is-active --quiet gruasaro && echo "» Listo: backend en marcha" || { journalctl -u gruasaro -n 30 --no-pager; exit 1; }
