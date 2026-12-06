# Registro de pruebas

Cada elemento indica el nivel real de verificación. No se marca como aprobada una ejecución que no ocurrió.

| ID | Nivel | Objetivo | Preparación/pasos | Resultado esperado | Observado | Estado |
|---|---|---|---|---|---|---|
| CFG-001 | Configuración | Validar modelo Compose con variables de ejemplo | `docker compose --env-file .env.example config --quiet` | Exit code 0 y sin error YAML/interpolación | En hito previo: exit code 0 | Aprobada (estática, previa a cambios del servicio migrate) |
| FLOW-001 | Sintaxis | Parsear `nodered/data/flows.json` | `ConvertFrom-Json` sobre el archivo | JSON válido con pestaña y endpoint de salud | En hito previo: válido | Aprobada (estática) |
| STATIC-001 | Estática | Compilar funciones, comprobar conexiones/IDs, lockfile y tablas SQL | `node tests/validate-static.cjs` | JSON/funciones coherentes, lock idéntico a package.json y esquema mínimo presente | PASS: 4 nodos; 1 Function compila; lock y tablas coinciden | Aprobada |
| UNIT-ORDER-001 | Unidad | Validar servicio de pedidos, parámetros SQL, cantidades y mapeo de conflictos | `node --test tests/order-service.test.cjs` | Validación exacta de cantidad, SQL parametrizado y errores HTTP seguros | 4 tests, 4 aprobados, 0 fallidos | Aprobada (sin DB) |
| UNIT-CATALOG-001 | Unidad | Validar consulta de catálogo y parámetros | `node --test tests/catalog-service.test.cjs` | Límite parametrizado, solo datos activos y precio decimal como texto | 2 tests aprobados | Aprobada (sin DB) |
| FLOW-CATALOG-001 | Flujo | Validar ruta GET `/api/v1/catalog`, cableado y Function asíncrono | `node tests/validate-static.cjs` | Ruta conectada, JS compila y manejo asíncrono correcto | PASS estático; aún no importado/reiniciado en Node-RED activo | Aprobada (estática) |
| CFG-002 | Configuración | Validar Compose incluyendo migrador | Tras finalizar configuración, ejecutar comando CFG-001 | Exit code 0 | Pendiente | Pendiente |
| MIG-001 | Persistencia | Aplicar `001_core.sql` y guardar versión/checksum | Iniciar PostgreSQL y ejecutar servicio `migrate` | Tablas/índices/roles presentes y checksum registrado | Propietario confirmó `Aplicada: 001_core.sql` | Aprobada (salida Compose) |
| MIG-003 | Persistencia | Aplicar funciones V002 | Ejecutar migrador con V002 | Funciones transaccionales y permisos presentes | V002 escrita, pendiente de ejecución | Pendiente |
| MIG-002 | Idempotencia | Repetir migrador | Ejecutar `migrate` otra vez | Informa ya aplicada; ninguna duplicación | No ejecutada | Pendiente |
| NR-001 | Integración | Salud Node-RED | `Invoke-WebRequest http://localhost:1880/healthz` | HTTP 200 JSON `ok:true` | No comprobado; el propietario informa que Node-RED está abierto | Pendiente |
| DB-001 | Integración | Salud PostgreSQL/Redis | Healthchecks Docker y consultas de conexión | Servicios saludables, roles separados | No ejecutada | Pendiente |
| APP-001 | Funcional | Recorrido de pedido y confirmación | Cliente ficticio, catálogo de prueba, webhook simulado | Pedido confirmable sin duplicarse | Lógica no implementada | Pendiente |
| SEC-001 | Seguridad | `.env` y puertos | Revisar Git/Compose/config de despliegue | Sin secretos versionados ni puertos internos expuestos | Revisión completa pendiente | Pendiente |
| REC-001 | Recuperación | Backup y restore | Crear dump ficticio y restaurarlo en DB separada | Datos/índices recuperables | Procedimiento aún no implementado | Pendiente |

La sesión de Codex no logró abrir el pipe Docker del host; no se ha afirmado ninguna prueba de contenedores en vivo. Los checks estáticos no equivalen a integración.
