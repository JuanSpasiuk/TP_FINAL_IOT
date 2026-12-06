# VERSIONES.md — baseline del proyecto

**Consulta:** 2026-12-05; actualización de Chart.js 2026-12-06. Estas son las versiones seleccionadas por Compose y el lockfile. Los tags están fijados, aunque todavía no se sustituyeron por digests.

| Componente | Selección candidata | Motivo y riesgo pendiente |
|---|---|---|
| Node-RED | `nodered/node-red:5.0.10-24` | Confirmado en los logs compartidos por el propietario. La imagen debe reconstruirse para cargar los últimos módulos y validar compatibilidad con Node-RED 5. |
| Node.js | 24.x LTS (dentro de imagen Node-RED) | NR5 recomienda Node 24 y lo soporta. No instalar Node global para el producto. |
| Evolution API | `evoapicloud/evolution-api:v2.3.8` | El propietario reportó la versión saludable en Docker. El aviso visible para administradores está en el pie del panel y los detalles en `THIRD_PARTY_NOTICES.md`. La cuenta sigue sin vincular y el webhook debe configurarse. |
| PostgreSQL | `postgres:17.12-alpine` | Versión acordada y fijada para la base comercial y la de Evolution. El propietario informó que el servicio Docker estaba saludable y aplicó V001. No usar el PostgreSQL 19 independiente de Windows para este proyecto. |
| Redis | `redis:7.2.17-alpine` | Rama 7.2 con soporte extendido y patch de seguridad vigente; Redis 7.2 y anteriores pueden recibir parches de seguridad bajo BSD-3 según aviso del proyecto. Verificar con Evolution API en Compose. |
| Caddy | `caddy:2.11.9-alpine` | Patch estable 2.11 más reciente verificado al 5-dic-2026. |
| Chart.js | `4.6.2` | Versión actual documentada por sitio oficial; vendorizada y con licencia incluida si se distribuye localmente. |
| bcryptjs | `3.0.3` | `latest` de npm consultado; se fijará en `package-lock.json`. |
| node-red-contrib-postgresql | `0.16.2` | Publicación actual en npm; soporta consultas parametrizadas y se apoya en node-postgres. Compatibilidad NR5/integridad transaccional se validan en pruebas; las rutinas transaccionales estarán en PostgreSQL. |
| Docker Engine del equipo | `29.5.2` | Confirmado por el propietario desde PowerShell. |
| Docker Compose instalado | `5.1.3` | El equipo muestra plugin `docker compose` v5, no v2. No se recomienda downgrade; el proyecto usará Compose Specification sin campo obsoleto `version` y se validará con la CLI instalada. Registrar como diferencia del requisito nominal. |
| Plataforma Docker | Desktop Linux/WSL2, x86_64, 8 CPU, 3.451 GiB asignados | Confirmado por propietario. La memoria es menor que la recomendación orientativa de 4 GB en la referencia; antes de stack completo medir RAM real y arranque/consumo. |

## Fuentes oficiales consultadas

- Node-RED 5.0 release: https://nodered.org/blog/2026/06/09/version-5-0-released
- Node-RED Docker tags: https://github.com/node-red/node-red-docker
- Node.js releases: https://nodejs.org/en/about/previous-releases
- Evolution API releases: https://github.com/evolution-foundation/evolution-api/releases
- Evolution API 2.3.8 text-message DTO at pinned release commit: https://github.com/evolution-foundation/evolution-api/blob/182c255/src/api/dto/sendMessage.dto.ts
- Evolution API 2.3.8 webhook controller at pinned release commit: https://github.com/evolution-foundation/evolution-api/blob/182c255/src/api/integrations/event/webhook/webhook.controller.ts
- Evolution API 2.3.8 license: https://github.com/evolution-foundation/evolution-api/blob/2.3.8/LICENSE
- Evolution API 2.3.8 Dockerfile: https://github.com/evolution-foundation/evolution-api/blob/2.3.8/Dockerfile
- PostgreSQL version support: https://www.postgresql.org/support/versioning/
- Redis release/support: https://github.com/redis/redis/releases and https://github.com/redis/redis/security
- Caddy releases: https://github.com/caddyserver/caddy/releases
- Chart.js docs: https://www.chartjs.org/docs/latest/api/
- bcryptjs npm: https://www.npmjs.com/package/bcryptjs
- node-red-contrib-postgresql npm: https://www.npmjs.com/package/node-red-contrib-postgresql

No se consumen etiquetas `latest` en Compose. Antes de producción se volverá a revisar advisories de seguridad, soporte, changelog y digests exactos; no se actualizarán majors automáticamente.
