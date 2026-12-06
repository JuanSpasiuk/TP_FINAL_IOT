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

El endpoint `/healthz` es la única función Node-RED; HTML continúa como placeholder. Se creó `postgres/migrations/002_order_transactions.sql` con funciones para borrador persistente, agregar variante y confirmar + outbox; pasó chequeo estático, pero aún no se ejecutó en DB. Próximo paso al retomar: `docker compose run --rm migrate` y comprobar salida `Aplicada: 002_order_transactions.sql`. Después cablear las funciones desde Node-RED, login administrativo/API versionada, webhook Evolution, máquina de conversación y panel. No usar datos reales.

Antes de cambiar el esquema, crear una nueva migración numerada; V001 ya se aplicó y debe considerarse inmutable. Consultar `ESTADO_PROYECTO.md`, `TAREAS_PENDIENTES.md`, `BITACORA.md`, `docs/DISENO_TECNICO.md` y `PRUEBAS.md`. No exponer Node-RED con ngrok; los webhooks usan DNS interno Compose.
