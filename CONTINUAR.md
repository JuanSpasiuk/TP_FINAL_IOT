# Continuar

## Estado confirmado

- El usuario ejecutó setup; `.env` local se creó con ACL restringida. Conserva la contraseña actual; no mostrar ni editar el contenido del `.env`.
- `docker compose config --quiet` pasó después de entrecomillar el hash bcrypt en el archivo `.env` sin cambiar la contraseña.
- PostgreSQL, Redis, Evolution API y Node-RED aparecen saludables en la salida del usuario; Caddy arrancó.
- `postgres/migrations/001_core.sql` quedó aplicada (`Aplicada: 001_core.sql`). No borrar volúmenes ni repetir bootstrap.
- El Function node de salud tenía `\\n` literal; se corrigió a saltos de línea reales. Node-RED quedó `healthy`, logs muestran `Starting flows` y `Started flows`.
- Validación estática `node tests/validate-static.cjs`: PASS (4 nodos, una función compilada, dependencias fijadas y tablas del core verificadas).
- Commit de infraestructura: `e7cddb8`.

## Próximo trabajo

La imagen activa de Node-RED todavía solo tiene `/healthz`; el código fuente agrega GET `/api/v1/catalog` con consulta read-only y módulos `catalog-service.cjs`/`order-service.cjs`, pero requiere rebuild/recreate. V002 contiene funciones de borrador, partidas y confirmación/outbox y aún no se aplicó. Siguiente: aplicar migración (`docker compose run --rm migrate`), reconstruir Node-RED, reiniciar, confirmar salud y probar `GET /api/v1/catalog` con catálogo vacío; luego conectar operaciones de pedido/webhook y auth.

Antes de cambiar el esquema, crear una nueva migración numerada; V001 ya se aplicó y debe considerarse inmutable. Consultar `ESTADO_PROYECTO.md`, `TAREAS_PENDIENTES.md`, `BITACORA.md`, `docs/DISENO_TECNICO.md` y `PRUEBAS.md`. No exponer Node-RED con ngrok; los webhooks usan DNS interno Compose.
