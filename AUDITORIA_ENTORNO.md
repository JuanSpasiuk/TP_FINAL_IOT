# Auditoría del entorno

**Fecha:** 2026-12-05 (America/Buenos_Aires)  
**Alcance:** inspección inicial de solo lectura para el proyecto `gestor-pedidos-whatsapp`.

## Diagnóstico

- **Sistema:** Windows 11, versión reportada por .NET `10.0.22631.0` (compilación 22631; la consulta WMI de nombre/edición fue denegada).
- **PowerShell:** 7.6.9.
- **Git:** 2.46.1.windows.1 disponible.
- **Docker Desktop:** instalado en `C:\Program Files\Docker\Docker\Docker Desktop.exe`.
- **Docker CLI:** 29.5.2.
- **Docker Compose:** v5.1.3.
- **Docker Engine:** no accesible; el pipe `//./pipe/docker_engine` no existe. El servicio `com.docker.service` figura detenido. No se pudo verificar contenedores ni imágenes.
- **WSL:** `WslService` está en ejecución; `wsl --status` y `wsl --list --verbose` devolvieron `WSL/E_ACCESSDENIED`. La integración WSL2 y las distribuciones no se pudieron comprobar.
- **Node.js:** v24.22.3 disponible desde el runtime de Codex bajo el perfil del usuario. No es una instalación de sistema confirmada.
- **npm / npx:** no encontrados en PATH.
- **Node-RED:** no encontrado en PATH.
- **ngrok:** no encontrado en PATH.
- **Puertos consultados:** no se encontraron listeners en 80, 443, 1880, 3000, 3001, 5432, 5678, 6379, 8080, 8081, 8082 ni 8443.
- **Disco C:** aproximadamente 295 GB libres en el momento de la consulta.
- **Memoria RAM:** no comprobable por restricciones de acceso a WMI.
- **Git en carpeta de trabajo actual:** la carpeta del prompt no es repositorio. Solo contiene `outputs/` y `work/`; no se encontró allí código de proyecto que pudiera alterarse.

## Requisitos cumplidos

- Git está disponible.
- Docker Desktop, Docker CLI y Compose están instalados.
- Node.js 24 está disponible en el entorno de ejecución de Codex.
- Hay espacio libre de disco suficiente para iniciar el trabajo, sujeto a una medición posterior del tamaño real de imágenes y volúmenes.

## Requisitos faltantes o pendientes de verificación

- Iniciar Docker Desktop y confirmar que Docker Engine responde.
- Verificar WSL2 y la integración de Docker Desktop con la distribución Linux seleccionada.
- Habilitar acceso de consulta suficiente para identificar edición de Windows, RAM y estado de WSL.
- Instalar/poner a disposición Node.js y npm para el proyecto si se necesita ejecutar herramientas fuera de contenedores; el runtime de Codex no se considera instalación del proyecto.
- ngrok no está instalado; se necesitará solo para pruebas de webhooks externos durante desarrollo.
- No se confirmó conectividad de red ni acceso a GitHub desde este entorno.
- No se verificó hardware/compatibilidad mínima de Docker Desktop ni las opciones de virtualización del BIOS.

## Riesgos identificados

1. Sin Docker Engine no se puede validar ni ejecutar el stack local.
2. La denegación de acceso a WSL impide confirmar la configuración necesaria de backend WSL2.
3. La ausencia de npm/Node-RED en PATH limita tareas locales; se podrá preferir un contenedor fijado una vez operativo Docker.
4. El dato de Node.js proviene del runtime de Codex y puede no estar disponible en terminales externas.
5. No se inspeccionó el repositorio de referencia ni se eligieron versiones; esas tareas pertenecen a la siguiente fase y requieren acceso de red.

## Plan de instalación

1. Abrir Docker Desktop manualmente y esperar a que indique que el motor está listo.
2. Repetir `docker info` y `docker compose version`; confirmar `wsl --status` y `wsl --list --verbose` desde una terminal autorizada.
3. Si WSL2 o la virtualización no están disponibles, diagnosticar la causa antes de cambiar componentes o instalar actualizaciones.
4. Revisar versiones vigentes y compatibilidad desde documentación oficial antes de fijar imágenes y dependencias.
5. Descargar/estudiar el repositorio de referencia sin modificarlo; mantener atribuciones si se reutiliza código permitido.
6. Crear el directorio independiente del proyecto y su repositorio Git después de definir su ubicación y comprobar el estado del directorio destino.

## Plan de desarrollo

- Fase 1: auditoría técnica del repositorio de referencia, creación del proyecto propio y registro de decisiones/versiones.
- Fase 2: cerrar arquitectura, modelo relacional, estados conversacionales, contrato API, permisos y seguridad antes de infraestructura.
- Fases 3–5: infraestructura Compose, migraciones PostgreSQL e implementación de flujos Node-RED, con verificaciones reproducibles.
- Fases 6–9: integración WhatsApp, panel administrativo, controles de seguridad, pruebas, backup/restore y preparación de despliegue.
- Fase 10: documentar limitaciones y resultados reales; distinguir explícitamente simulaciones de validación con una cuenta WhatsApp.

## Primera tarea concreta

Iniciar Docker Desktop manualmente, luego verificar que `docker info` termine correctamente y que WSL liste una distribución con versión 2. Después continuar con la Fase 1, estudiando el repositorio de referencia sin modificarlo.

## Límites de esta auditoría

No se instaló, actualizó ni eliminó software. No se inició ningún servicio ni contenedor. No se modificaron archivos del proyecto. No se probaron credenciales, WhatsApp ni datos reales. Las comprobaciones denegadas quedan pendientes, no se interpretan como evidencia de ausencia.

## Revisión posterior a abrir Docker Desktop (2026-12-05)

Docker CLI y Compose siguen disponibles (29.5.2 y v5.1.3), pero desde el entorno de esta sesión `docker info` y `docker ps` devuelven `permission denied` al conectar con `npipe:////./pipe/docker_engine`. La consulta WSL sigue devolviendo `WSL/E_ACCESSDENIED`. Por tanto, abrir la interfaz no hizo verificable el motor desde esta sesión y Docker aún no se considera validado. No se ejecutaron comandos que inicien, detengan o modifiquen servicios.

## Verificación aportada por el propietario desde PowerShell (2026-12-05)

El propietario confirmó que `docker info` responde desde su terminal. El servidor reporta Docker Engine 29.5.2, contexto `desktop-linux`, Docker Desktop sobre Linux x86_64/WSL2, kernel `6.18.58.1-microsoft-standard-WSL2`, 8 CPUs y 3.451 GiB asignados al motor. `docker ps` respondió correctamente y no hay contenedores activos (reporta uno detenido); existe una imagen. `wsl --status` indica versión predeterminada 2 y `wsl --list --verbose` muestra `docker-desktop` en ejecución con versión 2. Docker/WSL están operativos en la notebook; la sesión automatizada conserva restricciones de acceso al pipe y a WSL. El error de `docker --status` es esperable porque no es un comando Docker válido.

