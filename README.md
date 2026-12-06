# Gestor de pedidos por WhatsApp

![Node-RED](https://img.shields.io/badge/Node--RED-5.0.10-red)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-17.12-blue)
![Evolution API](https://img.shields.io/badge/Evolution_API-2.3.8-green)
![Redis](https://img.shields.io/badge/Redis-7.2.17-red)
![Docker Compose](https://img.shields.io/badge/Docker_Compose-5.1.3-blue)

## Descripción

Proyecto académico para desarrollar un sistema propio y genérico de gestión de pedidos mediante WhatsApp. La arquitectura combina Evolution API, Node-RED, PostgreSQL, Redis, Docker Compose y Caddy, con una interfaz web administrativa prevista en HTML, CSS y JavaScript.

El sistema está pensado para adaptarse a distintos emprendimientos. No se definieron ni precargaron rubros, productos, precios ni clientes reales. PostgreSQL es la fuente de verdad de los datos comerciales.

## Problemática

El seguimiento manual de pedidos en conversaciones de WhatsApp puede dispersar información, dificultar la consulta del historial y provocar inconsistencias en cantidades, importes y fechas de entrega. El objetivo es centralizar esos datos y automatizar gradualmente la recepción, registro y seguimiento de pedidos.

## Objetivos funcionales

- Permitir que múltiples clientes consulten el catálogo y gestionen pedidos desde WhatsApp.
- Mantener un catálogo configurable con variantes, precios e historial.
- Guardar pedidos, partidas, pagos y estados en PostgreSQL.
- Permitir que administradores supervisen pedidos desde una API y un panel web.
- Evitar pedidos duplicados ante reintentos o mensajes repetidos mediante idempotencia y transacciones.
- Mantener los mensajes salientes recuperables mediante un patrón outbox.

Estos son los objetivos del producto; las funciones marcadas como pendientes todavía no están disponibles.

## Arquitectura

```mermaid
graph TD
    WA[WhatsApp] -->|Mensajes| EVO[Evolution API]
    EVO -->|Webhook por red interna| NR[Node-RED]
    NR -->|Operaciones de negocio| PG[(PostgreSQL: gestor_business)]
    NR -->|Respuestas| EVO
    EVO -->|Datos internos| EPG[(PostgreSQL: evolution)]
    EVO -->|Caché| RD[(Redis)]
    AD[Administrador] -->|HTTP/HTTPS| CA[Caddy]
    CA --> WEB[Frontend HTML/CSS/JS]
    CA -->|API| NR
```

Los servicios se coordinan con Docker Compose. PostgreSQL contiene bases y roles separados para negocio y Evolution API. Node-RED es el orquestador; Caddy sirve el frontend y enruta solicitudes. Los webhooks internos usan la red Docker y DNS de servicio. ngrok es opcional y solo sería necesario para callbacks externos durante desarrollo.

Evolution API emplea una integración basada en Baileys, no WhatsApp Business Platform oficial. Puede sufrir cambios o interrupciones y no ofrece garantía de continuidad. No se vinculó una cuenta real.

## Tecnologías y versiones

| Tecnología | Versión seleccionada | Responsabilidad |
|---|---:|---|
| Node-RED | 5.0.10 | Flujos, automatización y futura API |
| Node.js | 24.22.3 en la imagen local | Ejecución de Node-RED |
| Evolution API | 2.3.8 | Integración prevista con WhatsApp |
| PostgreSQL | 17.12 | Persistencia comercial e interna separada |
| Redis | 7.2.17 | Caché de Evolution API |
| Caddy | 2.11.9 | Proxy inverso y publicación web |
| Docker Compose | 5.1.3 en el equipo | Orquestación local |
| HTML, CSS y JavaScript | Nativo | Interfaz administrativa prevista |
| Chart.js | 4.6.2 | Gráficos previstos cuando exista API de métricas |
| bcryptjs | 3.0.3 | Hash de contraseñas |
| node-red-contrib-postgresql | 0.16.2 | Nodo PostgreSQL para Node-RED |

Las imágenes y dependencias se fijan por versión; no se usa `latest`. Evolution API 2.3.8 incluye condiciones de licencia y avisos que deben revisarse antes de una distribución o despliegue.

## Requisitos del entorno local

- Windows con Docker Desktop y backend WSL2; el Docker Engine del equipo se confirmó en 29.5.2 y Docker Compose en 5.1.3.
- El stack local dispone de 8 CPU y 3.451 GiB asignados a Docker. La memoria puede limitar el arranque simultáneo de los servicios; observar consumo al iniciar.
- La imagen de Node-RED usa Node.js 24.22.3. Para ejecutar las pruebas unitarias fuera del contenedor hace falta Node.js 24 instalado.
- Una cuenta de WhatsApp solo es necesaria para la prueba real de integración; no impide desarrollar el resto de las funciones mediante pruebas simuladas.
- Dominio público y ngrok no son necesarios para la comunicación interna Evolution API → Node-RED en Docker.

## Estructura de la copia de desarrollo

```text
gestor-pedidos-whatsapp/
├── docker-compose.yml
├── .env.example
├── caddy/                 # Proxy local y configuración de producción
├── nodered/
│   ├── data/              # Flujos y ajustes
│   ├── modules/           # Servicios de catálogo y pedidos
│   └── scripts/           # Migrador y hash del editor
├── postgres/
│   ├── init/              # Bases y roles iniciales
│   └── migrations/        # Esquema y operaciones transaccionales
├── scripts/               # Configuración local
├── tests/                 # Pruebas unitarias y validaciones estáticas
├── web/                   # Sitio/panel web
└── docs/                  # Diseño, auditoría y documentación
```

El repositorio público `TP_FINAL_IOT` conserva únicamente este README para la entrega académica. La estructura anterior corresponde a la copia completa de desarrollo local; esos archivos no están disponibles al clonar este repositorio público.

## Estado del desarrollo — 5 de diciembre de 2026

### Infraestructura verificada

- Docker Desktop funciona sobre WSL2.
- Según la salida de Docker Compose del propietario, PostgreSQL, Redis, Evolution API y Node-RED llegaron al estado `healthy`; Caddy inició.
- La base de negocio `gestor_business` y la base interna `evolution` están separadas.
- La migración `001_core.sql` se aplicó correctamente.
- El contenedor actual de Node-RED expone `/healthz`; sus logs confirmaron el inicio de los flujos. El código fuente incorpora también GET `/api/v1/catalog`, todavía pendiente de cargar en el contenedor.
- El frontend fuente ya tiene pantalla de inicio de sesión y consulta de catálogo de solo lectura. Node-RED en ejecución todavía no incluye las rutas de autenticación; por eso la interfaz necesita la reconstrucción/recreación de ese servicio.

### Implementado en el código, pendiente de integración

- El esquema inicial incluye clientes, catálogo, variantes, pedidos, partidas, pagos, conversaciones, eventos entrantes, outbox, usuarios, sesiones, configuración y auditoría.
- La migración `002_order_transactions.sql` define operaciones transaccionales para crear/reutilizar borradores, agregar variantes y confirmar un pedido con registro outbox. Aún no se aplicó a la base activa.
- El módulo `catalog-service.cjs` consulta solo productos y variantes activos, limita la respuesta a 100 filas y conserva importes como decimales de texto.
- El módulo `order-service.cjs` prepara consultas parametrizadas para borradores, partidas y confirmación, con validación de teléfono, identificadores, cantidades decimales y versión.
- El módulo `admin-auth-service.cjs` implementa login bcrypt, sesiones aleatorias con solo su hash SHA-256 en PostgreSQL, cookie `HttpOnly`/`SameSite=Strict`, expiración de 8 horas, revocación y límites de intentos en memoria.
- El flujo fuente agrega GET `/api/v1/catalog` y login/consulta/cierre de sesión administrativos; requieren reconstruir/recrear Node-RED y aún no se probaron contra la base activa.
- El frontend fuente incluye inicio de sesión y consulta de catálogo; la edición de datos y el panel completo siguen pendientes.
- Pasaron 6 pruebas unitarias locales (2 de catálogo, 4 de pedidos) y la validación estática de 8 nodos/2 funciones. No equivalen a pruebas integradas con PostgreSQL.

### Pendiente

- Aplicar y verificar la migración V002 en PostgreSQL.
- Reconstruir/recrear Node-RED y comprobar GET `/api/v1/catalog` contra la base activa.
- Completar la autorización por rol para cada futura operación de escritura; actualmente solo existe el flujo fuente de sesión, sin endpoints administrativos de modificación.
- Integrar y verificar en runtime el login y el aprovisionamiento inicial del administrador; implementar API de clientes/productos/pedidos/pagos y completar el panel web.
- Implementar el webhook Evolution, normalización real de payloads, máquina conversacional, deduplicación y worker outbox.
- Probar recorridos funcionales, reintentos, seguridad, persistencia y restauración de backups.
- Vincular una cuenta de WhatsApp solo con autorización del propietario y probar la conversación de extremo a extremo.

No se probó todavía una creación real de pedido ni una conversación de WhatsApp. Los resultados unitarios no equivalen a pruebas de integración.

## Base de datos

El esquema comercial está versionado mediante migraciones. V001 ya está aplicada en la instalación local; V002 está escrita, pero pendiente de aplicación. Los registros usan UUID, claves foráneas, restricciones, índices, timestamps con zona horaria, importes `NUMERIC` y control optimista por versión.

| Tabla | Propósito |
|---|---|
| `customers` | Clientes identificados por teléfono E.164 único |
| `products`, `product_variants` | Catálogo configurable y presentaciones con precio vigente |
| `price_history` | Historial de cambios de precio y autor |
| `orders`, `order_items` | Estado y detalle del pedido con snapshots históricos |
| `payments` | Pagos y devoluciones registrados como operaciones individuales |
| `conversations` | Estado persistente por cliente |
| `inbound_events` | Eventos entrantes idempotentes, hash y estado de procesamiento |
| `outbound_messages` | Outbox con clave idempotente, reintentos y estado de envío |
| `admin_users`, `admin_sessions` | Usuarios administrativos, roles y sesiones con token hasheado |
| `audit_log` | Registro de operaciones administrativas |
| `business_settings` | Configuración comercial sin valores de negocio inventados |
| `schema_migrations` | Versiones y checksums gestionados por el migrador |

Se usan `NUMERIC` para dinero y cantidades; no se usa `FLOAT` en los cálculos. Los precios y nombres de producto se copian al detalle del pedido como snapshot para preservar el historial.

Los valores técnicos iniciales son moneda ARS y zona horaria `America/Argentina/Cordoba`; no representan decisiones comerciales definitivas. No se cargaron productos, clientes, precios ni pedidos reales.

## Estados y consistencia del pedido

El diseño distingue los estados `DRAFT`, `PENDING_CONFIRMATION`, `CONFIRMED`, `CANCELLED` y `DELIVERED`. El cliente debe confirmar explícitamente antes de que el pedido quede confirmado. Un pedido confirmado solo se modifica o cancela conforme a reglas que deberá configurar el negocio.

Las operaciones de escritura deben ejecutarse en transacciones PostgreSQL. El evento entrante usa una clave externa única para deduplicar reintentos. La confirmación del pedido crea el mensaje en la outbox dentro de la misma transacción; el envío HTTP a WhatsApp ocurre después, por lo que el sistema no promete entrega exactamente una vez.

Las operaciones de catálogo de solo lectura no requieren identidad del cliente. Para consultar o modificar pedidos, la futura API debe derivar la identidad del remitente del webhook verificado; no confiar solo en un ID de pedido enviado por el usuario.

## API y conversaciones

### Disponible en el código fuente

| Método | Ruta | Estado |
|---|---|---|
| GET | `/api/v1/catalog` | Fuente implementada como consulta de solo lectura; falta cargarla en el contenedor y probarla contra PostgreSQL activo |
| POST | `/api/v1/admin/login` | Fuente implementada; entrega cookie de sesión si las credenciales son válidas; falta reconstruir y verificar runtime |
| GET | `/api/v1/admin/session` | Fuente implementada para consultar sesión vigente; falta reconstruir y verificar runtime |
| POST | `/api/v1/admin/logout` | Fuente implementada para revocar sesión; falta reconstruir y verificar runtime |
| GET | `/healthz` | Activo en el contenedor para el healthcheck de Node-RED |

### Diseñado, pendiente de implementar

Autenticación administrativa y sesiones, gestión de clientes/productos/pedidos/pagos, estadísticas reales, webhooks Evolution, máquina conversacional persistente, worker de outbox y panel. Los estados conversacionales planeados cubren menú, catálogo, selección de variante, cantidad, carrito, fecha, resumen, confirmación, consultas y derivación a una persona.

Los comandos globales previstos son `MENU`, `CANCELAR`, `AYUDA`, `VOLVER` y `ASESOR`; todavía no están implementados en el runtime.

## Instalación y ejecución local

El repositorio público actual solo contiene este README y no es suficiente para levantar el stack. Los comandos siguientes aplican únicamente desde la carpeta de la copia completa de desarrollo local, que incluye `docker-compose.yml` y `scripts/setup.ps1`.

### Preparar secretos y servicios

```powershell
.\scripts\setup.ps1
$env:HTTP_PORT = "8090"
docker compose up -d postgres redis
docker compose build nodered
docker compose run --rm migrate
docker compose run --rm --no-deps -it --entrypoint node nodered /opt/gestor-deps/provision-admin.cjs
docker compose up -d --build nodered evolution caddy
docker compose ps
```

El setup genera `.env` localmente con ACL restringida y una contraseña aleatoria para el editor Node-RED. Guardarla en un lugar seguro; no pegarla en tickets ni publicarla. El comando de aprovisionamiento crea una contraseña administrativa de negocio independiente, la solicita sin mostrarla y solo funciona si `admin_users` todavía está vacía; no cambia la contraseña del editor. Si el puerto 8080 ya está ocupado en Windows, como ocurre en el equipo de desarrollo, usar 8090 en la misma sesión de PowerShell antes de ejecutar Compose.

V001 ya fue aplicada en la instalación local. V002 está escrita en el código y se aplicará al ejecutar el migrador; no borrar volúmenes al actualizar.

### Direcciones de desarrollo

- Sitio servido por Caddy: `http://localhost:8090` (actualmente una pantalla de estado, no un panel terminado).
- Editor Node-RED: `http://localhost:1880`; acceso local solamente.
- Evolution API: `http://localhost:8081`; acceso local solamente.
- Healthcheck Node-RED: `http://localhost:1880/healthz`.
- Fuente: se agregó GET `/api/v1/catalog`; requiere reconstruir/recrear Node-RED y no se ha probado aún contra la base activa.

No tunelar el puerto del editor con ngrok. Los webhooks internos se comunicarán por la red Docker.

## Seguridad

- El archivo `.env` contiene secretos y está excluido de Git.
- No publicar contraseñas, tokens, QR, sesiones, `flows_cred.json`, logs sensibles ni backups con datos personales.
- PostgreSQL y Redis no publican puertos al host; los puertos administrativos locales deben mantenerse restringidos.
- Las sesiones administrativas usan cookies `HttpOnly`, `SameSite=Strict`, expiración de 8 horas y tokens almacenados como SHA-256; el login aplica límites temporales en memoria que se reinician al reiniciar Node-RED.
- La cookie `Secure` se activa con `SESSION_COOKIE_SECURE=true` al usar HTTPS; en desarrollo local HTTP permanece desactivada.
- No exponer el editor Node-RED mediante ngrok.
- La integración con WhatsApp no se presenta como oficial ni libre de restricciones.

## Documentación del proyecto

La documentación técnica, el código, las pruebas y el runbook se mantienen en el workspace local. Este repositorio conserva únicamente el README para la entrega académica.

## Pruebas

Desde el checkout completo local, con Node.js 24:

```powershell
node --test tests/catalog-service.test.cjs tests/order-service.test.cjs
node tests/validate-static.cjs
```

Último resultado local registrado antes de añadir el login administrativo: 6 pruebas unitarias aprobadas (2 de catálogo y 4 de pedidos) y validación estática aprobada. Los cambios recientes de autenticación y frontend aún requieren verificación; no se han probado con PostgreSQL ni con una sesión real. Las pruebas previas no sustituyen la integración.

## Mantenimiento y recuperación

```powershell
docker compose ps
docker compose logs --tail 100 nodered postgres redis evolution caddy
docker compose restart nodered
docker compose stop
```

Los volúmenes guardan PostgreSQL, Redis, Evolution API y datos TLS de Caddy. No ejecutar `docker compose down -v` ni borrar volúmenes durante un reinicio o diagnóstico. El procedimiento de backup/restore cifrado todavía está pendiente; no se debe considerar protegida una instalación hasta probar una restauración.

## Alcance y limitaciones

El proyecto está en desarrollo y todavía no es un sistema funcional de pedidos de punta a punta. No incluye actualmente chatbot operativo, panel administrativo funcional, pagos, estadísticas reales, backups verificados, IA ni vínculo con una cuenta real de WhatsApp. No se declara preparación para producción.

## Autor

Juan Spasiuk — proyecto académico TP_FINAL_IOT.
