# Grúas Aro · Servicio de sincronización con Cartrack

Pequeño servicio que consulta la Fleet API de Cartrack cada pocos minutos, guarda
el estado de los camiones y sus viajes en una base de datos local y los ofrece a la
app de Grúas Aro mediante una API protegida con token.

La clave de Cartrack **solo vive en el servidor**: la app nunca la ve.

```
Cartrack Fleet API ──(cada 2 min / 15 min)──> este servicio ──(HTTPS + token)──> app Grúas Aro
                                                  │
                                               SQLite
```

## 1. Antes de empezar

1. **Cambiar la contraseña de Fleetweb**, ya que se ha compartido por chat.
2. **Generar la clave API** en Fleetweb → *Ajustes → API Settings*. No usar la contraseña
   de acceso: la clave API se puede revocar sin afectar a nadie.
3. **Confirmar con Cartrack**:
   - el servidor de la API para España (formato habitual `https://fleetapi-<país>.cartrack.com/rest`);
   - las rutas de estado de vehículos y de viajes, y los nombres de los parámetros de fecha;
   - si el cuentakilómetros llega en metros o en kilómetros.

## 2. Configuración

```bash
cp .env.example .env
chmod 600 .env          # que solo lo lea el usuario del servicio
nano .env               # rellenar CARTRACK_*, APP_TOKEN y CORS_ORIGINS
```

`APP_TOKEN` es la contraseña que usará la app para leer los datos. Generar uno largo:

```bash
python3 -c "import secrets; print(secrets.token_urlsafe(32))"
```

## 3. Probar la conexión

```bash
python3 -m venv venv && . venv/bin/activate
pip install -r requirements.txt
python probe.py
```

`probe.py` comprueba las credenciales y muestra los campos reales que devuelve Cartrack y
cómo los interpreta el servicio. Si algún dato sale como «NO RECONOCIDO», basta con
añadir el nombre del campo en la función correspondiente de `app/cartrack.py`
(`normalize_status` o `normalize_trip`). No muestra ni guarda la clave.

## 4. Puesta en marcha

**Con Docker** (recomendado):

```bash
docker compose up -d --build
docker compose logs -f
```

**Sin Docker** (systemd): ver `deploy/gruasaro-cartrack.service`.

Delante hay que poner un proxy HTTPS. Con Caddy el certificado es automático:
ver `deploy/Caddyfile`. El servicio escucha solo en `127.0.0.1:8080`.

## 5. API para la app

Todas las rutas `/api/*` exigen la cabecera `Authorization: Bearer <APP_TOKEN>`.
Las matrículas se aceptan con o sin guion ni espacios (`0387-GSR` = `0387GSR`).

| Ruta | Para qué |
|---|---|
| `GET /salud` | Estado del servicio y última sincronización correcta o con error (sin token). |
| `GET /api/vehiculos` | Posición, contacto, velocidad, km y combustible de cada camión. |
| `GET /api/vehiculos/{matricula}` | Lo mismo para un camión. |
| `GET /api/vehiculos/{matricula}/odometro` | Km actuales: la app los usa al empezar y cerrar la jornada. |
| `GET /api/viajes?matricula=&desde=AAAA-MM-DD&hasta=AAAA-MM-DD` | Viajes con distancia, duración, ralentí, origen y destino. |
| `GET /api/resumen-dia?fecha=AAAA-MM-DD` | Km, tiempo en marcha y ralentí por camión en un día. |
| `GET /api/posiciones?matricula=&fecha=AAAA-MM-DD` | Recorrido de un camión en un día. |

Ejemplo:

```bash
curl -H "Authorization: Bearer $APP_TOKEN" https://cartrack.gruasaro.com/api/vehiculos
```

## 6. Cómo lo usará la app

- **Empezar jornada**: km de salida = `odometro_km` del camión (ya no se teclean).
- **Cerrar jornada**: km de llegada igual, y km del día cruzados con `/api/resumen-dia`.
- **Hoy del encargado**: posición, contacto y velocidad de cada camión en «El equipo hoy».
- **Albaranes**: hora y lugar de carga y descarga contrastados con `/api/viajes`.
- **Gastos**: litros consumidos frente a tickets de gasoil (cuando se confirme el endpoint de combustible).

## 7. Datos guardados

- `vehiculos_estado`: última lectura de cada camión.
- `posiciones`: un punto por camión en cada sincronización; se borran pasados `POSITIONS_KEEP_DAYS` días (30 por defecto).
- `viajes`: viajes de los últimos `TRIPS_LOOKBACK_DAYS` días, actualizados en cada pasada.

La posición de los camiones permite deducir la de los conductores: conviene informarles
por escrito del uso de la geolocalización y limitar el acceso a la API al encargado.

## 8. Pruebas

```bash
pip install pytest
DB_PATH=":memory:" ENV_FILE=/nonexistent python -m pytest -q tests
```

Las pruebas usan un Cartrack simulado: no necesitan conexión ni credenciales.
