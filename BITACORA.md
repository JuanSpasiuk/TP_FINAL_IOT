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
# 2026-12-05 — Setup local: primera construcción de imagen y corrección

- El propietario ejecutó `scripts/setup.ps1` desde la carpeta del proyecto.
- Docker construyó correctamente `gestor-pedidos-nodered:5.0.10-24`; `npm ci --omit=dev` finalizó y quedó lista la imagen.
- El script se detuvo antes de escribir `.env`: su PowerShell/.NET no expone `RandomNumberGenerator.Fill`. La función ya se cambió a `RandomNumberGenerator.Create().GetBytes()` con liberación del objeto.
- Se comprobó desde el workspace que `.env` no existe. No se generó contraseña inicial ni secretos parciales por el error.
- Próximo paso: repetir setup en la consola del propietario. No se han levantado servicios ni aplicado migraciones.


## 2026-12-05 — Stack desplegado y recuperación de Node-RED

- El propietario inició PostgreSQL y Redis; ambos alcanzaron `Healthy`.
- Primera ejecución de `migrate` falló porque el runner preparaba `schema_migrations` y V001 intentaba crearla otra vez. Se retiró la creación duplicada de V001; la siguiente ejecución confirmó `Aplicada: 001_core.sql`.
- `docker compose config --quiet` inicialmente avisó que Compose interpretaba los signos `$` del hash bcrypt. El propietario entrecomilló la variable en `.env`; luego la validación silenciosa pasó. La contraseña se conservó.
- Node-RED falló healthcheck por código del Function node guardado con `\\n` literal. El archivo fue corregido a saltos reales; Node-RED volvió a `Healthy`.
- Salida final del propietario: Evolution API, Node-RED, PostgreSQL y Redis `healthy`; Caddy `Started`. Logs de Node-RED muestran `Starting flows` y `Started flows`.
- Añadido `tests/validate-static.cjs`; `node tests/validate-static.cjs` pasa: nodos/wires, compilación Function, lock y tablas V001.
- Próximo: consulta read-only de tablas/versión, confirmar endpoint y puerto Caddy; luego implementar API/autenticación comercial y flujos de pedido. No exponer editor por ngrok ni borrar volúmenes.

- Confirmación del propietario después del commit `e7cddb8`: Node-RED `healthy`, Evolution API `healthy`, PostgreSQL `healthy`, Redis `healthy`; Caddy iniciado.
- Logs Node-RED: versión 5.0.10 con Node 24.22.3, funciones cargadas y `Started flows`.
- V001 aplicada con éxito. `docker compose config --quiet` sin salida ni warnings.
- Verificador estático corre correctamente tras ajustar `flows.json`; se excluyó de Git el symlink `node_modules` y archivos runtime creados por el bind mount.

## 2026-12-05 — Operaciones transaccionales V002 (pendiente despliegue)

- Añadida migración V002 con `get_or_create_customer_draft`, `add_variant_to_draft` y `confirm_draft_order`.
- Las operaciones validan teléfono/moneda/cantidad, bloquean la fila del pedido, exigen que pedido y cliente coincidan, y recalculan total con `NUMERIC`.
- Confirmación exige versión esperada, no permite carrito vacío, tolera repetición sin duplicar outbox y crea el mensaje de confirmación dentro de la transacción.
- Se revoca CREATE persistente a `business_migrator`; el runner asume business_owner al ejecutar DDL.
- `node tests/validate-static.cjs`: PASS con comprobaciones de funciones, locks y outbox.
- V002 no se aplicó a la base en ejecución: no afirmar que las funciones existen allí hasta observar la salida del migrador.

## 2026-12-05 — Servicio de pedidos (unidad)

- Añadido `nodered/modules/order-service.cjs`: APIs de módulo para abrir/reusar borrador, agregar variante y confirmar usando SQL parametrizado contra las funciones V002.
- Validaciones cubren E.164, UUID, moneda, cantidad decimal exacta (escala 3 sin float), versión optimista y traducción de errores PG a códigos HTTP seguros.
- `settings.js` ahora expone el servicio a Function nodes y mantiene pool limitado a 5 conexiones; Dockerfile incluye el módulo en reconstrucciones futuras.
- `node --test tests/order-service.test.cjs`: 4 aprobadas, 0 fallidas. `node tests/validate-static.cjs`: PASS.
- Límite: no conectado a endpoint ni ejecutado contra PostgreSQL real; V002 debe aplicarse y Node-RED reconstruirse/recrearse antes de usar el servicio.

## 2026-12-05 — Endpoint de lectura del catálogo

- Añadido `catalog-service.cjs`: devuelve solo productos y variantes activos, limita a 100 y usa parámetro SQL para LIMIT. Precio JSON se entrega como texto decimal para no perder precisión.
- Añadida ruta Node-RED GET `/api/v1/catalog`; es read-only y no revela pedidos ni datos de clientes. Errores de backend devuelven JSON genérico sin detalle interno.
- El Function node usa patrón Node-RED `node.send()`/`node.done()` para trabajo asíncrono. Fuente oficial: https://nodered.org/docs/user-guide/writing-functions
- La imagen necesitará rebuild/recreate y V002 aún no aplicada; servicio activo sigue solo con `/healthz`.
- Pruebas locales: 6 unitarias aprobadas (catálogo 2, pedidos 4) y validación estática PASS.
