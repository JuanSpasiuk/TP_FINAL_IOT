# Bitácora

## 2026-12-05

- Ejecutada auditoría de entorno de solo lectura y guardada en `AUDITORIA_ENTORNO.md`.
- El propietario confirmó mediante PowerShell que Docker Engine 29.5.2 funciona en contexto `desktop-linux`, `docker ps` responde y WSL2 está activo. La sesión Codex no tiene acceso directo al pipe Docker ni a WSL.
- Inspeccionados README, licencia MIT, política de seguridad, avisos de terceros, Compose, variables de ejemplo, arquitectura, base de datos, configuración WhatsApp, flujos Node-RED, Caddyfile y dependencias de la referencia.
- Hallazgo: la referencia describe un MVP centrado en pastelería y una única línea autorizada; no se trasladarán su marca, catálogo, modelo ni esos límites al producto genérico.
- Hallazgo de recursos: Docker tiene 3.451 GiB asignados y la referencia menciona 4 GB como recomendación orientativa, no certificada.
- No se clonó ni modificó el repositorio de referencia. No se implementaron ni probaron componentes del producto.

## Continuación 2026-12-05

- El propietario pidió continuar pese a no poder ver el uso disponible.
- Clonado el repositorio público a `work/reference-source` para auditoría local; se conserva limpio en `e813034`, sin archivos incorporados al producto.
- Completada revisión del esquema, deduplicación, flows, settings Node-RED, front, scripts y mantenimiento; brechas registradas en `docs/ANALISIS_REFERENCIA.md`.
- Diseñado el modelo nuevo, límites de confianza, transacciones/outbox, estados conversacionales, API, permisos, seguridad y estrategia de pruebas en `docs/DISENO_TECNICO.md`.
- Consultadas fuentes oficiales de versiones y creado `VERSIONES.md`; decisiones de arquitectura y preguntas comerciales pendientes registradas en `PROJECT_DECISIONS.md`.
- Candidatas todavía no validadas juntas: Node-RED 5.0.10 / Node 24, Evolution 2.3.8, PostgreSQL 17.12, Redis 7.2.17, Caddy 2.11.9, Chart.js 4.6.2, bcryptjs 3.0.3 y node-red-contrib-postgresql 0.16.2. Evolution 2.3.8 requiere aviso de uso; 2.4.0 exige activación en servidor externo.
- Docker tiene 3.451 GiB asignados; se pospone arranque del stack completo hasta medir RAM/consumo. No se instalaron ni iniciaron contenedores.
