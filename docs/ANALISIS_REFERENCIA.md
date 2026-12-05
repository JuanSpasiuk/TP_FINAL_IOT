# Análisis preliminar del repositorio de referencia

**Fuente:** [yon026/dulce-cloe-pedidos-mvp](https://github.com/yon026/dulce-cloe-pedidos-mvp).  
**Alcance revisado:** README, LICENSE, SECURITY, THIRD_PARTY_NOTICES, Compose, .env.example, Caddyfile, arquitectura, base de datos, WhatsApp, package.json, Dockerfile y export de flujos Node-RED. No se descargó el repositorio completo; hay archivos cuyo contenido queda pendiente.

## Componentes y decisiones observados

- Caddy sirve los estáticos y limita las rutas que reenvía a Node-RED.
- Node-RED maneja webhook, flujos conversacionales, autenticación y API; usa `node-red-contrib-postgresql`.
- Evolution API se comunica con Node-RED mediante el nombre interno del servicio y emplea PostgreSQL y Redis.
- La referencia separa bases/usuarios de negocio y Evolution, mantiene Redis para caché y guarda volúmenes de PostgreSQL, Redis, sesiones de Evolution y Caddy.
- Compose usa healthcheck de PostgreSQL/Redis, logs JSON con rotación y publica Node-RED/Evolution ligados a localhost. PostgreSQL y Redis quedan solo en la red Docker.
- El esquema documentado conserva precios aplicados en el detalle del pedido y describe importes en columnas generadas; también persiste sesiones y estado conversacional en PostgreSQL.
- El export de Node-RED muestra token de sesión aleatorio guardado como hash, bcrypt y consultas parametrizadas en algunas rutas. El sistema nuevo requiere un diseño transaccional explícito, idempotencia por evento y outbox que se verificará desde cero.

## Qué no se trasladará

- Nombre, identidad comercial, contenido de pastelería, productos, precios ni datos de clientes.
- Autorización del bot limitada a un único número: el nuevo sistema deberá aceptar clientes múltiples y reservar permisos administrativos para personal autorizado.
- Versiones de imágenes o dependencias sin revisar vigencia, soporte, compatibilidad y avisos de seguridad.
- El modelo de datos, flujos, arquitectura de rutas o código como si fueran propios.

La referencia declara código propio bajo MIT con copyright © 2026 Yonathan Acuña. Si se reutiliza código sustancial, habrá que preservar avisos MIT y registrar exactamente los archivos reutilizados. Las dependencias mantienen sus licencias por separado. Por ahora, la implementación del proyecto nuevo es original y no incorpora código de esa referencia.

## Aspectos para verificar/completar

- Revisar migraciones/inicialización SQL reales, flujos de webhook y conversación completos, frontend, scripts y documentación de operación/recuperación.
- Comprobar formato de eventos Evolution de la versión que se elija; no se tomará el payload de referencia como contrato vigente.
- Evaluar transacciones: el procesamiento idempotente de entrada deberá confirmar junto con los cambios comerciales y el registro de resultado; el envío se manejará por outbox con reintentos y duplicados controlados, sin prometer entrega exactamente una vez.
- Diseñar un esquema más completo para clientes, precios históricos, pagos, auditoría, configuración, mensajes entrantes/salientes y sesiones.
- La referencia indica que su integración WhatsApp usa Baileys y no WhatsApp Business Cloud API oficial; esa limitación aplica también al camino técnico propuesto con Evolution API.
- La guía de la referencia menciona 4 GB como memoria orientativa del servidor. Docker Desktop reporta 3.451 GiB asignados en esta notebook; medir con una carga real antes de declarar viable el stack completo.

## Referencias consultadas

- [README](https://github.com/yon026/dulce-cloe-pedidos-mvp/blob/main/README.md)
- [LICENSE](https://github.com/yon026/dulce-cloe-pedidos-mvp/blob/main/LICENSE)
- [SECURITY.md](https://github.com/yon026/dulce-cloe-pedidos-mvp/blob/main/SECURITY.md)
- [THIRD_PARTY_NOTICES.md](https://github.com/yon026/dulce-cloe-pedidos-mvp/blob/main/THIRD_PARTY_NOTICES.md)
- [docker-compose.yml](https://github.com/yon026/dulce-cloe-pedidos-mvp/blob/main/docker-compose.yml)
- [nodered/data/flows.json](https://github.com/yon026/dulce-cloe-pedidos-mvp/blob/main/nodered/data/flows.json)
- [docs/arquitectura.md](https://github.com/yon026/dulce-cloe-pedidos-mvp/blob/main/docs/arquitectura.md)
- [docs/base-de-datos.md](https://github.com/yon026/dulce-cloe-pedidos-mvp/blob/main/docs/base-de-datos.md)
- [docs/whatsapp.md](https://github.com/yon026/dulce-cloe-pedidos-mvp/blob/main/docs/whatsapp.md)

## Revisión del checkout local

Se clonó la referencia en `work/reference-source` con profundidad 1; HEAD observado: `e813034` (2026-12-01). `git status` quedó limpio; no se editó ese checkout.

- El esquema real tiene seis tablas de negocio/operación: `productos`, `presentaciones`, `pedidos`, `pedido_detalles`, `conversaciones`, `usuarios`, además de tablas SQL separadas para mensajes procesados, sesiones e intentos de login. No hay tabla de clientes: el nombre del cliente queda como texto del pedido y la autorización de WhatsApp se restringe a un teléfono. El modelo del proyecto nuevo añadirá identidad de cliente multiusuario y pagos normalizados.
- Su clave primaria idempotente `(instancia, mensaje_id)` evita insertar el mismo mensaje dos veces, pero el flujo la inserta en una consulta separada antes de ejecutar transición/orden. Si falla una operación posterior, el reintento puede quedar ya marcado como duplicado. Las respuestas se envían desde un flujo HTTP directo a Evolution, sin outbox recuperable. El nuevo diseño mueve evento, transición y outbox al mismo commit y mantiene la HTTP fuera de la transacción.
- La referencia usa CTE SQL para escritura de pedido en una sentencia, `NUMERIC(12,2)`, checks para seña/saldo, snapshots de precio y controles optimistas de modificación. Se conservarán esas ideas generales donde encajen, ampliando el modelo y separando snapshots de pagos.
- Las migraciones son scripts de inicialización ejecutados con volumen vacío; los cambios posteriores no se aplican automáticamente a la base existente. El proyecto nuevo tendrá migraciones versionadas con tabla de control.
- Los flujos incluidos son seis pestañas (pruebas, webhook, conversación, envío WhatsApp, API web y autenticación), con endpoints de catálogo, pedidos, historial, estadísticas y sesión. Los nombres y la organización se rediseñan para las responsabilidades ampliadas solicitadas.
- `settings.js` restringe administración de Node-RED; Caddy limita rutas y valida origen de escrituras; creación de usuarios es un script aparte. `scripts/setup.sh` escribe `.env` protegido en Linux, pero está orientado a Bash y exige adaptar el arranque al entorno Windows/Docker Desktop.
- La interfaz tiene dashboard, pedidos, historial y Chart.js local. Usa `textContent` en muchas inserciones; se revisarán escapes/contexto de todo renderizado propio. No se copiarán los estilos, textos ni recursos de marca.
- `docs/mantenimiento.md` aconseja respaldo/recuperación aislada y staging de actualización, pero no trae scripts de backup/restore. No existe una suite de pruebas dentro del checkout. No se afirmarán como propias las validaciones descritas por su README.

Este examen completa la preparación de referencia para diseño. La referencia se usó como lectura técnica únicamente; ningún archivo ni fragmento de código fue copiado al proyecto.
