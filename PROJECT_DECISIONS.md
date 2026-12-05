# PROJECT_DECISIONS.md

## Aceptadas para el MVP

1. Nombre técnico `gestor-pedidos-whatsapp`; no hay rubro, productos, tarifas o identidad visual definidos.
2. Node-RED, Evolution API, PostgreSQL, Redis, Docker Compose, Caddy, HTML/CSS/JS, Chart.js, bcryptjs y node-red-contrib-postgresql permanecen como tecnologías requeridas.
3. Una instancia PostgreSQL aloja DB de negocio y DB Evolution con usuarios/roles independientes; solo Node-RED posee rol de negocio.
4. PostgreSQL es fuente de verdad; persistencia de conversación, mensaje idempotente, pedidos, pagos y outbox. Redis solo caché Evolution.
5. Mensajes entrantes: evento, transición y outbox comercial en transacción; HTTP de envío asíncrono fuera de ella. No se promete exactamente-una-vez al proveedor.
6. WhatsApp multi-cliente por número E.164. Autorización administrativa usa usuarios/roles separados del remitente cliente.
7. Dinero en NUMERIC y cálculos del servidor/SQL; snapshots por pedido. Moneda default ARS, configurable; timezone negocio default America/Argentina/Cordoba.
8. Catálogo limpio, sin datos reales ni comerciales inventados. Semillas, si se agregan, serán inequívocamente ficticias y solo para entorno de desarrollo.
9. Solo Caddy expone puertos. Node-RED editor y Evolution se restringen a localhost/túnel administrativo; PostgreSQL/Redis solo red interna.
10. No se añade framework frontend ni proveedor de pagos. Registro de pagos significa dato manual declarado/validado por rol autorizado.
11. Integración vía Evolution/Baileys es no oficial; se desacopla el adaptador de mensajería y se documenta en sistema la atribución/aviso requerido por Evolution.

## Candidatas técnicas pendientes de prueba de integración

Consultar `VERSIONES.md`. Se pinchan tags exactos y luego digests. No se actualizan majors en automático.

## Decisiones de negocio que deben configurarse, no adivinarse

- ¿Qué campos de cliente son necesarios además del teléfono y nombre visible?
- Moneda/decimales, anticipos permitidos, regla de devolución.
- Reglas de disponibilidad y límites de cantidades.
- Fechas/días de entrega admitidos, horario de atención y fecha mínima.
- Ventana para que el cliente edite/cancele pedido confirmado.
- Si intención de pago se captura en bot; quién verifica el pago y qué comprobante (no guardar tarjeta ni datos bancarios sensibles).
- Estados extra del ciclo de preparación si el negocio los necesita.
- Roles administrativos asignados al propietario/equipo y período de sesión.
- Retención, exportación y eliminación de datos personales.
- Si el propietario puede aumentar la memoria asignada a Docker si la prueba de carga ligera excede los recursos disponibles.

El sistema debe iniciar en modo genérico sin asumir estas políticas; las operaciones afectadas se deshabilitan o quedan en revisión administrativa hasta definirlas.
