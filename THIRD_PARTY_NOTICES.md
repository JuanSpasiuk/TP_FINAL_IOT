# Avisos de componentes de terceros

El proyecto nuevo no reutiliza lógica de aplicación del repositorio de referencia. Para fijar exactamente las dependencias de Node-RED, se adaptó el `package-lock.json` de `yon026/dulce-cloe-pedidos-mvp` a las mismas versiones directas `bcryptjs 3.0.3` y `node-red-contrib-postgresql 0.16.2`; contiene metadatos de resolución. Código de aplicación y flujos nuevos son propios.

Repositorio de origen: https://github.com/yon026/dulce-cloe-pedidos-mvp
Licencia del lockfile de referencia: MIT. El resto de dependencias conserva sus licencias propias, registradas en el lockfile y sus paquetes.

MIT License

Copyright (c) 2026 Yonathan Acuña

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## Obligaciones de Evolution API

La versión candidata 2.3.8 declara Apache-2.0 con condiciones adicionales. El sistema deberá mostrar claramente a administradores que utiliza Evolution API y conservar sus avisos. No se integrará el frontend Evolution en el panel propio. Revisar el texto íntegro en https://github.com/evolution-foundation/evolution-api/blob/2.3.8/LICENSE antes de redistribuir.

## Chart.js 4.6.2

El panel sirve localmente el bundle UMD de Chart.js 4.6.2 para los gráficos administrativos. Chart.js se distribuye bajo MIT; se conserva el aviso íntegro junto al archivo en `web/assets/chart-LICENSE.md`.
