# Continuar el trabajo

## Decisiones vigentes

- Desarrollar y demostrar el sistema en **PostgreSQL 17.12 de Docker Compose**.
- No usar el PostgreSQL 19 independiente de Windows para este proyecto.
- No cambiar la contraseña existente de Node-RED ni divulgar valores de `.env`.
- Dejar las próximas actualizaciones de GitHub para el final.
- No conectar el número real ni habilitar envíos hasta contar con una instancia controlada.

## Estado conocido — actualizado 2026-12-06

- Docker Compose muestra los cinco servicios saludables: Caddy, Evolution API, Node-RED, PostgreSQL 17.12 y Redis. Panel local: `http://localhost:8090`.
- El migrador informó V001 ya aplicada y aplicó V002, V003 y V004 el 2026-12-06.
- Node-RED se reconstruyó y cargó sus flows. Se corrigió el permiso de ejecución del directorio `/opt/gestor-deps/modules` en el Dockerfile.
- La base de negocio correcta es `gestor_business` dentro del PostgreSQL Docker; `postgres` es otra base del mismo servidor y no contiene las tablas de la aplicación.
- La tabla `public.admin_users` ahora tiene la cuenta inicial OWNER `admin`. La contraseña aleatoria se entregó al propietario por chat y no se guardó en el repositorio ni en documentación.
- El script `nodered/scripts/provision-admin.cjs` conserva entrada oculta por TTY y ahora admite también entrada estándar sin eco cuando no hay TTY. La imagen se reconstruyó y se usó en un contenedor temporal para crear la cuenta.
- El panel suma búsqueda por nombre/teléfono, historial paginado y edición del nombre visible por OWNER/ADMIN con auditoría. Node-RED se recreó y volvió a `healthy` con los nuevos flows.
- El panel también permite editar productos y variantes (descripción, SKU, unidad, precio y moneda). El backend protege la edición con rol ADMIN/OWNER, versiones para evitar sobrescrituras, auditoría e historial de precios; Node-RED está `healthy` y PATCH anónimo devuelve 401. Falta recorrer el formulario desde una sesión autenticada.
- V006 está aplicada y el panel permite configurar stock opcional por variante. El descuento ocurre al confirmar, no al armar el borrador; cancelarlo no modifica stock. Cancelar un pedido confirmado en el panel devuelve solo las unidades descontadas previamente. Node-RED está `healthy`; 10 variantes siguen como “sin configurar”. El propietario debe cargar cantidades reales y luego hacer una prueba controlada.
- En reposo, el bot ahora solo inicia ante saludos, consultas de menú/catálogo o intención de compra; ignora otros mensajes y contenido sin texto. Durante un pedido continúa guiando los pasos. Desplegado en Node-RED `healthy`; falta validarlo por WhatsApp con el teléfono de prueba.
- Verificación de esta funcionalidad: 11 pruebas unitarias y validador estático PASS; consultas reales de PostgreSQL para búsqueda, edición, auditoría e historial pasaron con un registro ficticio temporal, eliminado al terminar.
- Se desplegó y revisó con sesión una API de métricas (7/30/90 días), con gráficos locales Chart.js 4.6.2. Hay cinco pedidos ficticios identificados como `DEMO: Métricas` y cinco clientes `DEMO · Métricas`; todos los estados aparecen en el gráfico de 30 días. El seed se ejecutó dos veces sin duplicar y los clientes tienen cero mensajes salientes. Detalle en `docs/GUIA_DEMO_PROFESOR.md`.
- Al revisar el panel con sesión expirada se detectó que el catálogo seguía visible debido a que una regla de `display:grid` anulaba el atributo `hidden`. Se corrigió con `[hidden] { display: none !important; }`, se agregó una regresión al validador y se comprobó visualmente que solo queda el login. Suite 13/13 y validador estático PASS.
- Se corrigió una regla CSS que dejaba visible el catálogo con sesión expirada; el estado sin sesión se verificó de nuevo y ahora solo muestra el login.
- Se normalizó la presentación de importes a moneda `es-AR` en el panel, sin modificar el valor decimal de edición; también se aclaró el estado vacío de métricas.
- El teléfono de prueba quedó vinculado a `gestor-pedidos`; Evolution reporta `open` y el webhook `MESSAGES_UPSERT` está activo hacia Node-RED.
- Se probaron mensajes reales, se creó un borrador y se enviaron respuestas de catálogo aceptadas por Evolution. El propietario pidió dejar `EVOLUTION_SEND_ENABLED=true` persistentemente; Node-RED está healthy y no hay pendientes.
- No se mostró ni modificó `.env`, no se cambió la contraseña del editor Node-RED. El login y los gráficos se revisaron con sesión autenticada.
- Backup/restauración: `scripts/backup.cjs` y `scripts/restore-check.cjs` pasaron un ciclo integral aislado. Se recuperaron 15 tablas comerciales, 37 Evolution y un volumen vacío; no quedó backup persistente ni secretos de prueba.

## Próximos pasos

1. Completar con el teléfono de prueba el recorrido de selección, cantidades, confirmación y cancelación; la salida está habilitada persistentemente según pedido del propietario.
2. Revisar en el panel los estados de pedido y clientes; `SENT` solo indica aceptación del proveedor.
3. Verificar pagos, idempotencia y transiciones; para un backup persistente, usar una frase elegida por el propietario y custodiarla fuera del equipo.
4. Completar políticas de privacidad/retención, revisión de seguridad y evidencia para presentación; consolidar cambios y actualizar GitHub al final.

Consulta `ESTADO_PROYECTO.md`, `TAREAS_PENDIENTES.md`, `RUNBOOK.md` y `docs/BASE_DE_DATOS.md`. Nunca uses `docker compose down -v` para diagnosticar porque borra los volúmenes persistentes.

El cierre detallado de los días 5 y 6 está en [INFORME_COMPLETO_2026-12-05_2026-12-06.md](INFORME_COMPLETO_2026-12-05_2026-12-06.md).
