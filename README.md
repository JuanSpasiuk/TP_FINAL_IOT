# gestor-pedidos-whatsapp

Sistema genérico para administrar pedidos por WhatsApp con Evolution API, Node-RED, PostgreSQL, Redis, Docker Compose y Caddy. No presupone rubro, productos, precios ni datos reales.

## Estado

Fases 0–2 completas. Infraestructura y primera migración están preparadas, pero aún no se han ejecutado. Node-RED contiene únicamente `/healthz`; todavía no hay chatbot, API administrativa ni panel funcional. Ver [estado](ESTADO_PROYECTO.md), [continuidad](CONTINUAR.md) y [tareas](TAREAS_PENDIENTES.md).

## Abrir en Visual Studio Code

Abre `gestor-pedidos-whatsapp.code-workspace`. Se recomiendan extensiones de Docker, YAML, PowerShell y PostgreSQL; los ajustes del proyecto están en `.vscode/`. No se fuerza la instalación de extensiones.

## Inicio local

Consulta [RUNBOOK.md](RUNBOOK.md) antes de iniciar servicios. En resumen, después de revisar `.env.example`, ejecutar `scripts/setup.ps1` para generar `.env`, construir la imagen de Node-RED, iniciar PostgreSQL y Redis, aplicar migraciones y luego iniciar los servicios restantes. No subir `.env`, `flows_cred.json`, QR, sesiones ni backups con información personal.

## Documentación

- Auditoría: [AUDITORIA_ENTORNO.md](AUDITORIA_ENTORNO.md)
- Diseño: [docs/DISENO_TECNICO.md](docs/DISENO_TECNICO.md)
- Análisis de referencia: [docs/ANALISIS_REFERENCIA.md](docs/ANALISIS_REFERENCIA.md)
- Arquitectura: [ARQUITECTURA.md](ARQUITECTURA.md)
- Versiones: [VERSIONES.md](VERSIONES.md)
- Pruebas: [PRUEBAS.md](PRUEBAS.md)
- Operación: [RUNBOOK.md](RUNBOOK.md)
- Decisiones: [PROJECT_DECISIONS.md](PROJECT_DECISIONS.md)
- Terceros/licencias: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)

## Límite de Evolution API

La integración prevista utiliza Baileys a través de Evolution API, no WhatsApp Business Platform oficial. Puede sufrir cambios, interrupciones o limitaciones asociadas al proveedor/canal; no se declara disponibilidad ni compatibilidad futura garantizada. Aún no se vinculó una cuenta.
