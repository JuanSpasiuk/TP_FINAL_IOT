# Gestor de pedidos por WhatsApp

Sistema propio para registrar pedidos por WhatsApp y administrarlos desde un panel web. La solución usa Docker Compose, PostgreSQL 17.12, Node-RED, Evolution API, Redis y Caddy. El catálogo, las reglas de negocio y los datos pertenecen al proyecto; Evolution API funciona como puente con WhatsApp.

## Estado actual

El sistema incluye el panel administrativo, catálogo editable, clientes e historial, métricas, pagos, inventario opcional por variante y conversación guiada de pedidos con Evolution API. Las migraciones V001–V006 están aplicadas en el entorno local PostgreSQL 17.12 de Docker Compose y Node-RED carga los flujos actuales.

La instancia de prueba de WhatsApp se vinculó y se recorrieron pedidos reales de prueba. El bot inicia el catálogo ante saludos, consultas de productos o intención de compra; ignora mensajes ajenos cuando no hay un pedido activo. La gestión de existencias requiere cargar las cantidades físicas reales de cada variante antes de activar descuentos automáticos.

## Funciones incluidas en el código

- Login administrativo con bcrypt, sesiones persistentes revocables, cookies `HttpOnly`, límites de intentos y roles `OWNER`, `ADMIN`, `OPERATOR` y `READ_ONLY`.
- Catálogo con alta de productos y variantes, historial de precios, archivado y consulta pública de solo lectura.
- Control de stock opcional por variante; valida disponibilidad y descuenta al confirmar el pedido. Cancelar un borrador no mueve stock y cancelar un pedido confirmado restituye el descuento registrado.
- Pedidos con lista paginada, detalle, partidas, registro idempotente de pagos/reembolsos, confirmación administrativa y cambios de estado auditados.
- Webhook Evolution autenticado, limitado a `MESSAGES_UPSERT`, con filtro de grupos y mensajes propios, normalización mínima y deduplicación de eventos.
- Conversación guiada para consultar el catálogo, elegir una variante, ingresar cantidad, revisar, confirmar o cancelar un borrador.
- Inicio de conversación filtrado por intención para que mensajes sin relación con el catálogo o los pedidos no reciban respuestas automáticas cuando el bot está en reposo.
- Outbox transaccional con reclamo seguro de mensajes, lease, reintentos con espera creciente y registro del identificador devuelto por Evolution.
- Servicios segmentados por redes de Compose. PostgreSQL, Redis, Evolution API y Node-RED no se publican a Internet.

## Base de datos

El servicio `postgres` construye PostgreSQL `17.12-alpine`. Usa el volumen persistente `postgres_data` y una base de negocio separada de la base que usa Evolution API. Las contraseñas viven en `.env`, creado por el script local y excluido de Git.

El esquema de negocio incluye configuración, administradores y sesiones, clientes, productos, variantes, historial de precios e inventario, pedidos, partidas, pagos, conversaciones, eventos entrantes, mensajes salientes y auditoría. Consulta [docs/BASE_DE_DATOS.md](docs/BASE_DE_DATOS.md) para el mapa de tablas, funciones y estado de migraciones.

## Inicio local

Usa PowerShell desde la carpeta del proyecto. Lee primero [RUNBOOK.md](RUNBOOK.md); no compartas el contenido de `.env` ni elimines volúmenes.

```powershell
docker compose build nodered postgres
docker compose up -d postgres redis
docker compose run --rm migrate
docker compose up -d --force-recreate nodered evolution caddy
docker compose ps
```

El migrador registra checksums y aplica las versiones faltantes en orden. Reejecutarlo no vuelve a aplicar migraciones ya registradas. Después de desplegar el backend, crea el primer usuario propietario con el procedimiento de [RUNBOOK.md](RUNBOOK.md).

La recepción de WhatsApp se activa cuando existe una instancia Evolution vinculada y se configura su webhook. El envío saliente queda pausado por defecto (`EVOLUTION_SEND_ENABLED=false`) para que la outbox no intente enviar antes de conectar una cuenta. La configuración debe habilitarse de forma consciente luego de vincular y verificar la instancia.

## Interfaces locales

- Panel: `http://localhost:8090` (puerto configurado en este entorno; Compose usa `8080` por defecto)
- API Evolution: `http://localhost:8081`
- Editor Node-RED: `http://localhost:1880` (solo local)
- Healthcheck Node-RED: `http://localhost:1880/healthz`

No publiques el editor, PostgreSQL ni Redis. El webhook de Evolution usa la red interna de Compose; no hace falta ngrok para el flujo local documentado.

## Documentación

- [Estado del proyecto](ESTADO_PROYECTO.md)
- [Tareas pendientes](TAREAS_PENDIENTES.md)
- [Continuidad de trabajo](CONTINUAR.md)
- [Runbook local](RUNBOOK.md)
- [Base de datos](docs/BASE_DE_DATOS.md)
- [Guía de demostración para el profesor](docs/GUIA_DEMO_PROFESOR.md)
- [Diseño técnico](docs/DISENO_TECNICO.md)
- [Arquitectura](ARQUITECTURA.md)
- [Decisiones del proyecto](PROJECT_DECISIONS.md)
- [Versiones fijadas](VERSIONES.md)
- [Pruebas y verificaciones](PRUEBAS.md)
- [Licencias de terceros](THIRD_PARTY_NOTICES.md)

## Límite operativo

La integración usa Evolution API con Baileys, no WhatsApp Business Platform oficial. La aceptación HTTP de un mensaje por Evolution no garantiza que el destinatario lo haya recibido o leído. El uso real requiere vincular una cuenta y verificar el proveedor, las políticas aplicables y la recuperación de la sesión.

## Autores

- Juan Cruz Spasiuk
- Mauricio Sanabria

Proyecto académico TP_FINAL_IOT, de integración de tecnologías IoT, automatización y desarrollo de software.
