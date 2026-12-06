# Base de datos del sistema

## Motor elegido

El proyecto usa **PostgreSQL 17.12 en Docker Compose**. El servicio de negocio construye la imagen `gestor-pedidos-postgres:17.12-alpine`; no depende del PostgreSQL 19 independiente de Windows. Los datos viven en el volumen `postgres_data`, que no debe eliminarse para resolver problemas del contenedor.

Compose separa los datos del negocio de los datos de Evolution API. Node-RED se conecta como `business_app`; el migrador usa `business_migrator` y cambia temporalmente a `business_owner` para aplicar DDL. Evolution API utiliza su propia base `evolution` y el usuario `evolution_app`.

## Modelo relacional

```mermaid
erDiagram
    CUSTOMERS ||--o{ ORDERS : realiza
    CUSTOMERS ||--|| CONVERSATIONS : mantiene
    ORDERS ||--|{ ORDER_ITEMS : contiene
    PRODUCT_VARIANTS ||--o{ ORDER_ITEMS : referencia
    PRODUCTS ||--|{ PRODUCT_VARIANTS : ofrece
    PRODUCT_VARIANTS ||--o{ PRICE_HISTORY : registra
    PRODUCT_VARIANTS ||--o{ INVENTORY_MOVEMENTS : mueve
    ORDERS ||--o{ INVENTORY_MOVEMENTS : origina
    ORDERS ||--o{ PAYMENTS : recibe
    CUSTOMERS ||--o{ INBOUND_EVENTS : origina
    CUSTOMERS ||--o{ OUTBOUND_MESSAGES : recibe
    ADMIN_USERS ||--o{ ADMIN_SESSIONS : inicia
    ADMIN_USERS ||--o{ AUDIT_LOG : ejecuta
```

| Grupo | Tablas | Propósito |
| --- | --- | --- |
| Acceso y configuración | `admin_users`, `admin_sessions`, `business_settings` | Roles, sesiones revocables y parámetros del negocio. |
| Catálogo e inventario | `products`, `product_variants`, `price_history`, `inventory_movements` | Productos archivables, variantes con precio y stock opcional, historial de precios y movimientos trazables. |
| Pedidos | `customers`, `orders`, `order_items`, `payments` | Cliente por teléfono E.164, estado/versión, partidas con snapshots, método de pago y modalidad/dirección de entrega. |
| Mensajería | `conversations`, `inbound_events`, `outbound_messages` | Estado conversacional, recepción deduplicada y cola de envíos idempotente. |
| Auditoría | `audit_log` | Actor, acción, recurso y detalles no secretos de los cambios administrativos. |

Los identificadores son UUID. Las cantidades y los importes se guardan con precisión decimal; el backend devuelve importes como texto para evitar redondeos de punto flotante en JavaScript. Los teléfonos usan E.164. El índice parcial de pedidos impide más de un borrador abierto por cliente. Los snapshots de las partidas conservan el nombre y el precio usado aunque el catálogo cambie después.

## Migraciones versionadas

| Archivo | Contenido | Estado conocido |
| --- | --- | --- |
| `001_core.sql` | Tablas, restricciones e índices del modelo central; roles de aplicación definidos por el bootstrap de PostgreSQL. | El propietario informó que Docker aplicó V001. |
| `002_order_transactions.sql` | Crear/obtener borrador, agregar variante y confirmar pedido, con inserción de confirmación en outbox dentro de la transacción. | Aplicada en PostgreSQL 17.12 el 2026-12-06. |
| `003_cancel_draft.sql` | Cancelar únicamente borradores del cliente dueño del pedido. | Aplicada en PostgreSQL 17.12 el 2026-12-06. |
| `004_payment_idempotency.sql` | Clave única opcional para evitar movimientos de pago duplicados al reintentar solicitudes del panel. | Aplicada en PostgreSQL 17.12 el 2026-12-06. |
| `005_order_fulfillment_payment.sql` | Campos de entrega y pago, métodos configurables y funciones que guardan/validan los datos antes de confirmar. | Aplicada en PostgreSQL 17.12 el 2026-12-06. |
| `006_inventory_stock.sql` | Stock opcional por variante, historial de ajustes, descuento atómico al confirmar y devolución del descuento si se cancela un pedido confirmado. | Aplicada en PostgreSQL 17.12 el 2026-12-06. |

El ejecutor `nodered/scripts/migrate.cjs` aplica cada archivo en una transacción, registra versión y checksum, y rechaza cambios sobre una migración previamente aplicada. Para agregar cambios de esquema, crea un nuevo archivo numerado; no reescribas migraciones ya aplicadas.

## Reglas transaccionales

- `get_or_create_customer_draft` busca el cliente por su teléfono, asegura una conversación y devuelve su pedido abierto o crea uno nuevo.
- `add_variant_to_draft` bloquea el pedido y la variante, valida propiedad/estado y que la cantidad solicitada no supere el stock configurado, actualiza cantidades y totales y aumenta `version`.
- `set_customer_order_fulfillment` valida que el pedido pertenezca al cliente, exige dirección para envío, elimina dirección para retiro y verifica el método en `business_settings.payment_methods`.
- `confirm_draft_order` verifica que el borrador tenga partidas, que la versión esperada coincida y que alcance el stock; descuenta todas las variantes controladas y confirma dentro de una transacción. Si un artículo no alcanza, no se confirma ni se descuenta ninguna partida.
- `cancel_customer_draft` verifica que el cliente sea dueño y solo cancela pedidos abiertos.
- El stock `NULL` significa sin seguimiento (mantiene el comportamiento previo); `0` significa agotado. Cancelar un borrador no mueve stock. Cancelar desde el panel un pedido confirmado devuelve una sola vez las cantidades que se habían descontado.
- El panel registra pagos/reembolsos pendientes con clave de idempotencia; un rol administrativo confirma o rechaza. Se impiden movimientos en pedidos no pagables, monedas distintas, pagos por encima del saldo (salvo la configuración explícita) y reembolsos mayores al total pagado.
- Los mensajes entrantes se deduplican con `(provider, instance, external_event_id)` antes de procesarse.
- El worker de outbox reclama filas con `FOR UPDATE SKIP LOCKED` y lease. La llamada HTTP ocurre fuera de una transacción larga; un timeout puede producir resultado incierto y reenvío, por lo que no se promete entrega exactamente una vez.

## Aplicación en Docker

Desde PowerShell en la carpeta del proyecto:

```powershell
docker compose build nodered postgres
docker compose up -d postgres redis
docker compose run --rm migrate
docker compose up -d --force-recreate nodered
docker compose ps
```

El comando `migrate` se conecta a la base persistente de Compose y aplica las migraciones faltantes. V006 se aplicó el 2026-12-06. No se debe usar el PG19 de Windows para esta instalación: el servicio y el volumen previstos para el sistema son PostgreSQL 17.12 en Docker.

## Primer usuario propietario

Después de reconstruir la imagen y aplicar migraciones, el script interactivo crea el primer `OWNER` solo si todavía no existe otro administrador:

```powershell
docker compose run --rm --entrypoint node nodered /opt/gestor-deps/provision-admin.cjs
```

La contraseña se solicita sin mostrarla y se guarda como hash bcrypt. No copies contraseñas ni el contenido de `.env` a la documentación, GitHub o el chat.

## Verificación pendiente

La consola Docker confirmó la aplicación de V002/V003/V004 y el estado saludable de PostgreSQL 17.12. Node-RED se reconstruyó después de corregir los permisos del directorio de módulos y sus logs muestran `Starting flows` y `Started flows`. El servicio de métricas también se ejecutó contra PostgreSQL y produjo siete días agregados; falta revisar los gráficos desde una sesión autenticada. Aún falta verificar los recorridos de catálogo/pedidos/pagos y la conversación real; el número de WhatsApp todavía no está vinculado.
