# Bitácora

## 2026-12-05

- Ejecutada auditoría de entorno de solo lectura y guardada en `AUDITORIA_ENTORNO.md`.
- El propietario confirmó mediante PowerShell que Docker Engine 29.5.2 funciona en contexto `desktop-linux`, `docker ps` responde y WSL2 está activo. La sesión Codex no tiene acceso directo al pipe Docker ni a WSL.
- Inspeccionados README, licencia MIT, política de seguridad, avisos de terceros, Compose, variables de ejemplo, arquitectura, base de datos, configuración WhatsApp, flujos Node-RED, Caddyfile y dependencias de la referencia.
- Hallazgo: la referencia describe un MVP centrado en pastelería y una única línea autorizada; no se trasladarán su marca, catálogo, modelo ni esos límites al producto genérico.
- Hallazgo de recursos: Docker tiene 3.451 GiB asignados y la referencia menciona 4 GB como recomendación orientativa, no certificada.
- No se clonó ni modificó el repositorio de referencia. No se implementaron ni probaron componentes del producto.
