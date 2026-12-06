# Runbook local

Estado: los comandos son instrucciones preparadas; no se ejecutaron desde esta sesión. Ejecutar desde PowerShell en la carpeta `gestor-pedidos-whatsapp`. No borrar volúmenes ni usar `down -v`.

## Preparación inicial (solo una vez)

1. Confirma que Docker Desktop muestre Engine en ejecución.
2. Revisa `.env.example`, el mapeo de puertos y el límite de memoria de Docker Desktop.
3. Ejecuta `Set-ExecutionPolicy -Scope Process Bypass` solo si la política local bloquea el script, y luego `./scripts/setup.ps1`. El script no sobrescribe `.env`, genera credenciales, fija ACL de Windows y muestra una sola vez la contraseña aleatoria del editor. Guárdala en un gestor de contraseñas; no la pegues en el chat.
4. Construye Node-RED y los servicios DB: `docker compose build nodered postgres`.
5. Inicia bases: `docker compose up -d postgres redis`.
6. Comprueba: `docker compose ps` y `docker compose logs --tail 100 postgres redis`.
7. Ejecuta migraciones: `docker compose run --rm migrate`.
8. Si finalizan sin error, arranca la aplicación: `docker compose up -d nodered evolution caddy`.
9. Comprueba salud: `docker compose ps`; `Invoke-WebRequest http://localhost:1880/healthz`; local Caddy `http://localhost:8080`.

El servicio `migrate` usa la misma imagen construida de Node-RED y conecta como `business_migrator`; las sentencias se ejecutan con rol `business_owner`, en transacciones y con checksum SHA-256. El esquema de negocio puede ser nuevo/vacío al aplicar la primera migración. El script no toca una base existente con cambios incompatibles sin detectar checksum distinto.

## Operación cotidiana

- Ver estado: `docker compose ps`
- Seguir logs: `docker compose logs -f --tail 100 nodered evolution postgres redis caddy`
- Reiniciar solo Node-RED: `docker compose restart nodered`
- Detener servicios conservando datos: `docker compose stop`
- Iniciar: `docker compose up -d`
- Config efectiva sin levantar servicios: `docker compose config`
- Validar health endpoint: `Invoke-WebRequest http://localhost:1880/healthz`

No publiques el puerto del editor, PostgreSQL o Redis a Internet. El archivo `.env` incluye contraseñas y el hash bcrypt; no compartas su contenido. `docker compose down` mantiene volúmenes, pero no borra recursos persistentes como volúmenes.

## Evolution API / cuenta WhatsApp

La aplicación se alcanza localmente por `http://localhost:8081`; la API utiliza autenticación configurada por `.env`. No mostrar ni copiar QR, API key, cookies o archivos de instancia. No conectar número real hasta que el propietario lo autorice y revise el estado legal/operativo. La ruta exacta de creación de instancia y evento de webhook debe validarse contra la versión 2.3.8 antes de automatizarla.

## Memoria y resolución de problemas

El motor informó 3.451 GiB asignados. Arrancar primero PostgreSQL/Redis, confirmar estado, y luego el resto para observar consumo; no aumentar memoria de Docker sin medir RAM del host y cerrar aplicaciones. Si hay errores, capturar solo mensaje saneado y `docker compose ps`; nunca enviar `.env`, QR, logs con tokens ni dump de base.

## Backups

El procedimiento de backup/restore todavía no está implementado ni probado. No se debe considerar protegido un entorno con datos hasta completar dump de ambas bases, resguardo cifrado de volúmenes/configuración y ensayo de restauración. Nunca ejecutar `docker compose down -v` para diagnosticar.
