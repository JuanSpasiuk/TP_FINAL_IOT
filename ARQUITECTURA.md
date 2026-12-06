# Arquitectura

## Componentes

```mermaid
flowchart LR
  WA[WhatsApp] <--> EVO[Evolution API]
  EVO -->|Webhook en red Docker| NR[Node-RED]
  NR -->|Rol business_app| PG[(PostgreSQL negocio)]
  EVO -->|Rol evolution_app| EPG[(PostgreSQL Evolution)]
  EVO --> REDIS[(Redis: cache Evolution)]
  ADMIN[Navegador admin] --> C[Caddy]
  C --> WEB[HTML CSS JS]
  C --> NR
  NG[ngrok opcional] -. solo callback web .-> C
```

La base PostgreSQL del contenedor contiene dos bases separadas (`gestor_business` y `evolution`) y roles separados (`business_app`, `business_migrator`, `evolution_app`). Node-RED es el único componente con rol comercial. Redis no almacena fuente de verdad.

## Redes y exposición

- Caddy conecta la red pública local/proxy y la red interna de Node-RED.
- Node-RED accede a PostgreSQL, Evolution y Redis por redes internas y DNS de Compose.
- Evolution API solo publica loopback para administración local; los datos de Evolution persisten en volumen separado.
- PostgreSQL y Redis no publican puertos al host.
- Node-RED publica el editor en `127.0.0.1` para administración local. En producción se debe revisar esta exposición y cerrar el puerto de host.
- ngrok, si se configura, termina en Caddy para callbacks entrantes temporales; no se deben tunelar bases de datos, Redis ni el editor.

## Integridad de pedidos

El diseño registra cada webhook con clave externa única, procesa mutaciones comerciales dentro de transacción y crea el mensaje saliente en `outbound_messages` dentro de la misma transacción. Un worker posterior transmite a Evolution y registra intento/resultado; como HTTP queda fuera de la transacción PostgreSQL, el sistema no promete entrega exactamente una vez. El estado conversacional reside en PostgreSQL.

## Estado implementado

Compose y el esquema inicial están escritos. Existe endpoint de salud únicamente. La API, autenticación de negocio, chatbot, adaptador Evolution, worker outbox y panel aún no están conectados/implementados. Ver `ESTADO_PROYECTO.md` y `TAREAS_PENDIENTES.md`.
