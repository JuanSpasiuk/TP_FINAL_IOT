# Estado del proyecto

**Objetivo:** sistema genérico para recibir pedidos por WhatsApp, mantener catálogo y administrar pedidos desde una interfaz web.

**Motor acordado:** PostgreSQL 17.12 del servicio Docker Compose del proyecto. El PostgreSQL 19 independiente de Windows no forma parte de este despliegue.

## Trabajo implementado en el código fuente

- Infraestructura Compose con PostgreSQL, Redis, Node-RED, Evolution API y Caddy, redes segmentadas y persistencia en volúmenes.
- V001 con modelo relacional de negocio. Según la consola compartida por el propietario, V001 ya se aplicó y PostgreSQL reportó estado saludable.
- V002 con operaciones transaccionales de borrador, partida, total, confirmación y outbox.
- V003 con cancelación del propio borrador por parte del cliente.
- V004 con clave única opcional para alta idempotente de movimientos de pago.
- Servicios backend para sesión administrativa y roles, catálogo, cambios de precio, pedidos, webhook Evolution, conversación y outbox.
- Flujos Node-RED para auth, administración y webhook; panel web con login, catálogo y pedidos.
- Panel de clientes con búsqueda por nombre/teléfono, resumen de pedidos e historial paginado; OWNER/ADMIN pueden actualizar el nombre visible con control de concurrencia y auditoría sin guardar el nombre en el log.
- Panel de productos con edición de nombre, descripción y datos de variantes (nombre, SKU, unidad, precio y moneda); solo ADMIN/OWNER, con control de versiones, auditoría e historial de cambios de precio.
- Inventario opcional por variante: stock sin configurar conserva modo ilimitado; la cantidad configurada se valida al agregar y se descuenta al confirmar. Los borradores cancelados no cambian stock y cancelar un pedido confirmado devuelve únicamente lo previamente descontado.
- La conversación del bot en reposo solo abre el catálogo ante saludos, consultas de menú/productos o intención explícita de compra; ignora mensajes ajenos y mensajes sin texto. En una conversación de pedido conserva las respuestas de los pasos activos.
- Webhook configurado en fuente para validar token/instancia, aceptar eventos relevantes, normalizar mensajes y deduplicarlos.
- Panel OWNER/ADMIN ahora incluye inicio de pairing para la instancia Evolution configurada; la API key nunca sale del servidor, el QR se entrega con `no-store` y se borra al cerrar sesión.
- Procesamiento de conversación para mostrar catálogo, seleccionar producto/variante, ingresar cantidad, revisar, confirmar y cancelar.
- Administración de pagos/reembolsos con idempotencia, aprobación OWNER/ADMIN, comparaciones exactas en centavos y validación de saldo.
- API de métricas con períodos permitidos de 7/30/90 días, zona horaria de negocio, conteos de clientes/pedidos y series diarias por estado; panel con gráficos Chart.js 4.6.2 alojado localmente.
- La vista administrativa queda oculta sin sesión: se corrigió la cascada CSS que anulaba el atributo `hidden`; confirmado en el navegador con sesión expirada y cubierto por el validador estático.
- Worker de outbox con lease, reclamo seguro, envío Evolution y reintentos. El envío se encuentra deshabilitado por defecto mediante `EVOLUTION_SEND_ENABLED=false`.
- Guía de base de datos en [docs/BASE_DE_DATOS.md](docs/BASE_DE_DATOS.md).

## Estado de ejecución conocido — 2026-12-06

- Docker Compose muestra Caddy, Evolution API, Node-RED, PostgreSQL 17.12 y Redis `healthy`.
- El migrador informó `Ya aplicada: 001_core.sql` y aplicó V002, V003 y V004.
- V006 (`006_inventory_stock.sql`) se aplicó el 2026-12-06; Node-RED se reconstruyó y está `healthy`. El catálogo devuelve las 10 variantes existentes con stock `NULL` (sin seguimiento) para preservar las cantidades físicas desconocidas.
- Se desplegó el filtro de intención para iniciar conversación de WhatsApp: `node --check` pasó, Node-RED está `healthy` y `/healthz` responde 200. Aún no se validó con un mensaje real; se comprobó que no había mensajes pendientes en la outbox antes del reinicio.
- Node-RED se reconstruyó; tras corregir el permiso de recorrido de `/opt/gestor-deps/modules`, sus logs muestran `Starting flows` y `Started flows`.
- En la última actualización se reconstruyó y recreó Node-RED con la API de métricas; quedó `healthy`. Caddy, Evolution API, PostgreSQL 17.12 y Redis también estaban `healthy` en `docker compose ps`.
- En la comprobación inicial, antes de cargar el conjunto DEMO, la ruta protegida `/api/v1/admin/metrics?days=7` devolvió 401 sin cookie y la consulta directa reportó métricas en cero. Después se crearon cinco clientes y cinco pedidos demo; el resultado actual figura en `PRUEBAS.md`.
- El puerto local del panel configurado en `.env` es `8090`; el puerto Compose por defecto sigue siendo `8080`.
- La base de negocio `gestor_business` contiene una cuenta inicial OWNER con usuario `admin`; la contraseña aleatoria fue entregada al propietario y no se guardó en archivos.
- El aprovisionador admite entrada oculta por TTY y entrada estándar sin eco. Se reconstruyó la imagen Node-RED y se usó un contenedor temporal para crear la cuenta. El servicio Node-RED activo continuó saludable.
- Se desplegaron búsqueda e historial de clientes y actualización auditada del nombre (2 GET y 1 PATCH). Node-RED volvió a `healthy` y sus logs muestran `Starting flows` y `Started flows`.
- Se desplegó la edición de productos y variantes (`PATCH /api/v1/admin/products/:id`); Node-RED está `healthy` y la ruta sin sesión responde 401. La interacción visual autenticada está pendiente de un recorrido en el navegador.
- No se imprimió `.env` ni se modificó la contraseña del editor Node-RED. El teléfono de prueba ya está vinculado y el envío saliente quedó habilitado persistentemente a pedido del propietario.
- El propietario vinculó el teléfono de prueba; Evolution reporta la instancia `gestor-pedidos` en estado `open`. El webhook `MESSAGES_UPSERT` está habilitado hacia Node-RED por la red privada.
- Se procesaron mensajes reales de prueba, se creó un borrador y Evolution aceptó las respuestas automáticas. Por solicitud del propietario, `.env` ahora mantiene `EVOLUTION_SEND_ENABLED=true`; Node-RED volvió a `healthy` después de recrearse.
- V005 está aplicada: la conversación captura entrega/retiro, dirección si corresponde y método de pago. Opciones vigentes: Efectivo y Transferencia; falta verificar este nuevo recorrido con un pedido desde el teléfono.
- Gestión de clientes quedó verificada con pruebas unitarias y consulta real de PostgreSQL con registro ficticio temporal.
- Métricas: `node --test tests/*.test.cjs` aprobó 13/13; el validador estático pasó con 63 nodos/20 Function nodes; Docker reconstruyó/recreó Node-RED; endpoint protegido comprobado (401 sin sesión); servicio probado contra PostgreSQL con resultado agregado válido.
- El recorrido autenticado se completó como `admin · OWNER`. Hay cinco clientes y cinco pedidos claramente rotulados `DEMO`, creados solo para métricas y listados; el catálogo de 10 productos quedó intacto. En el período de 30 días el panel mostró 5 pedidos, 3 abiertos, 5 clientes activos y 5 nuevos; los gráficos diario y por estado se verificaron visualmente.
- Los mensajes salientes están habilitados para la instancia vinculada. Los pedidos demo no tienen mensajes salientes asociados; la outbox quedó sin pendientes en la comprobación posterior.
- El ciclo de respaldo cifrado/restauración se probó de forma aislada: 15 tablas comerciales y 37 Evolution restauradas; el volumen de sesiones de este equipo estaba vacío. No se conservó un backup permanente ni se definió la custodia de la frase.

## Pendiente para demostrar el flujo integrado

1. Iniciar sesión en `http://localhost:8090` como `admin` con la contraseña entregada al propietario y recorrer clientes e historial.
2. Cargar algunos productos de muestra; recorrer alta, cambio de precio y archivado.
3. Completar el recorrido WhatsApp desde el teléfono de prueba: selección, cantidades, revisión, confirmación y cancelación; las respuestas automáticas ya están habilitadas.
4. Revisar los pedidos y mensajes resultantes en el panel y PostgreSQL.
5. Recorrer registro/confirmación de pagos y reembolsos con datos ficticios.
6. Definir retención, implementar backup/restore y completar pruebas de integración, seguridad y restauración.

## Repositorio remoto

Se actualizó solo `README.md` de `JuanSpasiuk/TP_FINAL_IOT` anteriormente. El resto de cambios a GitHub se deja para el cierre, conforme a la instrucción del propietario. Los cambios de esta sesión siguen en el proyecto local y todavía no se subieron.
