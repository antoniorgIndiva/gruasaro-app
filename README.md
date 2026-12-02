# Grúas Aro · App de control diario

App web instalable (PWA) para conductores, encargado y oficina. Funciona sin cobertura.

```
gruasaro/
├─ backend/     API en Python (FastAPI) + PostgreSQL, migraciones con Alembic
├─ frontend/    App Angular 19 (PWA con service worker y cola sin conexión en IndexedDB)
├─ cartrack/    Servicio de sincronización con Cartrack (se activa más adelante)
├─ deploy/      Caddyfile (HTTPS automático) y script de copias
└─ docker-compose.yml
```

## Estado: fase 2 (toda la funcionalidad del prototipo)

**Base (fase 1)**

- **Acceso**: usuario y contraseña (argon2), sesión de 30 días para poder trabajar sin señal, cambio obligatorio
  de la contraseña provisional, bloqueo de 15 min tras 5 fallos, cierre de sesión inmediato al dar de baja.
- **Roles**: `encargado`, `oficina` y `conductor` (se pueden combinar: el encargado también conduce).
- **Registro de jornada**: entrada, pausa, vuelta y salida. Los fichajes **no se pueden modificar ni borrar**, ni
  siquiera desde la base de datos (triggers de PostgreSQL); correcciones del encargado como filas nuevas con autor
  y motivo; informe mensual en PDF con horas extra y firma del trabajador.
- **Jornada con camión**: km de salida leídos del cuentakilómetros de Cartrack (o del último cierre si no hay
  Cartrack); cierre con km, gasoil, peajes e incidencias.
- **Equipo, flota y clientes** (alta rápida de cliente desde cualquier formulario, aviso de duplicados).

**Trabajo diario (fase 2)**

- **Agenda de portes** por semana y conductor, con origen, destino, máquina y camión.
- **DeCA** (documento de control administrativo) obligatorio antes de empezar un porte, con QR.
  ⚠️ Mientras `DECA_MODO=simulado` los DeCA son de prueba y **no valen ante la inspección**; falta conectar la API
  de Saycu Soft.
- **Albaranes** con C.T.R., MAQ., receptor y DNI, fotos y firma en pantalla; importe calculado con la tarifa del
  cliente (o a mano). PDF en formato talonario con logo, compartir por WhatsApp o email. Se pueden hacer sin
  cobertura: fotos y firma se guardan en el móvil y se envían al volver la señal.
- **Facturas** numeradas por serie (`2026-0001`), a partir de los albaranes sin facturar. Una factura emitida
  **no se puede modificar ni borrar** (trigger); solo se marca cobrada o se anula con una **rectificativa**
  (serie `R`), que libera sus albaranes. PDF con logo.
  ⚠️ Pendiente **Verifactu**: no usar con clientes reales hasta conectarlo (o emitir desde un programa homologado).
- **Gastos** por tipo y camión (incluye el gasoil y los peajes de las jornadas), foto del ticket con lectura
  automática opcional (`ANTHROPIC_API_KEY`) y exportación CSV para la gestoría.
- **Resumen** del mes: por facturar, pendiente de cobro, importe por conductor, km, gastos y avisos de caducidad.
- **Mapa** de camiones en tiempo real (Cartrack) sobre ortofoto del PNOA (IGN).
- **Pantallas**: móvil con barra inferior y «Más»; escritorio con menú lateral para la oficina.

Archivos (fotos, firmas, tickets, logo) en el volumen `archivos` (`/srv/datos`), incluido en `deploy/backup.sh`.

## Desarrollo en local

**Solo la interfaz, contra el servidor de pruebas** (sin instalar Python ni PostgreSQL):

```bash
cd frontend
npm ci
npm run start:pruebas      # abre http://localhost:4200 con los datos del servidor de pruebas
```

Los cambios en `frontend/src` se ven al instante en el navegador. Ojo: los datos que metas son los del servidor de pruebas.

**Todo en local** (backend y base de datos propios):

Requisitos: Python 3.12, Node 22 y PostgreSQL 16.

```bash
# Backend
cd backend
python3 -m venv venv && . venv/bin/activate && pip install -r requirements.txt
export DATABASE_URL="postgresql+psycopg://usuario:clave@localhost:5432/gruasaro"
export JWT_SECRET="$(python3 -c 'import secrets;print(secrets.token_urlsafe(48))')"
alembic upgrade head
python -m scripts.crear_encargado
uvicorn app.main:app --reload --port 8000

# Frontend (otra terminal): http://localhost:4200, reenvía /api al backend
cd frontend && npm install && npm start
```

El service worker solo se activa en el build de producción (`npm run build`).

### Pruebas del backend

Usan un PostgreSQL real porque la protección del registro de jornada son triggers de PostgreSQL.
Crean una base de datos temporal y la borran al terminar.

```bash
cd backend
pip install pytest httpx
TEST_DATABASE_ADMIN_URL="postgresql+psycopg://postgres@localhost:5432/postgres" pytest -q
```

## Puesta en producción (VPS de OVH)

> ¿Servidor compartido con otras webs, sin Docker? Ver [`deploy/sin-docker`](deploy/sin-docker/README.md)
> (es como está montado el servidor de pruebas; se actualiza con `desplegar.sh`).

1. **DNS**: registro `A` con nombre `app` apuntando a la IP del VPS (sin tocar los registros de la web ni del correo).
2. **Servidor** (Ubuntu 24.04):
   ```bash
   sudo apt update && sudo apt upgrade -y
   curl -fsSL https://get.docker.com | sh
   sudo apt install -y ufw && sudo ufw allow OpenSSH && sudo ufw allow 80,443/tcp && sudo ufw enable
   ```
   Desactiva el acceso SSH por contraseña (`PasswordAuthentication no`) y entra solo con clave.
3. **Código y configuración**:
   ```bash
   sudo git clone <repositorio> /opt/gruasaro && cd /opt/gruasaro
   cp .env.example .env && chmod 600 .env && nano .env      # rellenar contraseñas y JWT_SECRET
   ```
4. **Compilar la app** (en el servidor o en tu equipo, y subir `frontend/dist`):
   ```bash
   cd frontend && npm ci && npm run build && cd ..
   ```
5. **Arrancar**:
   ```bash
   docker compose up -d --build
   docker compose exec backend python -m scripts.crear_encargado
   ```
   Caddy obtiene el certificado HTTPS solo. La app queda en `https://app.gruasaro.com`.
6. **Copias diarias**: programar `deploy/backup.sh` en cron y subir la carpeta `backups/` a un almacenamiento
   externo (Object Storage de OVH en otra región, con `rclone`). Probar una restauración cada trimestre.

### Actualizar

```bash
cd /opt/gruasaro && git pull
cd frontend && npm ci && npm run build && cd ..
docker compose up -d --build        # las migraciones se aplican solas al arrancar el backend
```

Los móviles reciben la nueva versión la siguiente vez que abren la app.

## Instalar la app en los móviles

- **Android (Chrome)**: abrir `app.gruasaro.com`, entrar y aceptar «Instalar aplicación» (o menú ⋮ → Instalar).
- **iPhone (Safari)**: abrir la dirección, Compartir → «Añadir a pantalla de inicio».
- **Ordenador**: Chrome o Edge; opcionalmente, icono de instalar en la barra de direcciones.

Cada conductor debe abrir la app con cobertura al menos una vez al día (al empezar en la nave) para recibir sus datos.

## Seguridad y datos

- No hay registro abierto: las cuentas las crea el encargado.
- `X-Robots-Tag: noindex` en todas las respuestas; la app no aparece en buscadores.
- El registro de jornada se conserva 4 años: la migración inicial no se puede deshacer automáticamente.
- Antes de usarla con datos reales: contrato de encargado del tratamiento (RGPD) e información escrita a los
  trabajadores sobre el registro de jornada (y sobre la geolocalización cuando se active Cartrack).
- Mejora recomendada: doble factor para encargado y oficina, o Cloudflare Access delante del dominio.
