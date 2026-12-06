# Diseño técnico preliminar del MVP

**Estado:** diseño Fase 2. Antes de crear Compose o lógica de aplicación se revisan las decisiones de consistencia y seguridad de este documento. Las reglas comerciales que el propietario todavía no definió se modelan como configuración y no se rellenan con valores comerciales ficticios.

Este archivo conserva las decisiones y el alcance objetivo definidos antes de la implementación. No es un reporte de lo que ya se ejecuta: los componentes presentes en código y los bloqueos de despliegue se describen en `ESTADO_PROYECTO.md`; el modelo materializado y las migraciones están en `docs/BASE_DE_DATOS.md`.

## 1. Alcance y límites

El MVP contempla clientes múltiples por WhatsApp, catálogo configurable, carrito persistente, pedidos, pagos registrados manualmente, consultas propias, API y panel administrativos, auditoría, idempotencia de entrada y outbox de salida. No incluye pasarela de pagos, facturación, inventario ni catálogo precargado. Se usarán datos ficticios solo en ambientes de desarrollo y estarán señalados como tales.

Configuración inicial: moneda `ARS`, zona horaria de negocio `America/Argentina/Cordoba`, ambas anulables por configuración. La fecha de entrega es `DATE`; instantes se almacenan como `timestamptz` y se convierten para presentación según la zona comercial.

## 2. Componentes y límites de confianza

```mermaid
graph LR
  WA[WhatsApp] <--> EVO[Evolution API]
  EVO -->|webhook por red interna| NR[Node-RED: webhook, máquina y API]
  NR -->|SQL con rol de negocio| PG[(PostgreSQL: datos comerciales)]
  NR -->|API autenticada| EVO
  EVO -->|rol/base separados| EPG[(PostgreSQL: datos Evolution)]
  EVO --> REDIS[(Redis: caché de Evolution)]
  B[Navegador administrador] -->|HTTPS| C[Caddy: estáticos y proxy]
  C --> NR
  NG[ngrok opcional] -. túnel temporal a Caddy solo si callback externo lo exige .-> C
```

- Compose crea redes internas; solo Caddy publica puertos. En desarrollo local el panel usa HTTPS local cuando se necesite probar cookies `Secure`; webhook de Evolution a Node-RED usa el DNS Docker interno y no necesita exponer servicios.
- Node-RED atiende API y orquesta el trabajo; PostgreSQL realiza las operaciones comerciales transaccionales. Evolution no tiene privilegios sobre las tablas comerciales. Redis no es fuente de verdad.
- La sesión del editor Node-RED y Evolution se acceden desde localhost o túnel administrativo; no forman parte del API del panel.
- En producción Caddy termina TLS. ngrok solo se configura temporalmente hacia Caddy si un proveedor necesita un callback entrante; jamás tunelar PostgreSQL, Redis ni el editor.
- Adaptador de mensajería separa las funciones comerciales de las rutas/formatos Evolution, para permitir futura evaluación de WhatsApp Business Cloud API sin rehacer pedidos.

## 3. Persistencia y modelo relacional

```mermaid
erDiagram
  CUSTOMERS ||--o{ ORDERS : places
  CUSTOMERS ||--o{ CONVERSATIONS : owns
  PRODUCTS ||--o{ VARIANTS : offers
  VARIANTS ||--o{ PRICE_HISTORY : changes
  ORDERS ||--o{ ORDER_ITEMS : contains
  VARIANTS o|--o{ ORDER_ITEMS : snapshot_source
  ORDERS ||--o{ PAYMENTS : records
  CUSTOMERS ||--o{ INBOUND_EVENTS : sends
  CONVERSATIONS ||--o{ INBOUND_EVENTS : advances
  OUTBOUND_MESSAGES }o--|| CUSTOMERS : targets
  ADMIN_USERS ||--o{ ADMIN_SESSIONS : authenticates
  ADMIN_USERS ||--o{ AUDIT_LOG : performs
```

Tablas: `customers`, `products`, `product_variants`, `price_history`, `orders`, `order_items`, `payments`, `conversations`, `inbound_events`, `outbound_messages`, `admin_users`, `admin_sessions`, `audit_log`, `business_settings`. IDs internos UUID; claves externas adecuadas; timestamps en UTC; índices por teléfono, estado/fecha, cliente y vencimiento; borrado lógico del catálogo/usuarios cuando haga falta preservar referencias.

- Teléfono normalizado E.164 con `UNIQUE` en cliente; almacenar nombre visible solo si se necesita. La identidad del pedido consultado se deriva del teléfono verificado del evento, nunca de un `order_id` sin autorización.
- Producto y variante guardan nombre/precio actuales. `price_history` es append-only, con fecha efectiva y autor/cambio. `order_items` guarda snapshots de producto, presentación, moneda, precio unitario y subtotal al confirmar; cambios posteriores del catálogo no alteran el pedido.
- `orders` usa `DRAFT`, `PENDING_CONFIRMATION`, `CONFIRMED`, `CANCELLED`, `DELIVERED`; se añade otro estado únicamente si una regla de negocio aprobada lo justifica. Datos de entrega y totales quedan en pedido.
- `order_items.quantity NUMERIC(12,3) CHECK (quantity > 0)`, moneda e importes con NUMERIC/DECIMAL. No FLOAT. Función SQL recalcula subtotal/total con regla de redondeo parametrizada; navegador solo presenta valores devueltos por API.
- Pagos son eventos inmutables: `PAYMENT`/`REFUND`, importe positivo, moneda, referencia opcional y autor. Total pagado neto es SUM(pagos)-SUM(reembolsos); saldo = total-confirmado_pagado_neto. Bajo bloqueo de pedido se valida que pago no supere saldo, salvo `allow_advance_payment`; reembolso no puede superar neto previamente pagado. Los pagos no son definitivos hasta confirmación administrativa, si esa regla se habilita.
- Conversaciones persistidas y versionadas con `customer_id`, `state`, `draft_order_id`, `context JSONB` limitado a selección temporal y `version`. El carrito tiene respaldo normalizado en pedido borrador e items, nunca solo en memoria Node-RED.
- Evento entrante único por `(provider, instance, external_event_id)`; hash de payload y estados `RECEIVED/PROCESSING/PROCESSED/FAILED`, error acotado y timestamps. No guardar payload bruto indefinidamente; conservar campos mínimos/redactados y aplicar retención configurable.
- `outbound_messages` contiene `idempotency_key UNIQUE`, destino, tipo de evento, contenido redactado/plantilla, estado `PENDING/LEASED/SENT/RETRY/DEAD`, contador, `next_attempt_at`, lock lease, ID remoto y error seguro. Un timeout del proveedor puede dejar resultado incierto: reintentos controlados y deduplicación local no equivalen a entrega exactamente una vez.
- Sesión administrativa: token aleatorio criptográfico 256-bit en cookie; solo hash almacenado en DB, vencimiento y revocación. Auditoría registra actor, acción, recurso, resultado y correlación, sin contraseña/token/código QR.

### Restricciones transaccionales

1. Endpoint de webhook valida autenticidad/forma y normaliza el mínimo; inserta el evento con conflicto idempotente.
2. Una función/operación de PostgreSQL obtiene el evento único y bloquea la conversación/orden afectada; aplica transición, guarda pedido/pago/detalle y crea outbox dentro de **la misma transacción**; marca procesado solo antes del commit de esa transacción. Si falla, rollback mantiene el evento reintentable (`FAILED`/`RECEIVED` en transacción posterior con diagnóstico saneado).
3. El worker Node-RED reclama mensajes de outbox con `FOR UPDATE SKIP LOCKED` y lease; realiza HTTP fuera de la transacción; registra éxito/fallo y programa backoff limitado. `SENT` significa aceptado por Evolution, no leído por el destinatario.
4. Confirmar de nuevo la misma versión/orden no duplica pedido, pago ni outbox: restricciones únicas + control optimista `version` + transiciones permitidas. Para mutaciones administrativas se registra `expected_version` y se responde 409 si cambió.

## 4. Máquina de estados conversacional

Estados persistidos: `START`, `MAIN_MENU`, `CATALOG`, `PICK_PRODUCT`, `PICK_VARIANT`, `ENTER_QUANTITY`, `CART`, `DELIVERY_DATE`, `NOTES`, `PAYMENT_INTENT`, `SUMMARY`, `CONFIRM`, `ORDER_CONFIRMED`, `MY_ORDERS`, `ORDER_DETAIL`, `CHANGE_REQUEST`, `CANCEL_REQUEST`, `HUMAN_HANDOFF`.

| Estado | Entrada/acción | Siguiente | Recuperación |
|---|---|---|---|
| START | texto/AYUDA | MAIN_MENU | instrucciones y repetir menú |
| MAIN_MENU | catálogo, pedido nuevo, pedidos propios, asesor | CATALOG / catálogo / MY_ORDERS / HUMAN_HANDOFF | opción inválida conserva estado |
| CATALOG | seleccionar disponible | PICK_PRODUCT | refrescar catálogo si cambió |
| PICK_PRODUCT | variante válida | PICK_VARIANT | validar activa y precio vigente |
| PICK_VARIANT | cantidad >0 y dentro de límites configurados | ENTER_QUANTITY / CART | no alterar carrito ante error |
| ENTER_QUANTITY | agregar otro / revisar | CATALOG / CART | operación idempotente por evento |
| CART | ajustar, quitar, continuar | CART / DELIVERY_DATE | volver a calcular desde DB |
| DELIVERY_DATE | fecha permitida por configuración | NOTES | interpretar fecha local con TZ negocio |
| NOTES | texto limitado u omitir | PAYMENT_INTENT | recortar tamaño, nunca comandos ejecutables |
| PAYMENT_INTENT | intención de seña/pago manual u omitir | SUMMARY | no tratar captura de texto como cobro verificado |
| SUMMARY | aceptar o corregir | CONFIRM / campos editables | mostrar importes del servidor |
| CONFIRM | confirmación explícita inequívoca | ORDER_CONFIRMED | confirmar y crear outbox atómicamente |
| ORDER_CONFIRMED | consulta/cambio/cancelación | MY_ORDERS / CHANGE_REQUEST / CANCEL_REQUEST | reglas del negocio y estado verificadas |
| MY_ORDERS | selección entre pedidos propios | ORDER_DETAIL | filtrar siempre por `customer_id` del remitente |
| CHANGE_REQUEST / CANCEL_REQUEST | solicitud | estado previo o revisión administrativa | aplicar matriz comercial; nunca sobre pedido ajeno |
| HUMAN_HANDOFF | texto/retomar | HUMAN_HANDOFF o MAIN_MENU | permitir que operador autorizado retome |

Comandos globales: `MENU`, `CANCELAR`, `AYUDA`, `VOLVER`, `ASESOR`. `CANCELAR` en borrador cancela el borrador; después de confirmar se convierte en solicitud y obedece `customer_can_cancel_until` configurable. No borrar pedidos. Cada transición tiene guardas, número máximo de opciones/texto y respuesta segura a entradas inválidas. Persistencia sobrevive reinicio.

## 5. API del panel

Base `/api/v1`; JSON UTF-8; errores `{code,message,correlationId}` sin stack. Cookie de sesión, CSRF con token sincronizado/cabecera y validación estricta Origin; no CORS abierto. Paginación `limit` default configurable, máximo 100, cursor estable. Mutaciones con `Idempotency-Key` y/o `If-Match`/version. Importes calculados en backend/SQL.

| Método y ruta | Permiso | Regla principal |
|---|---|---|
| POST `/api/v1/auth/login` | público con rate limit | bcrypt, lockout progresivo, respuesta genérica |
| GET `/api/v1/auth/session` | sesión | identidad, rol y expiración |
| POST `/api/v1/auth/logout` | sesión | revocar sesión y limpiar cookie |
| GET/POST `/api/v1/customers` | ADMIN / OWNER | búsqueda paginada; alta deduplicada E.164 |
| GET/PATCH `/api/v1/customers/{id}` | ADMIN / OWNER | campos permitidos, auditoría |
| GET/POST `/api/v1/products` | ADMIN / OWNER | producto + variantes en transacción |
| GET/PATCH `/api/v1/products/{id}` | ADMIN / OWNER | estado/precio; precio nuevo crea historial |
| GET `/api/v1/orders` | OPERATOR+ | filtros de estado/fecha/cliente, paginado |
| GET `/api/v1/orders/{id}` | OPERATOR+ | incluye snapshots, pagos netos, saldo y versión |
| POST `/api/v1/orders` | OPERATOR+ | creación administrativa idempotente, validada |
| PATCH `/api/v1/orders/{id}` | OPERATOR+ | solo estados/campos permitidos; versionado |
| POST `/api/v1/orders/{id}/cancel` | ADMIN+ | transición auditable, respeta pagos/política |
| POST `/api/v1/orders/{id}/deliver` | OPERATOR+ | marca entrega y actor/instante |
| GET/POST `/api/v1/orders/{id}/payments` | OPERATOR+ | lectura/escritura; monto/moneda/duplicado validados |
| GET `/api/v1/history` | ADMIN+ | acciones y pedidos terminados, filtros |
| GET `/api/v1/stats` | OPERATOR+ | agregados SQL reales y rango explícito |

Todos los `id` se autorizan en servidor. Cambios registran auditoría dentro de la misma transacción que el cambio de datos. No hay endpoint que permita al cliente seleccionar arbitrariamente el `customer_id` de su identidad WhatsApp. Respuestas: 400 validación, 401 sesión, 403 rol/origen, 404 inexistente/no visible, 409 versión/estado/idempotencia conflictiva, 422 regla comercial, 429 límite, 500 genérico con correlación.

## 6. Permisos

| Acción | OWNER | ADMIN | OPERATOR | READ_ONLY | Cliente WhatsApp |
|---|---:|---:|---:|---:|---:|
| gestionar usuarios/configuración | sí | parcial configurable | no | no | no |
| catálogo y precios | sí | sí | solo lectura | lectura | lectura de productos disponibles |
| ver/modificar pedidos | sí | sí | según estados habilitados | lectura | únicamente pedidos propios permitidos |
| registrar pagos/entrega | sí | sí | sí con política | no | solo solicitar/registrar intención si habilitado |
| ver auditoría/estadísticas | sí | sí | resumen | lectura limitada | no |
| gestionar su borrador/datos | no aplica | no como cliente | no como cliente | no | sí, por identidad telefónica |

Matriz final configurable por negocio; crear al menos un propietario mediante un procedimiento local seguro, sin contraseña predefinida ni usuario público de registro.

## 7. Seguridad, datos y operación

- Contraseñas con bcryptjs; secretos aleatorios por variable de entorno; archivos `.env` fuera de Git; roles distintos para `orders_app`, Evolution y administrador de migraciones.
- Validar schemas, longitudes, enum, fecha y monto en Node-RED/SQL; consultas parametrizadas. Limitar solicitudes/login y tamaño de webhook. `trusted proxy` definido para no fiarse de `X-Forwarded-For` arbitrario.
- Cookie HttpOnly, Secure, SameSite=Strict/Lax documentado; token CSRF; expiración, rotación y revocación. Secretos rotables con procedimiento.
- Caddy fija CSP, HSTS solo HTTPS, `X-Content-Type-Options`, `frame-ancestors`, `Referrer-Policy`, no server banner; proxy solo rutas explícitas. Editor Node-RED no público.
- Logs estructurados con correlation ID y message ID, sin cuerpo completo, teléfono sin máscara innecesaria, tokens, QR, cookies, sesión ni datos de pago sensibles. Logs rotados y retención configurada.
- Política pendiente para retención/exportación/eliminación de datos; respaldos cifrados fuera de host, acceso restringido, restore probado antes de llamar válido. No usar datos reales en pruebas.
- Evolution API mediante Baileys es integración no oficial; puede cambiar, desconectarse o sufrir restricciones. Validar real con cuenta de prueba si el dueño lo autoriza; el resto se desarrolla con eventos simulados.
- Sistema inicial de instancia única. Si crece, revisar workers, aislamiento, métricas y administración sin sustituir tecnologías requeridas.

## 8. Pruebas planificadas (aún no ejecutadas)

Cada caso registrará preparación, pasos, esperado, observado y estado `pendiente/aprobada/fallida`.

- **Unidad:** normalización E.164; total/subtotal/redondeo/saldo; guardas y comandos de estado; validaciones de fechas/cantidad.
- **Integración:** migraciones/constraints; transacciones PostgreSQL; conexión Node-RED y nodos SQL; healthchecks; rutas Caddy y cookies; payload Evolution simulado.
- **Funcional:** cliente de prueba, catálogo, carrito y cancelación borrador; confirmación explícita; consulta propia; cambio/cancelación autorizados; pago parcial, saldo, entrega e historial; estadísticas reales.
- **Resiliencia:** evento repetido en paralelo; commit fallido; reinicio antes/después de outbox; timeout proveedor; reintento con resultado incierto; lock/version conflictiva; recuperación de conversación y borrador.
- **Seguridad:** acceso no autenticado, rol insuficiente, fuerza bruta, CSRF/origin, pedido de otro cliente, SQL injection, sesión vencida/revocada, filtración en logs, puertos publicados y búsqueda de secretos.
- **Recuperación:** backup DB negocio/Evolution/volúmenes/config, restauración aislada y verificación de datos/colas antes de declarar validado.

Pruebas con WhatsApp real, dominio público y restore quedan etiquetadas por separado de simulaciones y requieren cuenta/dominio/autorización disponibles.

## 9. Revisión de coherencia antes de implementar

- Confirmación explícita precede a `CONFIRMED`; el borrador puede existir sin ser pedido definitivo.
- Identidad WhatsApp deriva del remitente y cada consulta propia añade filtro por cliente en SQL.
- Los cambios comerciales, evento procesado y respuesta outbox se escriben en la misma transacción; el HTTP a Evolution ocurre fuera y tiene recuperación explícita.
- Saldo se deriva de importes NUMERIC y pagos bajo bloqueo; catálogo nuevo no cambia snapshots históricos.
- Conversación y pedidos tienen fuente de persistencia PostgreSQL, no contextos volátiles.
- Roles, secretos y bases de Evolution/negocio están separados; servicios internos sin exposición pública directa.

**Resultado:** diseño consistente para iniciar la Fase 3 después de fijar versiones verificadas y revisar el presupuesto de memoria. No se ha desplegado ni ejecutado ningún servicio del producto.
