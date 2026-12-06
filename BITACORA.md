# Bitácora

## 2026-12-06 — Carrito continuo probado en WhatsApp

- El propietario agregó tres productos en una sola conversación sin reescribir `MENU` entre selecciones y envió `LISTO` para finalizar el catálogo.
- El pedido terminó `CONFIRMED`, `STORE_PICKUP`, pago `CASH`, tres partidas y sin dirección; se validó la secuencia con entradas sensibles redactadas.
- La conversación regresó a `START`, los eventos se procesaron y Evolution aceptó las respuestas. Esto valida el flujo nuevo de extremo a extremo.

## 2026-12-06 — Selección continua de productos

- El propietario eligió el modo catálogo continuo. Después de cada cantidad, el bot conserva el borrador, muestra resumen y vuelve a listar productos sin exigir `MENU`.
- `TERMINAR` (con alias `FINALIZAR` y `LISTO`) sale del catálogo y lleva a la pregunta de entrega; si el carrito está vacío, no permite avanzar.
- Node-RED se reconstruyó y quedó healthy; envío automático permanece habilitado. Suite 28/28 y validador estático PASS. Pendiente confirmar por WhatsApp que se agregan productos consecutivos y que `TERMINAR` avanza al paso esperado.

## 2026-12-06 — Aceptación real de entrega a domicilio

- El propietario recorrió el flujo nuevo por WhatsApp. La consulta de PostgreSQL confirma un pedido `CONFIRMED`, `HOME_DELIVERY`, método `BANK_TRANSFER` y dirección presente.
- No se leyó ni expuso el texto de la dirección. La conversación quedó en `START`; el borrador previo cancelado permanece separado.
- Los eventos recientes quedaron `PROCESSED` y las respuestas de Evolution `SENT`. El retiro en tienda/efectivo todavía necesita una prueba dedicada.

## 2026-12-06 — Pago y modalidad de entrega en la conversación

- A pedido del propietario, se agregó V005 con modalidad `HOME_DELIVERY`/`STORE_PICKUP`, dirección de envío y método de pago; la función SQL valida pertenencia del pedido, configuración aceptada y dirección obligatoria para envío antes de confirmar.
- `business_settings.payment_methods` quedó inicializado con Efectivo y Transferencia, que son los métodos informados por el propietario.
- El bot ahora pregunta entrega/retiro, pide dirección solo para envío, pregunta forma de pago y devuelve el resumen antes de aceptar `CONFIRMAR`. El panel de detalle muestra los datos.
- Migración aplicada en PostgreSQL y Node-RED reconstruido; servicio healthy. Suite 28/28, validador PASS (66 nodos/21 handlers). Falta probar el nuevo recorrido desde WhatsApp con otro pedido.

## 2026-12-06 — Primeros mensajes reales procesados

- Llegaron `Menu` y `MENU` por el webhook; PostgreSQL muestra dos `MESSAGES_UPSERT` `PROCESSED`.
- Se creó un borrador `DRAFT` y quedaron dos respuestas `PENDING`; la outbox global tenía solo esas dos pendientes. `EVOLUTION_SEND_ENABLED=false` fue confirmado dentro de Node-RED.
- No se habilitó todavía el envío: hace falta autorización explícita para entregar ambas respuestas de prueba al número que inició la conversación. Sin salida, se pueden seguir probando recepción y estado interno, pero el teléfono no ve el catálogo.

## 2026-12-06 — Primer teléfono vinculado

- El propietario escaneó el QR de la instancia `gestor-pedidos`; Evolution informa `connectionState=open`.
- La primera ejecución del configurador devolvió 404. Se compararon los endpoints GET de lectura y se corrigió el script desde `/event/webhook/set` a `/webhook/set`, que corresponde a la API que responde en esta imagen Evolution v2.3.8.
- Se reconstruyó la imagen Node-RED y se ejecutó el configurador: `MESSAGES_UPSERT` quedó habilitado hacia `http://nodered:1880/webhook/evolution`, con header secreto interno. Se verificó la configuración vía GET sin imprimir el header.
- Aún falta un mensaje entrante real desde un segundo número para confirmar la cola, conversación, borrador y respuesta en outbox. Envío externo sigue deshabilitado.

## 2026-12-06 — Emparejamiento seguro desde el panel

- Evolution no tenía instancias. Se añadió `evolution-instance-admin-service.cjs` y una ruta POST OWNER/ADMIN con validación same-origin para crear o reconectar la instancia configurada usando `WHATSAPP-BAILEYS`.
- Se agregó la tarjeta de emparejamiento al panel. La API key permanece en Node-RED; la ruta evita cachear la respuesta QR y el cliente la quita del DOM al cerrar sesión.
- Se reconstruyó y recreó Node-RED. El contenedor quedó `healthy`; el endpoint sin sesión respondió 401. Pruebas completas: 26/26; validador: 66 nodos/21 Function nodes.
- No se inició el pairing ni se mostró el QR porque el navegador local devolvió `Debugger unattached`; falta el escaneo manual del teléfono de prueba. Envío saliente sigue apagado.

## 2026-12-06 — Preparación para pruebas reales con Evolution

- Se revisó el configurador de webhook, el flujo de Node-RED y la configuración Compose. Evolution API está fijada en `v2.3.8`; el webhook apunta por la red interna a `/webhook/evolution` y recibe `MESSAGES_UPSERT` sin exponer Node-RED.
- Se añadieron cinco pruebas aisladas del servicio webhook para aceptación de `MENU`, autenticación, instancia, deduplicación, filtrado y rollback. Suite completa: 23/23; validador estático PASS (63 nodos/20 Function nodes).
- El registro de pruebas y las tareas pendientes ahora separan la simulación aprobada de la integración real aún no comprobada.
- No se pudo ejecutar `docker compose ps`: Docker informó acceso denegado al `.env`. No se leyó ni modificó ese archivo. `EVOLUTION_SEND_ENABLED` permanece configurado como falso; falta verificar el stack, vincular un teléfono de prueba y observar eventos reales.

## 2026-12-06 — Backup cifrado y recuperación aislada

- Se añadieron `scripts/backup.cjs` y `scripts/restore-check.cjs`, con cifrado AES-256-GCM, clave scrypt, frase oculta por TTY, hashes del manifiesto y un tar cifrado que incluye `.env` sin imprimir su contenido.
- El backup cubre `gestor_business`, `evolution`, el volumen de sesiones y la configuración requerida; excluye `node_modules` y cachés. Los artefactos de respaldo viven en `backups/`, ignorado por Git.
- Una primera prueba integral detectó que `nodered/data/node_modules` impedía crear el tar; el archivo de configuración se acotó a los datos/settings/package files necesarios.
- La segunda prueba integral completó: backup temporal cifrado, restauración de `gestor_business` (15 tablas) y `evolution` (37 tablas) en bases temporales, y restore del volumen Evolution en un volumen temporal (0 archivos en este entorno). El tar de configuración también se validó.
- La frase se generó aleatoriamente dentro del proceso de prueba y no se mostró ni conservó. El backup temporal, los archivos descifrados, las bases y el volumen de prueba se eliminaron al finalizar.
- Verificación posterior: no quedaron nombres `gpw_restore_check_*` ni `gestor_restore_check_*`; los 5 clientes y 5 pedidos DEMO siguen intactos y continúan con 0 mensajes salientes.
- Suite actual: 18/18; validador estático, sintaxis de scripts y `git diff --check` PASS.

## 2026-12-06 — Conjunto ficticio de métricas

- A pedido del propietario se agregó un dataset pequeño y claramente marcado para que los gráficos del dashboard no queden vacíos: cinco clientes, cinco pedidos (uno por estado) y cinco partidas ficticias.
- Los pedidos usan artículos snapshot `Artículo DEMO`, notas `DEMO: Métricas` y clientes `DEMO · Métricas`; no tocan el catálogo existente. Los teléfonos de prueba no se utilizaron para contactar a nadie.
- El script `scripts/seed-demo-metrics.sql` usa IDs fijos, transacción y controles de colisión; se ejecutó dos veces y la segunda no duplicó filas. `scripts/remove-demo-metrics.sql` permite retirar el dataset por IDs/etiquetas y quedó sin ejecutar.
- Verificación PostgreSQL: 5 clientes, 5 pedidos, 5 partidas; todos los estados presentes y 0 mensajes salientes demo. El envío Evolution continúa deshabilitado.
- Verificación visual como OWNER: período 30 días, 5 pedidos, 3 abiertos, 5 clientes activos/nuevos; la línea diaria y el gráfico por estados muestran los cinco registros. Catálogo existente: 10 productos, sin cambios.
- Guía, estado, tareas y pruebas se actualizaron con cómo sembrar y retirar los datos y con sus límites.

## 2026-12-06 — Recorrido autenticado de métricas y catálogo

- El propietario completó el login; el panel identificó la sesión como `admin · OWNER`.
- Se recorrieron métricas, pedidos, clientes y catálogo. Para los últimos 30 días, PostgreSQL devolvió 0 pedidos, 0 pedidos abiertos, 0 clientes activos y 0 clientes nuevos, en `America/Argentina/Cordoba`; los listados de pedidos/clientes mostraron su estado vacío.
- Se observó que el gráfico de estados no dibuja sectores cuando todos los conteos son cero. El panel ahora informa explícitamente “No hay pedidos en este período”. Verificado en navegador.
- Se normalizó la visualización de importes con `Intl.NumberFormat` (`es-AR`, código de moneda) para catálogo, pedidos e historial/pagos. La prueba visual mostró `ARS 2.900,00`; el campo de edición conserva el valor decimal original (`2900.0000`) y no se modificaron precios.
- Se añadieron dos pruebas unitarias del formateador. Resultado: `node --test tests/*.test.cjs` 15/15; validador estático PASS (63 nodos/20 Function nodes); sintaxis JS y `git diff --check` PASS.
- No se crearon clientes, pedidos ni datos de catálogo. El catálogo tenía 10 productos antes y después de la recarga.

## 2026-12-06 — Protección de la vista administrativa

- Al revisar el panel local con sesión expirada se observó que el catálogo seguía visible, aunque `#admin-view` tenía el atributo `hidden`.
- Causa: `.admin-view { display: grid }` en la hoja de estilos de autor anulaba el `display:none` predeterminado del navegador para `[hidden]`.
- Se añadió `[hidden] { display: none !important; }` y una aserción de regresión en `tests/validate-static.cjs`.
- Verificación visual después de recargar `http://localhost:8090`: solo aparecen el formulario de login y el pie de página; la vista administrativa y el catálogo ya no aparecen en pantalla ni en el árbol de accesibilidad.
- El recorrido autenticado de métricas permanece pendiente; no se ingresaron ni enviaron credenciales.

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

## 2026-12-05 — Administración, webhook y procesamiento de mensajes (pendiente reconstruir)

- Se añadieron servicios y rutas de login/sesión, alta y mantenimiento de catálogo, lista/detalle/estados de pedidos, además de un panel web en español.
- Se añadió V003 para que un cliente cancele únicamente su propio borrador; V002 contiene las operaciones de carrito y confirmación. V002 y V003 todavía requieren aplicación en PostgreSQL 17.12 de Docker.
- Se añadió webhook Evolution v2.3.8, validación de token/instancia, deduplicación y normalización de eventos `MESSAGES_UPSERT`.
- Se añadió `conversation-service.cjs` con catálogo, selección, cantidades, revisión, confirmación, cancelación y respuestas idempotentes en outbox. Se corrigió su llamada a `get_or_create_customer_draft` para enviar el teléfono como exige la firma SQL.
- Se añadió worker de outbox con reclamo `SKIP LOCKED`, lease, envío Evolution, límite de intentos y backoff. `EVOLUTION_SEND_ENABLED` queda en `false` por defecto.
- Se añadieron flows Node-RED para eventos entrantes y envío de outbox, y los módulos se incluyeron en la imagen construida.
- Documentación local reescrita para describir el estado fuente, el procedimiento de PostgreSQL 17.12 y las verificaciones pendientes. `PRUEBAS.md` conserva resultados anteriores como históricos.
- No se ejecutaron pruebas ni validaciones automáticas tras estos cambios. El acceso al pipe Docker fue denegado en esta sesión; no se leyó ni modificó `.env`, ni se cambió contraseña alguna.
- No se actualizó GitHub; las modificaciones remotas quedan para el cierre, conforme a la instrucción del propietario.

## 2026-12-05 — Registro administrativo de pagos (pendiente desplegar)

- Añadida migración V004 para clave de idempotencia única opcional en `payments`.
- Añadido `payment-admin-service.cjs` para crear pagos/reembolsos pendientes, confirmarlos o rechazarlos con auditoría y control de saldos/moneda/estado.
- Los importes se comparan como centavos `BigInt` en Node y NUMERIC en PostgreSQL, sin depender de precisión binaria de `Number`.
- Añadidas rutas protegidas por rol y controles al detalle de pedidos para registrar movimientos; solo OWNER/ADMIN puede crear reembolsos o aprobar/rechazar.
- V004 y la nueva imagen Node-RED requieren despliegue. No se ejecutaron pruebas ni validaciones automáticas por decisión de no verificar sin solicitud y por falta de acceso al pipe Docker.

## 2026-12-06 — Migraciones y recuperación del despliegue

- Con acceso a Docker Desktop, `docker compose ps` confirmó PostgreSQL 17.12, Redis, Node-RED, Evolution API y Caddy saludables. El puerto local del panel es `8090`.
- `docker compose run --rm migrate` informó V001 ya aplicada y aplicó V002, V003 y V004.
- Primera recreación de Node-RED mostró `MODULE_NOT_FOUND` para `/opt/gestor-deps/modules/order-service.cjs`. La inspección reveló que el directorio `modules` quedó en modo `644`, sin permiso de recorrido.
- Se corrigió el Dockerfile para crear el directorio con modo `755`, reconstruir la imagen y recrear solo Node-RED. El contenedor volvió a `healthy`; logs muestran `Starting flows` y `Started flows`.
- Se actualizaron README, estado, runbook, continuidad y guía de demostración con las migraciones aplicadas, el puerto `8090` y el punto de continuación.
- No se cambió ni mostró `.env` o contraseñas. No se ejecutaron pruebas funcionales; siguen pendientes OWNER/panel, WhatsApp de prueba y recorrido completo.
- El intento de provisionar OWNER devolvió un error genérico. Una consulta de solo lectura indicó `admin_users` vacío. Se corrigió el script para usar `node:readline/promises`; queda pendiente reconstruir y recrear Node-RED y repetir el comando en terminal interactiva (`-it`). No se creó ninguna cuenta ni contraseña.

## 2026-12-06 — Aprovisionamiento del OWNER

- La primera consulta de verificación usó por error la base técnica `postgres`; al consultar `gestor_business` se confirmó la presencia de `public.admin_users` y que aún no tenía filas.
- El aprovisionador requería TTY para ocultar la contraseña y Docker no aceptó el TTY desde la sesión de comandos. Se añadió compatibilidad con entrada estándar no interactiva; limita el tamaño y exige exactamente tres líneas. El flujo TTY original sigue ocultando la contraseña.
- Se reconstruyó la imagen `gestor-pedidos-nodered:5.0.10-24`. Una ejecución temporal de Compose generó una contraseña aleatoria en memoria, la envió por stdin sin eco y creó `admin` con rol OWNER.
- La consulta posterior devolvió exactamente una cuenta, `admin`; `docker compose ps` confirmó que Caddy, Evolution API, Node-RED, PostgreSQL 17.12 y Redis siguen saludables.
- La contraseña se entregó al propietario en el chat y no se escribió en archivos. No se mostró/modificó `.env` ni se cambió la contraseña del editor Node-RED.
- Sigue pendiente iniciar sesión desde el navegador y recorrer el panel. No se ejecutaron suites ni pruebas funcionales. GitHub permanece sin cambios adicionales.

## 2026-12-06 — Gestión de clientes en el panel

- Se añadió `nodered/modules/customer-admin-service.cjs` con búsqueda por nombre/teléfono, paginación por cursor y resumen de pedidos; el detalle devuelve el historial paginado con estado, total, partidas y pago neto.
- Se agregaron las rutas `GET /api/v1/admin/customers` y `GET /api/v1/admin/customers/:id/orders`, protegidas por sesión/rol `READ_ONLY`, y `PATCH /api/v1/admin/customers/:id`, limitado a OWNER/ADMIN, mismo origen y JSON.
- La edición solo cambia `display_name`, compara el nombre esperado para evitar sobrescrituras y escribe `CUSTOMER_NAME_UPDATED` en auditoría sin incluir valores personales.
- Se conectó el módulo a `settings.js` y Dockerfile. El panel ahora muestra clientes, búsqueda, historial y páginas adicionales; también limpia esos datos del DOM al cerrar la sesión.
- `node --check` pasó para el nuevo servicio, `settings.js` y `web/assets/app.js`. Se comprobó que `flows.json` parsea, tiene 57 nodos y no contiene wires hacia nodos inexistentes.
- Se reconstruyó la imagen y recreó Node-RED; quedó `healthy` y sus logs registran inicio y carga de flows. Los cinco servicios continúan saludables.
- `node --test tests/*.test.cjs`: 11 aprobadas; `node tests/validate-static.cjs`: PASS con 60 nodos/19 handlers. Una comprobación contra PostgreSQL validó búsqueda, edición, auditoría e historial con registro ficticio temporal y lo eliminó al final.
- No se ejecutaron peticiones HTTP autenticadas ni recorrido visual. El inicio de sesión sigue pendiente; GitHub no se modificó.

## 2026-12-06 — Métricas administrativas (en curso)

- Se incorporó `metrics-admin-service.cjs`: rangos permitidos 7/30/90, días sin actividad completados en cero, zona horaria desde `business_settings`, conteos de pedidos/clientes y pedidos diarios agrupados por estado. No se suman importes porque aún no hay una definición comercial única para ingresos/pagos.
- Se añadió `GET /api/v1/admin/metrics`, protegido por sesión y rol `READ_ONLY`, y se conectó el módulo en `settings.js`/Dockerfile.
- Se descargó Chart.js 4.6.2 para servirlo localmente (`web/assets/chart.umd.min.js` y `chart-LICENSE.md`); se guardó el SHA-256 del bundle en el registro de verificación.
- Se añadió al panel selector 7/30/90, cuatro indicadores, gráfico diario y gráfico por estado; se limpian instancias de Chart.js al cerrar sesión.
- La primera prueba reveló un dato de prueba inválido (3 días frente al contrato 7/30/90); se actualizó a siete días. Suite completa: 13/13 aprobadas; validador estático: PASS con 63 nodos/20 Function nodes.
- Se reconstruyó la imagen `gestor-pedidos-nodered:5.0.10-24` y recreó Node-RED; los cinco contenedores quedaron `healthy`. La ruta de métricas sin sesión contestó 401. Una ejecución del servicio contra la base real informó siete fechas y zona `America/Argentina/Cordoba`; conteos cero confirman que aún no hay datos de demostración.
- Sigue pendiente iniciar sesión en el panel para comprobar el render de Chart.js, además de cargar catálogo/datos ficticios y completar el recorrido integrado.

## 2026-12-06 — Edición de productos y variantes

- Se agregó `updateProduct` en `catalog-admin-service.cjs` para modificar nombre y descripción del producto, además de nombre, SKU, unidad, precio y moneda de sus variantes.
- El guardado usa control optimista de versión dentro de una transacción; si hay un cambio concurrente, devuelve conflicto y no pisa la modificación previa. Los cambios de precio crean historial y la operación registra auditoría sin duplicar datos sensibles.
- El panel incorpora «Editar producto» y permite cancelar o guardar el formulario. Los errores de validación/conflicto se muestran al administrador y, tras guardar, se vuelve a cargar el catálogo.
- Se añadió `PATCH /api/v1/admin/products/:id`, limitado a sesión autenticada con rol ADMIN/OWNER, origen permitido y JSON.
- Suite unitaria, validador estático y comprobaciones de sintaxis pasaron antes de construir. Tras el despliegue, Node-RED quedó `healthy` y una solicitud sin sesión recibió 401.
- Falta el recorrido visual autenticado para confirmar la interacción del formulario en el navegador.

## 2026-12-06 — Control de inventario por variante

- Se agregó V006 con `product_variants.stock_quantity` nullable y ledger `inventory_movements`. `NULL` conserva el modo sin control; stock existente no se inventa ni se inicializa a cero.
- La edición/alta de producto acepta cantidades no negativas con hasta tres decimales; el catálogo administrativo presenta el valor y guarda ajustes en el ledger.
- El catálogo de WhatsApp muestra cantidades configuradas y omite variantes con stock cero. Al agregar una cantidad se valida el disponible actual; la confirmación vuelve a validar con bloqueo ordenado de variantes y descuenta todo dentro de la transacción del pedido.
- Si no alcanza el stock, la confirmación falla completa: el borrador sigue sin confirmar y no queda ningún descuento parcial. Los handlers de WhatsApp usan savepoints para poder responder al error de inventario sin dejar la transacción abortada.
- Cancelar un borrador no genera movimiento. Si se cancela desde administración un pedido confirmado, se restituyen una sola vez únicamente las unidades que tengan un movimiento previo de descuento; un pedido ya cancelado no vuelve a alterar cantidades.
- Se reconstruyó Node-RED, se aplicó V006 con migrador (V001–V005 reconocidas por checksum) y el servicio volvió a `healthy`. `GET /api/v1/catalog` devolvió 200: 10 productos/variantes y stock sin configurar en todas.
- Pasó `node --check` para los JavaScript modificados. No se ejecutaron suites ni un pedido real de prueba; queda cargar existencias físicas y recorrer confirmación/cancelación con productos controlados.

## 2026-12-06 — Respuestas por intención de compra

- El bot ya no muestra el catálogo por cualquier mensaje cuando está en reposo. Ahora inicia ante saludos (“hola”, “buenas”), comandos de catálogo (`MENU`, catálogo, carta), preguntas como “¿qué tienen?” y frases explícitas de pedido/compra.
- Mensajes ajenos a esos temas y contenido sin texto se marcan procesados sin responder mientras no haya conversación activa. Durante un pedido siguen funcionando las respuestas de selección, cantidades, entrega y pago; se conservan los comandos explícitos `MENU`, `AYUDA`, `ASESOR` y `CANCELAR`.
- Se reconstruyó y recreó Node-RED. Quedó `healthy` y `/healthz` respondió 200. Antes del reinicio la cola saliente solo tenía estados `SENT` y `DEAD`; no había envíos pendientes.
- `node --check` pasó. No se mandaron mensajes de prueba; falta validar con el teléfono que un mensaje ajeno se ignore y que los ejemplos de compra abran el catálogo.
