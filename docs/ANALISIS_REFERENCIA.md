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
