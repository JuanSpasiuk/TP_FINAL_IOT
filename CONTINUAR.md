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

El endpoint `/healthz` es la única función de aplicación; HTML continúa como placeholder. Continuar Fase 5: login administrativo y API versionada, seguridad de sesión/CSRF, catálogo y operaciones de pedidos. Después webhook Evolution, máquina de conversación, outbox y panel funcional. No usar datos reales.

Antes de cambiar el esquema, crear una nueva migración numerada; V001 ya se aplicó y debe considerarse inmutable. Consultar `ESTADO_PROYECTO.md`, `TAREAS_PENDIENTES.md`, `BITACORA.md`, `docs/DISENO_TECNICO.md` y `PRUEBAS.md`. No exponer Node-RED con ngrok; los webhooks usan DNS interno Compose.
