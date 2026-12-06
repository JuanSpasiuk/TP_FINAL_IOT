# Registro de verificación

## 2026-12-06 — Aceptación real de catálogo continuo

| Verificación | Resultado | Alcance |
| --- | --- | --- |
| Agregar varios productos | PASS: el cliente agregó tres partidas desde el catálogo continuo. | La secuencia no contiene `MENU` entre la primera selección y el cierre. |
| Cierre del catálogo | PASS: `LISTO` avanzó a entrega y pago. | Alias soportado de `TERMINAR`. |
| Retiro y efectivo | PASS: pedido `CONFIRMED`, `STORE_PICKUP`, `CASH`, tres partidas y sin dirección de envío. | La consulta no expuso datos personales. |
| Respuestas WhatsApp | PASS: eventos procesados y respuestas aceptadas por Evolution; sin cola pendiente al verificar. | Estado de conversación regresó a `START`. |

## 2026-12-06 — Catálogo continuo para agregar productos

| Verificación | Resultado | Alcance |
| --- | --- | --- |
| Flujo de carrito | PASS en código: al ingresar una cantidad, el bot devuelve el resumen actualizado y el catálogo nuevamente. | Ya no hace falta escribir `MENU` después de cada producto. |
| Fin de selección | PASS en código: `TERMINAR` (también `FINALIZAR`/`LISTO`) pasa a entrega y pago; si el carrito está vacío, solicita elegir un producto. | El comando es insensible a mayúsculas y acentos. |
| Despliegue | PASS: Node-RED healthy y envío sigue habilitado. | Rebuild/recreate de Node-RED, sin enviar mensajes adicionales durante el despliegue. |
| Suite | PASS: 28/28; validador estático PASS (66 nodos/21 Function nodes). | La prueba real de agregar más de un producto seguido queda pendiente del próximo pedido de prueba. |

## 2026-12-06 — Aceptación real de entrega y pago por WhatsApp

| Verificación | Resultado | Alcance |
| --- | --- | --- |
| Pedido confirmado | PASS: se confirmó un pedido de la conversación de prueba. | Pedido en `CONFIRMED`; se conserva la versión cancelada previa por separado. |
| Entrega | PASS: `HOME_DELIVERY` con dirección presente. | Se consultó solo el indicador de presencia; la dirección no se leyó ni imprimió. |
| Forma de pago | PASS: `BANK_TRANSFER` (Transferencia). | Método persistido en `orders`. |
| Procesamiento y respuesta | PASS: eventos recientes `PROCESSED`; respuestas `SENT` en la ventana consultada. | `SENT` significa aceptación por Evolution. |
| Panel administrativo | El servicio de detalle incluye modalidad, método y dirección; el render usa `textContent`. | Verificación de código; no se capturó pantalla del pedido. |

## 2026-12-06 — Captura de pago y entrega en pedidos

| Verificación | Resultado | Alcance |
| --- | --- | --- |
| Migración V005 | PASS: aplicada; agrega modalidad, dirección y forma de pago, y valida que se informen antes de confirmar. | Conserva pedidos ya existentes sin asignarles valores inventados. |
| Métodos habilitados | PASS: `Efectivo` y `Transferencia` configurados en `business_settings`. | Se pueden modificar en configuración de negocio. |
| Backend conversación | PASS en sintaxis: opciones por número, normalización de dirección y persistencia mediante función SQL que verifica pedido/cliente y método admitido. | Validación unitaria de comandos y direcciones: 2/2. |
| Panel de pedidos | PASS en sintaxis: los detalles administrativos muestran método, modalidad y dirección si corresponde. | La dirección solo aparece en el detalle autenticado. |
| Suite y despliegue | PASS: 28/28; validador PASS; Node-RED `healthy`; envío saliente habilitado a pedido del propietario y 0 pendientes al validar. | El recorrido real con estos campos queda pendiente de un nuevo pedido por WhatsApp. |

## 2026-12-06 — Recepción real desde WhatsApp

| Verificación | Resultado | Alcance |
| --- | --- | --- |
| Mensajes `Menu` y `MENU` | PASS: llegaron como dos eventos `MESSAGES_UPSERT`, ambos quedaron `PROCESSED`. | Dos message IDs distintos; el normalizador de comandos es insensible a mayúsculas/minúsculas. |
| Conversación/pedido | PASS: se creó un borrador `DRAFT` para el remitente de prueba. | Conteos recientes; no se imprimieron teléfono ni texto almacenado. |
| Respuestas | 2 mensajes `PENDING` en la outbox, uno por cada evento. | Ambos son respuestas de catálogo de 637 caracteres al mismo número que inició la prueba. |
| Envío autorizado | PASS: las dos respuestas de catálogo se aceptaron por Evolution; luego se habilitó `EVOLUTION_SEND_ENABLED=true` persistentemente a pedido del propietario. | Después se observaron respuestas adicionales de los comandos de prueba; seis respuestas `SENT` en la ventana consultada y 0 mensajes `PENDING`. La marca `SENT` significa aceptado por Evolution. |
| Conversación activa | PASS: además de `MENU`, se recibieron pruebas `AYUDA`, selección y entradas de cantidad/opciones; el panel/DB conserva un borrador. | Los mensajes de prueba se hicieron desde la misma conversación; no se imprimen remitentes ni contenido completo. |

## 2026-12-06 — Instancia conectada y webhook Evolution activo

| Verificación | Resultado | Alcance |
| --- | --- | --- |
| Sesión Evolution | PASS: `gestor-pedidos` devuelve estado `open`. | No se muestran teléfono, token ni configuración privada. |
| Webhook de instancia | PASS: `enabled=true`, evento `MESSAGES_UPSERT`, URL interna `http://nodered:1880/webhook/evolution`. | Confirmado con endpoint de solo lectura de Evolution. |
| Corrección de endpoint | PASS: el script ahora usa `POST /webhook/set/{instance}`, ruta disponible en la imagen fijada v2.3.8. | El intento previo con `/event/webhook/set` devolvió 404 y no modificó la instancia. |
| Node-RED | PASS: contenedor healthy tras desplegar el cambio. | El envío saliente sigue pausado. |
| Mensaje entrante de extremo a extremo | Pendiente de recibir `MENU` desde otro número WhatsApp. | Debe confirmar evento en PostgreSQL, conversación, borrador y outbox sin envío. |

## 2026-12-06 — Emparejamiento Evolution desde el panel

| Verificación | Resultado | Alcance |
| --- | --- | --- |
| Administración de instancia | PASS: `evolution-instance-admin-service.cjs` consulta instancias, evita duplicar la que ya está conectada y solicita QR con `WHATSAPP-BAILEYS` para `EVOLUTION_INSTANCE_NAME`. | La API key queda en el contenedor y nunca se devuelve al navegador. |
| Protección del QR | PASS: nueva ruta POST restringida a OWNER/ADMIN, same-origin, sesión y `Cache-Control: no-store, private`; el QR se limpia del DOM al cerrar sesión. | No se escribe QR a disco ni a logs. |
| Pruebas del servicio | PASS: 3/3, con API Evolution simulada. | Creación, instancia ya conectada, QR inválido y error de red. |
| Suite y validador | PASS: 26/26 y 66 nodos/21 Function nodes. | `node --test tests/*.test.cjs` y `node tests/validate-static.cjs`. |
| Despliegue Node-RED | PASS: imagen reconstruida, contenedor healthy; nueva ruta comprobada con 401 sin sesión. | No crea instancia al consultar; requiere clic autenticado. |
| Teléfono real | Pendiente. | Evolution estaba saludable pero no tenía instancias; falta iniciar el pairing desde el panel y escanear el QR con un teléfono de prueba. Envío saliente continúa desactivado. |

## 2026-12-06 — Simulación aislada del webhook WhatsApp

| Verificación | Resultado | Alcance |
| --- | --- | --- |
| Mensaje entrante `MENU` simulado | PASS: el servicio normalizó número, texto, nombre, tipo y timestamp y preparó el INSERT idempotente dentro de una transacción. | Base PostgreSQL simulada en memoria; no se envió ni recibió un mensaje real. |
| Seguridad del webhook | PASS: token incorrecto (401) e instancia ajena (403) se rechazan antes de conectar la base. | Credenciales de prueba ficticias. |
| Filtrado e idempotencia | PASS: ignora mensaje propio y grupo; reconoce evento repetido sin duplicar. | Mock del resultado `ON CONFLICT DO NOTHING`. |
| Fallo de almacenamiento | PASS: ejecuta ROLLBACK y libera la conexión. | Error PostgreSQL simulado. |
| Tipos de mensaje | PASS: caption de imagen se normaliza; JID con teléfono inválido se descarta. | Prueba unitaria. |
| `node --test tests/evolution-webhook-service.test.cjs` | PASS: 5/5. | No valida conversación integrada ni el contenedor activo. |

La prueba contra el contenedor quedó pendiente: Docker Compose no pudo abrir el `.env` del proyecto por permisos del host. No se imprimió ni modificó ese archivo. Para avanzar con WhatsApp real todavía hay que comprobar el stack activo, vincular una instancia de prueba y enviar `MENU` desde un teléfono de prueba; el envío saliente sigue deshabilitado.

## 2026-12-06 — Backup cifrado y restore aislado

| Verificación | Resultado | Alcance |
| --- | --- | --- |
| Backup integral temporal | PASS: cifró PostgreSQL comercial, base Evolution, volumen de sesiones y configuración. | Frase aleatoria generada en memoria; `.env` viajó solo dentro del archivo cifrado. |
| Restauración PostgreSQL | PASS: 15 tablas comerciales y 37 tablas Evolution restauradas en DBs `gpw_restore_check_*` de prueba. | No se usaron las bases activas como destino. |
| Restauración del volumen | PASS: extracción en volumen Docker temporal y retiro al terminar. | En esta instalación Evolution tenía 0 archivos de sesión. |
| Configuración y autenticidad | PASS: GCM validó los archivos y el tar incluía `.env` y `docker-compose.yml`. | El contenido no se imprimió. |
| Limpieza | PASS: no quedaron DBs ni volúmenes temporales; cinco clientes/pedidos DEMO siguen; mensajes salientes demo = 0. | Comprobación posterior en PostgreSQL/Docker. |
| Suite y scripts | PASS: 18/18; scripts backup/restore-check y librerías pasan `node --check`; validador estático PASS. | La frase efímera no se guardó; no quedó backup persistente. |

## 2026-12-06 — Datos ficticios para métricas

| Verificación | Resultado | Alcance |
| --- | --- | --- |
| Preflight PostgreSQL | PASS: antes de la carga había 0 clientes, 0 pedidos, 0 mensajes salientes y ningún conflicto con los IDs/teléfonos de demo. | Solo conteos y conflictos; no se consultó `.env`. |
| Carga del conjunto DEMO | PASS: 5 clientes, 5 pedidos, 5 partidas; un pedido por estado, totales ARS coherentes con sus partidas. | Notas y nombres prefijados `DEMO`; no usa variantes reales. |
| Idempotencia del seed | PASS: segunda ejecución insertó 0 clientes, 0 pedidos, 0 partidas y 0 auditorías duplicadas. | IDs fijos y transacción SQL. |
| Mensajería | PASS: 0 mensajes salientes asociados a los clientes demo. | No se crearon conversaciones ni se habilitó Evolution. |
| Panel autenticado | PASS: cinco KPIs, actividad diaria y cinco sectores por estado aparecen en el período de 30 días. | Captura/DOM visual del panel local como `admin · OWNER`. |
| Script de retiro | Preparado en `scripts/remove-demo-metrics.sql`; no ejecutado. | El conjunto permanece disponible para la demostración. |

## 2026-12-06 — Dashboard autenticado y formato monetario

| Verificación | Resultado | Alcance |
| --- | --- | --- |
| Login y métricas en navegador local antes del dataset demo | PASS: sesión `admin · OWNER`; API para 30 días reportó conteos en cero, zona `America/Argentina/Cordoba`. | Baseline previa a la carga autorizada que se registra en la sección DEMO siguiente. |
| Estados vacíos de pedidos/clientes | PASS: ambos muestran 0 cargados y el mensaje sin registros. | No se insertaron datos de demostración. |
| Gráficos en período sin pedidos | PASS: línea diaria en cero y nuevo aviso explícito de que no hay pedidos en el período. | La dona queda sin sectores porque sus valores son cero; la UI lo explica. |
| Catálogo autenticado | PASS: se mantuvieron visibles los 10 productos existentes. | No se guardaron cambios ni se alteró el catálogo. |
| Precios | PASS visual: `ARS 2.900,00`; campo de edición preserva `2900.0000`. | Formato localizado solo para lectura; no cambia los datos enviados. |
| Unitarias | PASS: 15/15, incluidas dos pruebas del formateador monetario. | `node --test tests/*.test.cjs`. |
| Validador, sintaxis y diff | PASS: 63 nodos/20 Function nodes, `node --check web/assets/app.js`, `git diff --check`. | Git avisó conversión LF/CRLF, sin errores de whitespace. |

## 2026-12-06 — Visibilidad administrativa al cerrar sesión

| Verificación | Resultado | Alcance |
| --- | --- | --- |
| Revisión visual del panel con sesión expirada | PASS después del cambio CSS: solo se muestra el login; catálogo y panel administrativo ausentes en pantalla y árbol de accesibilidad. | Se validó el estado sin sesión; no se inició sesión. |
| Regresión del atributo `hidden` | PASS: el validador estático confirma la regla CSS que conserva oculta la vista administrativa. | Comprueba la protección contra la regla `.admin-view { display: grid }`. |
| Suite unitaria | PASS: 13/13 con `node --test tests/*.test.cjs`. | Cobertura de servicios; no sustituye el login integrado. |
| Validador estático | PASS: 63 nodos y 20 Function nodes. | Incluye ahora la comprobación de visibilidad del panel. |
| `node --check web/assets/app.js` y `git diff --check` | PASS; diff limpio, con avisos de conversión LF/CRLF de Git. | No se reconstruyó Node-RED porque el cambio es CSS del panel. |

No se ejecutaron suites integrales de autenticación, pagos, webhook ni conversación. Las pruebas unitarias del flujo actual de catálogo/pedidos/clientes y la validación estática sí se ejecutaron; el login visual y la integración de WhatsApp siguen pendientes.

La implementación local de métricas añadió cobertura unitaria para rangos, zona horaria, serie con días vacíos y conteo por estado. La primera ejecución falló porque el caso usaba un rango de 3 días no admitido; se corrigió a 7 días y la última suite completa pasó: 13/13. El validador estático pasó con 63 nodos y 20 Function nodes. Aún falta cargar la imagen nueva de Node-RED y comprobar el endpoint autenticado en el despliegue.

Histórico previo al login: la imagen se reconstruyó y Node-RED quedó `healthy`. `GET /api/v1/admin/metrics?days=7` sin cookie respondió 401 (`UNAUTHENTICATED`); la ejecución del servicio contra PostgreSQL 17.12 devolvió 7 filas diarias y zona `America/Argentina/Cordoba`, con conteos en cero. El recorrido autenticado y los gráficos se validaron luego; ver la sección de dashboard autenticado.

## Despliegue observado el 2026-12-06

| Verificación | Resultado | Alcance |
| --- | --- | --- |
| `docker compose ps` | Caddy, Evolution API, Node-RED, PostgreSQL 17.12 y Redis en `healthy`. | Salud de contenedores, no valida recorridos de negocio. |
| `docker compose run --rm migrate` | `001_core.sql` ya aplicada; aplicó `002_order_transactions.sql`, `003_cancel_draft.sql` y `004_payment_idempotency.sql`. | Migraciones de PostgreSQL 17.12. No se repitió el migrador para comprobar idempotencia. |
| `docker compose build nodered` | Construcción correcta después de establecer modo `755` al directorio `/opt/gestor-deps/modules`. | Imagen local contiene los módulos nuevos. |
| Arranque de Node-RED | `healthy`; logs muestran `Starting flows` y `Started flows`. | Carga de configuración/flujos; no prueba las rutas HTTP ni casos de negocio. |
| Aprovisionamiento inicial (corte anterior) | Creó `admin` con rol OWNER en `gestor_business`; una consulta posterior confirmó una fila. | En ese corte el inicio de sesión aún no se había recorrido; se completó después. |
| Clientes: unitarias | 11 pruebas totales aprobadas con `node --test tests/*.test.cjs`; cubren query segura, cursores, límites, historial, control optimista y auditoría sin PII. | No ejercitan navegador ni rutas HTTP reales. |
| Clientes: consulta en PostgreSQL | Búsqueda, edición, auditoría e historial funcionaron con cliente ficticio temporal; el registro y su auditoría se eliminaron al terminar. | Comprobación del servicio de base de datos; no validó cookies/roles del endpoint. |
| Flows y despliegue | `node tests/validate-static.cjs`: 60 nodos, 19 Function nodes, destinos completos y handlers compilables; Node-RED volvió a `healthy`. | No se hicieron peticiones HTTP funcionales ni recorrido visual con sesión. |

## Resultados históricos

| Verificación | Resultado conocido | Alcance |
| --- | --- | --- |
| Pruebas unitarias de catálogo y pedidos | Historial de trabajo registra 6 aprobadas (2 catálogo, 4 pedidos). | Corresponden a módulos anteriores; no cubren autenticación, pagos, webhook ni outbox. |
| Validación estática de flujos | PASS en un hito anterior. | Los flows cambiaron desde entonces; repetir validación antes de cerrar. |
| `docker compose config --quiet` | El propietario lo ejecutó sin salida después de entrecomillar el hash bcrypt. | Configuración anterior; no se repitió hoy. |

## Pendiente

| ID | Objetivo | Criterio de aceptación |
| --- | --- | --- |
| CFG-001 | Validar Compose actual sin revelar `.env`. | Exit code 0 sin errores de interpolación. |
| MET-001 | Pruebas de métricas y carga en Node-RED. | Suite unitaria/estática pasan, imagen healthy, consulta real responde y ruta anónima bloqueada; falta visualizar con sesión. |
| MIG-003 | Repetir el migrador. | Reconoce V001–V004 por checksum y no vuelve a aplicarlas. |
| AUTH-001 | Iniciar/cerrar sesión con el OWNER ya creado. | Cookie de sesión, revocación y permisos por rol correctos. |
| ADMIN-001 | Recorrer catálogo, pedidos y clientes desde `http://localhost:8090`. | Búsqueda e historial de clientes, cambios visibles y conflictos de versión correctos. |
| PAY-001 | Registrar y confirmar pago/reembolso ficticio; reintentar igual clave. | Idempotencia, importes precisos, reglas de saldo y RBAC correctos. |
| HOOK-001 | Simular evento Evolution válido, repetido y no autorizado. | Acepta una vez, deduplica y rechaza token/instancia incorrectos. |
| CHAT-001 | Recorrer `MENU`, selección, cantidad, `CONFIRMAR`, `CANCELAR`, `AYUDA`. | Estado y pedido correctos; mensajes propios/grupos ignorados. |
| OUTBOX-001 | Confirmar pausa y luego envío con instancia de prueba. | Backoff/lease correctos; `SENT` significa aceptado por Evolution. |
| SEC-001 | Revisar exposición, headers, logs y permisos. | Sin secretos/datos personales expuestos ni puertos internos publicados. |
| REC-001 | Crear backup cifrado y restaurarlo en un destino aislado. | Datos y constraints recuperados; procedimiento documentado. |

## 2026-12-06 — Edición de productos en el panel

| Verificación | Resultado | Alcance |
| --- | --- | --- |
| Pruebas unitarias del servicio | PASS: edición de producto/variantes, historial de precios, auditoría, conflicto de versión y validación previa a DB. | `tests/catalog-admin-service.test.cjs`; se ejecutó junto a la suite del proyecto antes de desplegar. |
| Validación estática y sintaxis | PASS: el validador confirmó el endpoint PATCH y sus controles; `node --check` pasó para el servicio y el JS del panel. | Validación anterior a la construcción de Node-RED. |
| Despliegue | PASS: Node-RED quedó `healthy` después de cargar la ruta de edición. | Imagen y flow desplegados en el Compose local. |
| Protección de ruta | PASS: un PATCH sin sesión devuelve 401. | Comprobación contra Node-RED en ejecución; no modifica datos. |
| Recorrido autenticado | Pendiente de verificar visualmente con el administrador. | El usuario puede actualizar el panel y probar el botón «Editar producto». |

## 2026-12-06 — Inventario y descuento de stock

| Verificación | Resultado | Alcance |
| --- | --- | --- |
| Sintaxis JavaScript | PASS con `node --check` para servicios de catálogo, conversación, pedidos y panel. | No se ejecutó la suite automatizada. |
| Migración V006 | PASS: se aplicó luego de verificar que V001–V005 seguían registradas con checksum válido. | Añadió el campo opcional `stock_quantity` y el ledger `inventory_movements`; las existencias actuales no se modificaron. |
| Despliegue | PASS: imagen Node-RED reconstruida; contenedor `healthy` después de recrearlo. | Caddy sirve el panel desde el directorio local montado. |
| Catálogo en ejecución | PASS: `GET /api/v1/catalog` respondió 200 con 10 productos y 10 variantes; las 10 están sin stock configurado. | Comprobación resumida sin exponer otros datos del catálogo. |
| Prueba funcional de descuento/cancelación | Pendiente. | No se creó ni confirmó un pedido de prueba; cargar primero cantidades reales desde «Editar producto». |

## 2026-12-06 — Activación del bot solo por intención

| Verificación | Resultado | Alcance |
| --- | --- | --- |
| Sintaxis | PASS con `node --check nodered/modules/conversation-service.cjs`. | No se ejecutaron suites ni se enviaron mensajes reales. |
| Cola de salida antes del reinicio | Solo se observaron estados `SENT` y `DEAD`; sin mensajes `PENDING`, `RETRY` o `LEASED`. | Conteos agregados, sin leer contenido ni destinos. |
| Despliegue | PASS: Node-RED `healthy`; `/healthz` respondió 200. | Reinicio solo de Node-RED. |
| Ejemplos de activación/ignorados | Pendiente de validar con mensajes reales desde el teléfono de prueba. | No se creó tráfico externo durante el cambio. |

El puerto del panel de esta instalación es `8090`; `8080` es el valor por defecto de Compose. No se usó PostgreSQL 19 de Windows: el motor objetivo y migrado fue PostgreSQL 17.12 en Docker. La instancia WhatsApp todavía debe vincularse y el envío saliente permanece pausado.
