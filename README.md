# KioscoBot

KioscoBot es un proyecto académico de automatización para responder consultas de clientes de un kiosco por WhatsApp. Integra BuilderBot, Node-RED, MySQL y HTTP/webhooks. La inteligencia artificial prevista colaborará con la interpretación del mensaje, mientras que los datos comerciales deberán provenir exclusivamente de MySQL.

## Problema y objetivos

El problema abordado es la dificultad de responder de forma rápida y consistente preguntas sobre catálogo y servicios del kiosco. El objetivo es automatizar esas consultas y centralizar la información comercial en una base de datos, evitando inventar precios, existencias, promociones u otros datos.

## Arquitectura

WhatsApp → BuilderBot → HTTP/webhook → Node-RED → MySQL e IA → Node-RED → BuilderBot → WhatsApp.

- **BuilderBot:** recibe mensajes de WhatsApp y reenvía la consulta al webhook.
- **Node-RED:** valida y coordina las solicitudes HTTP y las consultas a MySQL.
- **MySQL:** fuente de verdad para productos, precios y stock, además de categorías, promociones, perfil del comercio y medios de pago.
- **IA generativa:** está prevista para interpretar consultas; todavía no está configurada ni conectada.
- **HTTP/webhooks:** conectan BuilderBot con Node-RED. El endpoint local del catálogo es POST /api/kioscobot/messages.

El alcance es integración y automatización de servicios. No incluye sensores, ESP32/ESP8266, MQTT, domótica ni hardware.

## Base de datos

La base kioscobot contiene seis tablas: categories, products, stock, promotions, store_profile y payment_methods. La cuenta de aplicación verificada tiene permiso de lectura sobre esta base. No se incluyen credenciales.

Hay cuatro productos de demostración activos para pruebas locales: agua mineral, gaseosa cola, alfajor y papas fritas, con precios y existencias marcados como [DEMO]. Son datos ficticios, no información de un comercio real. Deben reemplazarse o desactivarse antes de atender clientes. No se cargaron horarios ni ubicación ficticios; promociones y medios de pago de demostración permanecen inactivos.

## Estado de implementación al 2 de diciembre de 2026

### Verificado

- Node-RED está disponible localmente en el puerto 1880 y contiene una pestaña KioscoBot separada del flujo existente Flujo 1.
- MySQL está disponible localmente en el puerto 3306; Node-RED está conectado a MySQL.
- POST /api/kioscobot/messages respondió HTTP 200 para consultas de prueba de agua, gaseosa, alfajor y papas fritas, devolviendo los datos de demostración almacenados en MySQL.
- El archivo de BuilderBot pasó node --check. El código reenvía el texto recibido a Node-RED y devuelve la respuesta del catálogo.

### Pendiente

- BuilderBot no está ejecutándose en este momento y no se probó una conversación real de WhatsApp.
- La sesión local de Baileys existe, pero su indicador registered es false. Se agregó una protección de inicio que detiene el bot antes de cargar Baileys o generar un QR cuando la sesión no aparece registrada. La prueba del guard terminó con ese bloqueo esperado y no alteró los 1.610 archivos de sesión. La vinculación actual debe aclararse antes de iniciar el bot.
- La IA aún no está configurada; no se guardaron claves ni se activó un servicio pago.
- Faltan datos comerciales reales confirmados (productos, precios, stock, promociones, horarios, ubicación y medios de pago).
- La búsqueda de catálogo actual compara texto de forma literal y puede no reconocer algunas variantes de una consulta.
- Ngrok se configuró previamente para exponer Node-RED. La autenticación del editor sigue pendiente; no usar esa exposición con datos reales hasta asegurarla.
- No se realizó una prueba integral WhatsApp → BuilderBot → Node-RED → MySQL → WhatsApp.

## Ejemplo de respuesta local

Una solicitud POST con {"message":"agua"} devolvió:

> Agua mineral 500 ml [DEMO]: 1.500,00 ARS; stock: 12.

Este resultado confirma el webhook y la consulta local a MySQL, pero no verifica WhatsApp ni la IA.

## Documentación local

La bitácora y el documento de continuidad se mantienen localmente en esta carpeta y no forman parte de la entrega pública. El esquema y la carga de datos de demostración están en database/.

## Publicación académica

El repositorio académico existente TP_FINAL_IOT se usará para la entrega. Debe contener exclusivamente este archivo README.md; no publicar código fuente, flujos, SQL, bitácoras, documentación de continuidad, credenciales, claves, logs ni sesiones de WhatsApp.


