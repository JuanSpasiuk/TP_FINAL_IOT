# Estado del proyecto

- **Objetivo:** sistema propio y genérico de pedidos por WhatsApp.
- **Estado:** infraestructura local desplegada; modelo de persistencia inicial aplicado.
- **Fase actual:** Fase 5 (Node-RED/API) y evolución de persistencia: V002 está escrita pero aún sin aplicar; contiene primitivas transaccionales de borrador, partidas y confirmación/outbox. Módulo `order-service.cjs` implementado y probado unitariamente; la imagen corriendo aún no contiene esos cambios. Node-RED de runtime todavía solo expone `/healthz`.
- **Fases completas:** Fase 0 auditoría; Fase 1 revisión/preparación; Fase 2 diseño; Fase 3 stack base; Fase 4 migración V001 aplicada.
- **Contenedores, según la salida del propietario:** Node-RED `healthy`, Evolution API `healthy`, PostgreSQL `healthy`, Redis `healthy`; Caddy `Started`.
- **Migración:** `001_core.sql` fue aplicada; Compose reportó `Aplicada: 001_core.sql`. Falta comprobar tablas/roles por consulta y reejecución idempotente.
- **Configuración:** `docker compose config --quiet` pasó sin advertencias después de entrecomillar el hash bcrypt en `.env`; se preservó la contraseña elegida.
- **Prueba estática:** `node tests/validate-static.cjs` pasa (4 nodos, 1 Function node, dependencias bloqueadas y tablas del modelo comprobadas).
- **No implementado:** endpoints Node-RED para las operaciones SQL; webhook real, estados conversacionales, pagos, APIs administrativas, login de negocio, panel y respaldo/restauración.
- **Entorno:** Docker Engine 29.5.2, Compose 5.1.3, WSL2; 8 CPU y 3.451 GiB asignados según el propietario.
- **Seguridad de datos:** `.env` existe localmente con ACL restringida; no leer, mostrar ni versionar. Los volúmenes ya están inicializados y contienen el esquema V001; no eliminarlos ni reinicializarlos.
- **Git:** commits recientes de infraestructura `e7cddb8`, operaciones de pedido `3522ec2` y módulo de servicio `5ee75f6`.
- **Próxima acción:** aplicar V002 con `docker compose run --rm migrate`, reconstruir/recrear Node-RED para incluir el módulo y cablear endpoint autenticado; después implementar auth/API sin datos reales.

La salud de los contenedores y la aplicación de V001 se conocen por la salida de PowerShell del propietario. No se ha probado el flujo de una orden ni vinculado un WhatsApp.
