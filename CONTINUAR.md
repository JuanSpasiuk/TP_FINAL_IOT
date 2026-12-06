# Continuar

## Punto actual

El dueño ejecutó `scripts/setup.ps1` dos veces. En ambos intentos Docker construyó `gestor-pedidos-nodered:5.0.10-24` y `npm ci` finalizó.

1. Primer intento: el entorno PowerShell/.NET no soportó `RandomNumberGenerator.Fill`; se reemplazó por `RandomNumberGenerator.Create().GetBytes()`.
2. Segundo intento: PowerShell quitó comillas del JavaScript enviado mediante `node -e`; el hash bcrypt falló.
3. Corrección actual: `nodered/scripts/hash-password.cjs` evita código inline. El Dockerfile lo copia a la imagen; `setup.ps1` lo invoca como archivo y pasa el secreto por stdin.

El `.env` no existe en el workspace después de los intentos; no se produjo contraseña inicial utilizable, ni se iniciaron servicios del stack, ni se aplicaron migraciones. Los cambios del tercer arreglo todavía no han sido probados por el propietario.

## Próximo paso exacto

Desde la raíz del proyecto en PowerShell, ejecutar otra vez:

```powershell
.\scripts\setup.ps1
```

El build reconstruirá la imagen por el nuevo archivo. Si termina, conservar la contraseña inicial localmente y no compartirla. Definir el puerto para Caddy en esa consola (`$env:HTTP_PORT="8090"`) antes de los siguientes comandos. Después iniciar PostgreSQL/Redis, aplicar migración con `docker compose run --rm migrate`, revisar salud y recién entonces levantar Node-RED, Evolution y Caddy. `ngrok http 8090` solo debe correrse cuando `http://localhost:8090` ya responda.

No exponer Node-RED en `1880` con ngrok. Los webhooks de Evolution a Node-RED se comunican usando el DNS interno de Docker, no requieren túnel público.

## Situación del código

- Fases 0–2 completas; ver `ESTADO_PROYECTO.md`.
- Compose, imágenes fijadas, archivo de setup y esquema SQL inicial están preparados.
- Node-RED únicamente expone endpoint `/healthz`; el chatbot, API, auth y panel aún no están implementados.
- Consultar `TAREAS_PENDIENTES.md`, `BITACORA.md`, `PRUEBAS.md` y `RUNBOOK.md` antes de reanudar.
- No hay commits para los cambios de infraestructura recientes. `.env` y secretos no deben entrar en Git.
