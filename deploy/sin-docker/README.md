# Instalación sin Docker (servidor compartido o de pruebas)

Para un servidor que ya tiene nginx y PostgreSQL con otras webs. No abre puertos nuevos:
el backend escucha en `127.0.0.1:8100` y Cartrack en `127.0.0.1:8090`.

| Qué | Dónde |
|---|---|
| Código (clon de GitHub con clave de despliegue de solo lectura) | `/opt/gruasaro/app` |
| Configuración del backend (`chmod 600`) | `/opt/gruasaro/.env` |
| Configuración de Cartrack (`chmod 600`) | `/opt/gruasaro/cartrack.env` |
| Fotos, firmas, tickets y base de Cartrack | `/srv/gruasaro-datos` |
| Servicios | `gruasaro`, `gruasaro-cartrack` |

## Actualizar

```bash
sudo /opt/gruasaro/app/deploy/sin-docker/desplegar.sh
```

Descarga la última versión de `main`, instala dependencias, compila la app solo si ha cambiado
(`FORZAR_APP=1` para forzarlo), reinicia los servicios y aplica las migraciones.

## Logs

```bash
journalctl -u gruasaro -f
journalctl -u gruasaro-cartrack -f
```
