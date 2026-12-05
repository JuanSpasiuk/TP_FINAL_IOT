# Tareas pendientes

## Prioridad alta

- [x] Inspección preliminar de documentación, Compose y flujos disponible públicamente.
- [x] Revisar checkout de referencia: SQL, flujo/export, configuración, frontend, scripts, documentación de seguridad, mantenimiento y licencias.
- [x] Registrar patrones, brechas, licencia y separación de todo contenido comercial en `docs/ANALISIS_REFERENCIA.md`.
- [x] Se preguntó por el uso mensual disponible; el propietario no puede consultarlo y pidió continuar.
- [x] Completar preparación y fuentes oficiales de versiones candidatas (sin asegurar aún compatibilidad de integración).
- [x] Completar diseño de arquitectura, modelo, estados, API, permisos, seguridad y plan de pruebas con revisión interna de coherencia.

## Pendientes de hardware/entorno

- [ ] Decidir si se asigna más memoria a Docker (actualmente 3.451 GiB) tras cerrar aplicaciones y revisar consumo; verificar impacto antes de cambiar configuración.
- [ ] Medir RAM disponible del host; la consulta automatizada fue denegada.
- [ ] Mantener el proceso verificable: el propietario ejecutará comandos Docker cuando el acceso del agente siga bloqueado.

## Próximo hito\n\n- [ ] Validar configuración Compose y construir/iniciar un servicio por vez; antes revisar RAM disponible y el consumo observado.\n- [ ] Si la memoria asignada a Docker no alcanza, detenerse y documentar el límite antes de ampliar o rediseñar.\n\n## Sin iniciar

- [ ] Infraestructura, persistencia, Node-RED, Evolution API, panel, seguridad, pruebas, backup/restore y preparación de despliegue.



