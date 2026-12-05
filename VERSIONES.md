# VERSIONES.md — combinación candidata

**Consulta:** 2026-12-05. Son versiones candidatas para probar, no una afirmación de que el stack ya fue instalado o validado en conjunto. Se deben fijar tags inmutables/digests al construir imágenes y confirmar la compatibilidad de Evolution API y los nodos Node-RED en integración antes de dar por terminada Fase 3.

| Componente | Selección candidata | Motivo y riesgo pendiente |
|---|---|---|
| Node-RED | `nodered/node-red:5.0.10-24` | Node-RED 5 es la rama activa; la imagen usa Node 24. Probar `node-red-contrib-postgresql` 0.16.2 con NR5 antes de cerrar. |
| Node.js | 24.x LTS (dentro de imagen Node-RED) | NR5 recomienda Node 24 y lo soporta. No instalar Node global para el producto. |
| Evolution API | `evoapicloud/evolution-api:v2.3.8` | Último patch publicado de la rama 2.3 consultado, corrige incidentes Baileys; usa Node 24 en su Dockerfile. 2.4.0 requiere activación en servidor de licencias, dependencia operativa que se evita en este primer MVP. La versión 2.3.8 también exige avisar claramente a administradores sobre el uso de Evolution API; añadir aviso visible y THIRD_PARTY_NOTICES. Mantener revisión de seguridad y reevaluar 2.4 antes de producción. |
| PostgreSQL | `postgres:17.12-alpine` | Rama soportada hasta nov-2029, patch reciente y mayor madurez que 19.0 (liberado el 19-nov-2026). Evita asumir soporte de Prisma/Evolution para el major recién salido. |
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
- Evolution API 2.3.8 license: https://github.com/evolution-foundation/evolution-api/blob/2.3.8/LICENSE
- Evolution API 2.3.8 Dockerfile: https://github.com/evolution-foundation/evolution-api/blob/2.3.8/Dockerfile
- PostgreSQL version support: https://www.postgresql.org/support/versioning/
- Redis release/support: https://github.com/redis/redis/releases and https://github.com/redis/redis/security
- Caddy releases: https://github.com/caddyserver/caddy/releases
- Chart.js docs: https://www.chartjs.org/docs/latest/api/
- bcryptjs npm: https://www.npmjs.com/package/bcryptjs
- node-red-contrib-postgresql npm: https://www.npmjs.com/package/node-red-contrib-postgresql

No se consumen etiquetas `latest` en Compose. Antes de producción se volverá a revisar advisories de seguridad, soporte, changelog y digests exactos; no se actualizarán majors automáticamente.
