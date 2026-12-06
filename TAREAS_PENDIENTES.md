# Tareas pendientes

## Prioridad inmediata — cerrar infraestructura y persistencia

- [x] Revisar la referencia y registrar licencias, patrones y brechas.
- [x] Diseñar arquitectura, datos, estados de conversación, contratos API y permisos.
- [x] Preparar Compose con redes segmentadas, puertos mínimos, volúmenes, healthchecks y versiones fijadas.
- [x] Preparar setup local que genera secretos aleatorios y hash bcrypt sin guardar contraseña en claro.
- [x] Crear esquema SQL inicial para clientes, catálogo, pedidos, pagos, conversaciones, eventos, outbox, sesiones, admins, configuración y auditoría.
- [x] Crear ejecutor de migraciones con transacción y control SHA-256 por versión.
- [x] Crear workspace y ajustes/recomendaciones para Visual Studio Code.
- [x] Parsear PowerShell del setup y validar lockfile, YAML y Compose después de los últimos cambios.
- [x] Construir imagen Node-RED 5.0.10-24 desde el host del propietario; `npm ci` terminó.
- [x] Corregir compatibilidad PowerShell/.NET en RNG y quoting de Node; setup terminó y `.env` está protegido localmente.
- [x] Arrancar PostgreSQL/Redis y aplicar migración 001; queda verificación SQL de tablas/roles e idempotencia.
- [x] Iniciar Node-RED y Evolution API (healthchecks saludables) y Caddy.
- [x] Validar editor/healthcheck de Node-RED mediante Compose; no se compartieron credenciales de acceso.
- [ ] Comprobar memoria consumida con todos los servicios y definir ngrok solo si se necesita callback externo.

## Persistencia / reglas

- [x] Preparar en V002 operaciones SQL transaccionales para cliente/borrador, partidas, recálculo monetario y confirmación con outbox (pendiente aplicar migración).
- [x] Añadir módulo Node de pedidos con SQL parametrizado y validaciones, con pruebas unitarias.
- [x] Implementar consulta pública GET `/api/v1/catalog` con límite estricto y precios decimales como texto.
- [x] Probar servicios de catálogo y pedidos: 6 pruebas unitarias aprobadas.
- [ ] Aplicar V002 y comprobar repetición idempotente del migrador.
- [ ] Reconstruir Node-RED y probar catálogo y pedidos contra PostgreSQL real.
- [ ] Crear funciones idempotentes para recibir eventos y procesamiento de conversación dentro de transacción.
- [ ] Crear worker outbox con reclamo `SKIP LOCKED`, lease, backoff y clasificación de errores.
- [ ] Terminar reglas de transición y matriz de permisos, con configuración comercial explícita.
- [ ] Asegurar que totales, pagos y saldos solo se calculen en servidor/SQL.
- [ ] Definir retención de eventos, auditoría, clientes y mensajes.

## API, Node-RED y WhatsApp

- [ ] Implementar login bcrypt, rate limit, cookie HttpOnly, CSRF, caducidad, revocación y autorización por rol.
- [ ] Implementar endpoints versionados y consultas parametrizadas con paginación/límites.
- [ ] Implementar webhook autenticado con payload real Evolution v2.3.8, normalización, deduplicación y registro seguro.
- [ ] Implementar estados de conversación persistentes, comandos globales y respuestas mediante outbox.
- [ ] Comprobar conexión de Evolution API con una cuenta de prueba solo cuando el propietario decida vincularla.
- [ ] Decidir exposición temporal de webhook con ngrok si se requiere; jamás exponer servicios internos.

## Panel, pruebas y entrega

- [ ] Implementar HTML/CSS/JS responsive con login, pedidos, clientes, catálogo, pagos, historial y estadísticas reales.
- [ ] Añadir Chart.js solo cuando existan endpoints de métricas reales.
- [ ] Registrar pruebas pendientes y observadas en `PRUEBAS.md`; incluir unidad, integración, funcional, resiliencia, seguridad y restore.
- [ ] Preparar backup cifrado y restore verificable; no considerar válido un backup sin restauración probada.
- [ ] Completar documentación técnica, de instalación, operación, WhatsApp, seguridad y recuperación.
- [ ] Revisar digests de imágenes, licencias y alertas de seguridad antes de despliegue.
- [ ] Ejecutar criterios de aceptación del prompt en un entorno disponible y registrar limitaciones reales.

## Entorno

- [ ] Medir RAM disponible de Windows; Docker tiene 3.451 GiB asignados.
- [ ] La sesión automatizada tuvo denegación de permisos al pipe Docker/WSL; aprovechar consola de propietario para operaciones Docker necesarias.
