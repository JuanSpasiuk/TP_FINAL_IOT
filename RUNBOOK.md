# Runbook local

Los comandos se ejecutan en PowerShell desde la carpeta del proyecto. El motor de negocio es PostgreSQL **17.12 dentro de Docker Compose**. No compartas el archivo `.env` ni borres los volúmenes persistentes.

## Estado conocido

El propietario ya ejecutó setup y V001 se aplicó anteriormente. El 2026-12-06 se aplicaron V002/V003/V004, se creó el OWNER `admin`, se desplegó el panel de clientes y los cinco servicios aparecieron saludables. Se preserva la contraseña actual del editor Node-RED. No vuelvas a ejecutar setup ni cambies credenciales para actualizar la imagen.

## Actualizar backend y esquema

```powershell
docker compose build nodered postgres
docker compose up -d postgres redis
docker compose run --rm migrate
docker compose up -d --force-recreate nodered evolution caddy
docker compose ps
```

La tarea `migrate` lee las migraciones en orden, comprueba el checksum de las ya aplicadas e instala las pendientes. Una migración ya registrada no debe editarse. No uses `docker compose down -v`.

El primer usuario administrativo se crea una sola vez con un prompt seguro que no muestra la contraseña:

```powershell
docker compose run --rm -it --entrypoint node nodered /opt/gestor-deps/provision-admin.cjs
```

Luego abre `http://localhost:8090` en este entorno. El valor Compose por defecto es `8080`; el `.env` local del propietario configura `8090`. El editor de Node-RED está en `http://localhost:1880`; los servicios lo mantienen ligado a localhost. El endpoint de salud es `http://localhost:1880/healthz`.

## Uso del panel

1. Inicia sesión en `http://localhost:8090` como `admin` con la contraseña entregada al propietario. Si en otra instalación todavía no existe el OWNER, ejecútalo con el prompt interactivo:

   ```powershell
   docker compose run --rm -it --entrypoint node nodered /opt/gestor-deps/provision-admin.cjs
   ```
2. Crea productos y variantes de muestra con su moneda y precio.
3. Edita cada variante y carga su stock real. Campo vacío significa “sin seguimiento”; `0` significa agotado. No se inicializa stock automáticamente porque la base no conoce las cantidades físicas existentes.
4. Comprueba que el catálogo aparezca y cambia/archiva un producto de prueba.
5. Revisa la lista de pedidos y sus detalles; los pedidos se crean por la conversación de WhatsApp.

El panel permite buscar clientes por nombre o teléfono y consultar el historial paginado. OWNER/ADMIN pueden actualizar el nombre visible; el cambio compara el valor anterior y audita solo el campo, sin copiar el nombre al log. También permite registrar pagos/reembolsos y dejar su confirmación/rechazo a OWNER/ADMIN. Todavía no incluye informes reales.

## Vincular Evolution API

Inicia sesión en el panel local como OWNER/ADMIN. La tarjeta **WhatsApp de prueba** tiene el botón **Crear instancia y mostrar QR**. Al usarlo, el sistema consulta Evolution y crea la instancia configurada (`EVOLUTION_INSTANCE_NAME`) con Baileys si aún no existe; si existe desconectada, solicita su QR de conexión. La API key permanece dentro del contenedor y el QR solo se entrega al panel autenticado con `no-store`; no lo copies, captures ni publiques. Escanéalo desde WhatsApp en el teléfono de prueba. No uses el número principal para las primeras pruebas.

La API Evolution también está disponible en `http://localhost:8081`, pero no compartas la API key. El contenedor no trae una pantalla de administrador de instancias; usa el panel de este proyecto para generar el QR.

Después de escanearlo y que la instancia aparezca conectada, configura su webhook interno:

```powershell
docker compose run --rm --entrypoint node nodered /opt/gestor-deps/configure-evolution-webhook.cjs
```

El webhook configurado usa la red de Compose (`http://nodered:1880/webhook/evolution`) y los eventos `MESSAGES_UPSERT`; no hace falta ngrok para este camino local. Después verifica la recepción con un número de prueba. Node-RED procesa eventos entrantes y crea respuestas en la outbox.

El envío saliente queda pausado por defecto (`EVOLUTION_SEND_ENABLED=false`). En este entorno el propietario lo dejó habilitado (`EVOLUTION_SEND_ENABLED=true`) después de probar recepción y autorizar las respuestas; los mensajes se envían automáticamente a quienes escriben a la instancia conectada. Para volver a pausarlo, cambia únicamente esa variable en `.env` a `false` y recrea Node-RED:

En reposo, el bot inicia solo ante saludos (por ejemplo `hola` o `buenas`), comandos directos (`MENU`, `CATALOGO`, `CARTA`) o una consulta/intención de compra (por ejemplo “¿me pasás el catálogo?”, “¿qué tienen?” o “quiero hacer un pedido”). Los demás mensajes y los mensajes sin texto se ignoran mientras no haya una conversación activa. En medio de un pedido sigue contestando las opciones y datos que necesita para completarlo.

El diálogo de pedidos pregunta si se desea envío a domicilio o retiro por tienda. Para envíos solicita dirección; luego ofrece los métodos de `business_settings.payment_methods` (actualmente Efectivo y Transferencia), muestra el resumen y espera `CONFIRMAR`.

Al confirmar, se descuenta en forma atómica el stock de las variantes que tengan cantidad configurada. Si no alcanza para algún producto, no se confirma el pedido ni se descuenta ninguna cantidad. `CANCELAR` durante el borrador no modifica stock; cancelar desde el panel un pedido previamente confirmado devuelve las unidades que ese pedido había descontado.

```powershell
docker compose up -d --force-recreate nodered
```

No cambies contraseñas ni pegues líneas de `.env` aquí. La respuesta exitosa del proveedor significa que Evolution aceptó el mensaje, no que fue leído.

## Operación diaria

```powershell
docker compose ps
docker compose logs --tail 100 nodered evolution postgres redis caddy
docker compose restart nodered
```

Detener conservando datos: `docker compose stop`. Volver a iniciar: `docker compose up -d`. Los puertos de PostgreSQL y Redis no se publican en Windows. No expongas el editor Node-RED ni uses ngrok para puertos internos.

## Recuperación y respaldos

El proyecto incluye scripts para exportar ambas bases, el volumen de sesiones de Evolution y la configuración, y para validar la recuperación en bases/volumen Docker temporales. Aún hay que ejecutar el procedimiento con una frase de cifrado elegida por el propietario antes de declarar el backup operativo.

Crear un respaldo cifrado desde una terminal interactiva en la raíz del proyecto:

```powershell
node .\scripts\backup.cjs
```

La frase se solicita dos veces sin eco; el script no la guarda en `.env`, argumentos, logs ni manifiesto. El directorio bajo `backups/` contiene los dumps PostgreSQL custom, el tar del volumen `evolution_instances`, el tar de configuración (incluye `.env`) y un manifiesto SHA-256. Cada archivo está cifrado con AES-256-GCM y una clave derivada mediante scrypt. `backups/` está excluido de Git. Conserva la frase separada del equipo; sin ella no se recupera el archivo.

Validar el respaldo restaurándolo de forma aislada:

```powershell
node .\scripts\restore-check.cjs .\backups\<carpeta-del-respaldo>
```

El verificador comprueba los hashes, descifra los archivos temporalmente, restaura cada base en nombres aleatorios `gpw_restore_check_*`, restaura el tar de Evolution en un volumen `gestor_restore_check_*` y valida el archivo de configuración. El script elimina solo esas bases y ese volumen temporal. No restaura sobre `postgres_data`, `evolution_instances` ni otros volúmenes activos. Si el comando se interrumpe, revisa `docker ps -a`, `docker volume ls` y `pg_database` para retirar únicamente recursos con el prefijo `restore_check` del intento, después de comprobarlos.

Para retirar el conjunto de datos ficticios de métricas sin tocar otros registros, consulta la sección “Si todavía no se vinculó WhatsApp” en `docs/GUIA_DEMO_PROFESOR.md`.

Un dump se considera operativo solo después de ejecutar `restore-check.cjs` sin errores y guardar el resultado. No uses `docker compose down -v` para probar recuperación.
