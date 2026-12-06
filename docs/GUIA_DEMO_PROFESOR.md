# Guía de demostración del proyecto

## Qué demuestra el trabajo

El sistema modela productos, variantes, clientes, pedidos, partidas, pagos y mensajes en PostgreSQL. Node-RED expone una API administrativa y recibe los eventos de Evolution. El panel permite buscar clientes y consultar su historial, además de operar catálogo, pedidos y pagos; el bot guía un borrador conversacional y prepara respuestas en una outbox transaccional.

La arquitectura separa la base comercial de la base de Evolution, usa roles de PostgreSQL y mantiene los servicios internos en redes Docker privadas. La decisión de implementación es **PostgreSQL 17.12 en Docker Compose**, no el PostgreSQL 19 independiente de Windows.

## Preparación antes de la exposición

Desde PowerShell, en la carpeta del proyecto:

```powershell
docker compose build nodered postgres
docker compose up -d postgres redis
docker compose run --rm migrate
docker compose up -d --force-recreate nodered evolution caddy
docker compose ps
```

V001 ya estaba aplicada. El 2026-12-06 el migrador reportó V001 aplicada y aplicó V002, V003 y V004 en PostgreSQL 17.12. Conserva esa salida para mostrar las versiones del esquema. Si repites el comando, el migrador debe reconocerlas por checksum.

Comprueba la tabla de migraciones y las tablas del esquema:

```powershell
docker compose exec postgres psql -U postgres -d gestor_business -c "SELECT version, applied_at FROM schema_migrations ORDER BY version;"
docker compose exec postgres psql -U postgres -d gestor_business -c "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name;"
```

Provisiona el primer OWNER si todavía no existe y luego inicia sesión en `http://localhost:8090` (puerto configurado en esta instalación):

```powershell
docker compose run --rm -it --entrypoint node nodered /opt/gestor-deps/provision-admin.cjs
```

No incluyas la contraseña inicial, ninguna línea de `.env`, cookies, QR ni API keys en capturas o archivos de presentación.

## Recorrido de demostración local

1. **Infraestructura:** mostrar `docker compose ps` y el mapa de [ARQUITECTURA.md](../ARQUITECTURA.md). Explicar que `postgres_data` conserva la base y que PostgreSQL/Redis no publican puertos.
2. **Persistencia:** mostrar el historial `schema_migrations` y las tablas. Abrir [docs/BASE_DE_DATOS.md](BASE_DE_DATOS.md) para el modelo y las relaciones.
3. **Acceso:** iniciar sesión con el OWNER y mostrar el rol. No dejar abierta una sesión durante la grabación.
4. **Métricas:** seleccionar 7, 30 o 90 días y explicar pedidos por día/estado y clientes activos/nuevos. La base local tiene un conjunto ficticio de cinco pedidos, cinco clientes y cinco partidas, todos rotulados `DEMO`; no representa ventas reales.
5. **Clientes:** buscar por nombre/teléfono, abrir el historial y avanzar una página. OWNER/ADMIN pueden editar el nombre visible; la auditoría registra el cambio sin almacenar el nombre en el log.
6. **Catálogo:** el entorno local ya contiene 10 productos. No los cambies durante la demo; el conjunto de métricas usa artículos ficticios desacoplados del catálogo.
7. **Pedidos:** con una instancia de WhatsApp de prueba conectada, enviar `MENU`, elegir una variante, indicar cantidad y revisar el pedido. Confirmarlo y mostrar el estado en el panel.
8. **Pagos:** desde un pedido confirmado, registrar un pago con importe menor o igual al saldo. Aprobarlo como OWNER/ADMIN y mostrar importe neto/saldo. Si se demuestra reembolso, registrar uno y confirmar que no exceda lo efectivamente pagado.
9. **Resiliencia:** repetir el mismo evento o solicitud idempotente y explicar cómo se evita el duplicado. Mostrar estados de outbox sin exponer el texto o el número del cliente.

## Si todavía no se vinculó WhatsApp

El conjunto demo se carga en `gestor_business` sin activar webhook ni generar mensajes. Desde PowerShell en la raíz del proyecto, se puede repetir de forma idempotente:

```powershell
Get-Content -Raw -Encoding utf8 .\scripts\seed-demo-metrics.sql | docker compose exec -T postgres psql -U postgres -d gestor_business -v ON_ERROR_STOP=1
```

Para retirar solo esos registros demo (por ejemplo, antes de cargar datos reales):

```powershell
Get-Content -Raw -Encoding utf8 .\scripts\remove-demo-metrics.sql | docker compose exec -T postgres psql -U postgres -d gestor_business -v ON_ERROR_STOP=1
```

El seed crea cinco clientes `DEMO · Métricas`, cinco pedidos `DEMO: Métricas` y sus cinco partidas de artículo ficticio. No toca el catálogo existente y no crea conversaciones ni filas en `outbound_messages`. El retiro elimina solo los IDs reservados del conjunto y no se ejecutó durante la preparación.

Sin WhatsApp vinculado, se pueden demostrar el acceso, las métricas, el catálogo y la lista de clientes/pedidos con el conjunto `DEMO`. El panel todavía no incluye creación manual de pedidos; los pedidos de esta demo se cargan mediante SQL rotulado y no simulan una conversación real. No presentes la conversación como conectada antes de verificar el webhook y el evento en PostgreSQL.

El worker saliente se mantiene pausado por `EVOLUTION_SEND_ENABLED=false` hasta tener una instancia lista. El número real no debe usarse en una presentación. La aceptación de un mensaje por Evolution tampoco significa que el destinatario lo leyó.

## Evidencia sugerida

- Captura de `docker compose ps` con servicios saludables; ocultar cualquier salida que incluya valores sensibles.
- Captura de las versiones de migración aplicadas y del nombre de las tablas, sin datos de personas.
- Captura de inicio de sesión con el nombre de usuario parcialmente oculto y el rol visible.
- Captura del selector de métricas y gráficos con los cinco pedidos ficticios, aclarando que no son ventas reales. Si se retiró el conjunto demo, indicar que el gráfico vacío representa que todavía no hay actividad.
- Capturas de catálogo y de un pedido con datos ficticios.
- Captura del resumen de pago neto/saldo y la auditoría sin referencia financiera real.
- Diagrama Mermaid de [docs/BASE_DE_DATOS.md](BASE_DE_DATOS.md) y explicación de la outbox/idempotencia.

## Estado que se debe declarar

Al 2026-12-06, Docker Compose muestra los cinco servicios saludables; V001–V004 están aplicadas, Node-RED se reconstruyó y sus logs muestran que cargó los flows. No se completaron recorridos funcionales ni se vinculó WhatsApp. No declares esos flujos como probados hasta completarlos y actualizar [ESTADO_PROYECTO.md](../ESTADO_PROYECTO.md) y [PRUEBAS.md](../PRUEBAS.md).
