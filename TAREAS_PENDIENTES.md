# Tareas y criterios de cierre

Las marcas de abajo distinguen el código preparado de las acciones que necesitan el motor Docker, una cuenta de prueba o verificación explícita. PostgreSQL destino: **17.12 en Docker Compose**.

## Implementado en código

- [x] Definir arquitectura, contenedores fijados, redes privadas y volúmenes persistentes.
- [x] Preparar `.env` aleatorio y restringido; almacenar credenciales fuera de Git.
- [x] Crear migración V001 para acceso, negocio, catálogo, pedidos, mensajería y auditoría.
- [x] Crear migrador con transacción y checksum de cada versión.
- [x] Crear V002 para borrador, partidas, totales, confirmación y outbox.
- [x] Crear V003 para cancelación segura del borrador del cliente.
- [x] Crear V004 para idempotencia del registro administrativo de pagos.
- [x] Añadir servicios de catálogo y pedidos para Node-RED.
- [x] Añadir login bcrypt, sesiones, cookies protegidas, límites de intentos y roles administrativos.
- [x] Añadir API de administración de catálogo y pedidos, con validación, paginación, historial y auditoría.
- [x] Añadir panel local de acceso, catálogo y pedidos.
- [x] Añadir búsqueda paginada de clientes e historial paginado de pedidos; permitir corregir el nombre visible a OWNER/ADMIN con auditoría.
- [x] Añadir webhook de Evolution con token y validación de instancia, filtro, normalización y deduplicación.
- [x] Añadir conversación persistente para selección, revisión, confirmación y cancelación de pedido.
- [x] Añadir outbox con lease, concurrencia acotada y reintentos; envío deshabilitado inicialmente.
- [x] Añadir registro de pagos/reembolsos con claves idempotentes, confirmación/rechazo por rol y validación decimal exacta.
- [x] Capturar envío a domicilio/retiro, dirección requerida para envío y método de pago (Efectivo/Transferencia) antes de confirmar; mostrar los datos en el detalle del panel.
- [x] Mantener el catálogo abierto tras agregar una cantidad y ofrecer `TERMINAR` para pasar a entrega/pago sin volver a escribir `MENU`.
- [x] Documentar el modelo y el procedimiento de migraciones en `docs/BASE_DE_DATOS.md`.

## Pendiente en Docker PostgreSQL 17.12

- [x] Reconstruir la imagen Node-RED para incluir los módulos nuevos; corregir permisos del directorio de módulos.
- [x] Ejecutar `docker compose run --rm migrate`; V002, V003 y V004 aplicadas.
- [x] Confirmar que los cinco servicios están `healthy` y Node-RED cargó sus flows.
- [x] Iniciar sesión como `admin · OWNER` y recorrer métricas/clientes; se corrigió además la vista sin sesión que dejaba visible el catálogo.
- [x] Crear un conjunto de métricas de demostración: cinco clientes y pedidos `DEMO`, líneas de pedido con importes ficticios, sin conversaciones ni mensajes salientes; seed idempotente y script de retiro.
- [x] Crear el primer OWNER en `gestor_business`; contraseña generada al azar y entregada al propietario fuera de los archivos del proyecto.
- [ ] Crear datos de catálogo de muestra y revisar alta, cambio de precio, archivado y pedidos.
- [ ] Confirmar que el outbox de eventos se llena y permanece pausado mientras el envío esté desactivado.

## WhatsApp / Evolution

- [x] Probar el servicio de webhook con eventos simulados: autenticación, instancia, normalización, filtro de grupo/mensaje propio, idempotencia y rollback (5 pruebas unitarias).
- [x] Añadir al panel un flujo autenticado OWNER/ADMIN para crear/reutilizar la instancia Baileys de prueba y mostrar su QR sin exponer la API key; desplegar y verificar la ruta sin sesión (401).
- [x] Crear la instancia `gestor-pedidos` y vincular el teléfono de prueba; Evolution reporta estado `open`.
- [x] Corregir la ruta de configuración para Evolution v2.3.8 y activar `MESSAGES_UPSERT` hacia Node-RED; lectura posterior confirma webhook habilitado.
- [x] Enviar `Menu` y `MENU` desde el teléfono de prueba; dos eventos procesados y un único borrador creado (ver `PRUEBAS.md`).
- [x] Confirmar recepción de webhook y escritura de conversación/pedido en PostgreSQL; no se muestran PII.
- [x] Despachar con autorización las dos respuestas de catálogo que habían quedado en cola; no se cambiaron antes de la confirmación.
- [x] Probar el nuevo flujo real de envío a domicilio, guardar dirección y elegir Transferencia; pedido confirmado y registrado (ver `PRUEBAS.md`).
- [x] Completar prueba real de retiro por tienda y método Efectivo; pedido confirmado con tres partidas.
- [x] Validar por WhatsApp que se pueden agregar varios productos seguidos sin enviar `MENU` y cerrar con `LISTO` (`TERMINAR`).
- [ ] Recorrer `CANCELAR` y respuestas de error en prueba integrada.
- [x] Habilitar `EVOLUTION_SEND_ENABLED=true` de forma persistente después de validar la instancia; confirmar que `SENT` significa aceptado por Evolution, no leído.
- [ ] Probar desconexión, HTTP 429/5xx, timeout y recuperación de outbox.

## Funciones de negocio y entrega

- [ ] Verificar creación/confirmación/rechazo de pagos con idempotencia, auditoría y reglas de saldo.
- [ ] Definir políticas comerciales y de privacidad: moneda, horarios, vigencia de borradores, retención y eliminación.
- [x] Añadir gestión de clientes y consulta de historial desde el panel.
- [x] Añadir API y panel de métricas con rangos 7/30/90 días, clientes/pedidos y gráficos locales; suite unitaria y validador estático aprobados.
- [x] Reconstruir Node-RED con el endpoint de métricas y comprobar estado healthy, protección sin sesión y consulta agregada real a PostgreSQL.
- [x] Recorrer métricas desde una sesión autenticada: 30 días, zona `America/Argentina/Cordoba`, cinco pedidos y estados variados; catálogo de 10 productos sin alterar.
- [x] Mejorar estados vacíos de métricas y formato localizado de importes; pruebas 15/15 y recorrido visual registrados en `PRUEBAS.md`.
- [x] Agregar edición de productos y variantes en el panel: nombre, descripción, SKU, unidad, precio y moneda; protege con rol ADMIN/OWNER, control de versión, historial de precios y auditoría. Desplegado y ruta anónima bloqueada con 401; falta recorrido visual autenticado.
- [x] Agregar stock opcional por variante: validar disponibilidad, descontar al confirmar de forma atómica, no descontar al cancelar borradores y restituir solo movimientos existentes al cancelar pedidos confirmados desde el panel. Cada producto requiere cargar su stock físico inicial.
- [x] En reposo, filtrar mensajes entrantes para iniciar el catálogo solo con saludo, consulta de catálogo/productos o intención de pedido; ignorar mensajes ajenos y mensajes sin texto sin afectar el diálogo activo. Pendiente probar ejemplos reales por WhatsApp.
- [ ] Cargar las cantidades reales de las variantes desde «Editar producto» y realizar un pedido/cancelación controlado para comprobar la operación con productos de prueba.
- [x] Preparar `scripts/backup.cjs` y `scripts/restore-check.cjs`: cifrado autenticado de ambas bases, volumen de sesiones y configuración; verificación con destino Docker aislado.
- [x] Ejecutar el ciclo integral con frase efímera, restaurar en bases/volumen aislados y verificar limpieza; 15 tablas comerciales y 37 Evolution restauradas.
- [ ] Crear un backup persistente con frase de cifrado elegida y custodiada por el propietario, definir ubicación externa/retención y comprobar su restauración cuando vaya a resguardar datos reales.
- [ ] Revisar permisos, límites de solicitudes, CSP, errores y secretos con la imagen reconstruida.
- [ ] Ejecutar pruebas unitarias, de integración, de aceptación, seguridad y recuperación cuando se solicite verificación.
- [ ] Completar instalación, manual de usuario, evidencia para presentación y revisión final del README de GitHub.

## GitHub

- [x] Actualizar previamente el README de `JuanSpasiuk/TP_FINAL_IOT`.
- [ ] Consolidar actualizaciones adicionales al terminar la implementación local, conforme a la instrucción de dejar GitHub para el final.
