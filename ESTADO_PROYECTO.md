# Estado del proyecto

- **Objetivo:** sistema propio y genérico de pedidos por WhatsApp, con API administrativa, panel web y persistencia segura.
- **Estado general:** inicio; solo auditoría y documentación preliminar.
- **Fase actual:** Fase 2 — diseño técnico y revisión de coherencia completados; lista de versiones candidatas preparada, integración aún no probada.
- **Completadas:** Fase 0 — auditoría inicial documentada y corroborada por el propietario; Fase 1 — checkout de referencia inspeccionado, Git independiente, decisiones y candidatos; Fase 2 — arquitectura, datos, estados, API, permisos, seguridad y pruebas diseñados.
- **Pendientes:** validar combinación real de imágenes/nodos; resolver/medir presupuesto de memoria; pasar a Fase 3 (Compose, redes y servicios) y verificar cada contenedor.
- **Servicios del sistema:** ninguno instalado o iniciado para este proyecto.
- **Docker del equipo:** Engine 29.5.2; Compose v5.1.3; WSL2 disponible según salida del propietario. Motor asignado: 8 CPUs y 3.451 GiB.
- **Versiones de aplicación:** candidatas exactas documentadas en `VERSIONES.md`; falta probar integración y fijar digests.
- **Funcionalidades verificadas:** ninguna funcionalidad del producto.
- **Problemas conocidos:** acceso automatizado de Codex al pipe Docker y a WSL denegado; la RAM asignada al motor está por debajo de los 4 GB orientativos de la referencia.
- **Último commit:** `cb55606` — checkpoint documental; los documentos de Fase 1/2 y versiones tienen cambios pendientes de commit.
- **Próxima acción:** cerrar los documentos de diseño/versiones en Git; después crear el Compose mínimo y validar su sintaxis sin levantar servicios hasta acordar/verificar memoria disponible.




