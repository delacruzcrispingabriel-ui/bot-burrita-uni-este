# Bot Burrita UNI

Automatiza el llenado de un formulario de Google Forms con Node.js y Playwright. El modo WhatsApp espera un enlace nuevo en el grupo configurado, rellena el formulario y lo deja abierto para que lo revises y envíes.

Las preguntas se identifican por su título, las opciones por su texto y el ejemplo de mayúsculas se lee del formulario. El modo de práctica usa datos ficticios con preguntas y opciones en orden variable.

## Instalación

1. Clona el repositorio
2. Instala las dependencias:
   ```bash
   npm ci
   ```
3. Copia `config.example.json` como `config.json`. Completa `formData` para rellenar formularios reales y `formUrl` si usas un enlace fijo.
   - Deja `chromePath` vacío si Google Chrome está instalado en su ubicación habitual. Escribe la ruta al ejecutable si usas una instalación personalizada.
   - `correoElectronico` debe coincidir con la cuenta de Google que aparece en la casilla **Registrar … como el correo**.
   - Escribe ambos apellidos por separado y pon solo tu primer nombre en `nombres`.
   - En `facultad`, copia el texto exacto de la opción del desplegable.
   - En `genero`, escribe `varon` o `mujer`, tal como aparecen en el formulario.
   - El bot selecciona **Entendido**. En la pregunta de mayúsculas, lee el ejemplo del formulario y lo convierte a mayúsculas, aunque tenga varias palabras.
4. Ejecuta el inicio de sesión por única vez:
   ```bash
   npm run login
   ```

## Uso manual

Para comprobar que Chrome abre el formulario sin enviar una respuesta, ejecuta `npm run test-chrome`.

Practica con un formulario local, datos ficticios y un ejemplo variable para escribir en mayúsculas:

```bash
npm run practicar
```

Para probar que los campos se llenan en un formulario real abierto, pasa su enlace a la práctica. El bot deja Chrome abierto para que puedas revisar los campos y cerrarlo:

```bash
npm run practicar -- --url "ENLACE_DEL_FORMULARIO"
```

Cuando te llegue un enlace nuevo, puedes rellenar y enviar ese formulario sin editar `config.json`:

```bash
npm start -- --url "ENLACE_DEL_DÍA"
```

`npm start` usa el enlace guardado en `config.json`:
```bash
npm start
```

Para probar que el Discord Webhook funciona:
```bash
npm run test-discord
```

## Enlaces diarios de WhatsApp

1. En `config.json`, pon el nombre exacto del grupo o del chat en `whatsappChat`. Por ejemplo, `"whatsappChat": "Movilidad UNI"`.
2. Haz el inicio de sesión de Google con `npm run login` la primera vez.
3. Antes de las 7 p. m., ejecuta `npm run whatsapp`. Vincula WhatsApp Web con tu teléfono si hace falta, abre el chat indicado y deja la vista en los mensajes recientes.
4. Cuando la terminal indique que está esperando un enlace, el bot buscará un Google Forms nuevo en los mensajes que lleguen durante `maxWaitMinutes`. Abre y rellena el formulario en otra pestaña para que puedas revisarlo y pulsar **Enviar**.

Con este modo debes abrir el chat antes de que llegue el mensaje. Para usar un enlace que ya llegó, cópialo y pásalo a `npm run practicar -- --url "ENLACE"`.

## Programación Automática (Windows Task Scheduler)

El programador original ejecuta `npm start` con la `formUrl` de `config.json`. Usa `npm run whatsapp` si el enlace cambia cada día y llega por WhatsApp.
Para configurar que el bot se ejecute de forma desatendida a una hora específica (por ejemplo, 6:58 PM) e incluso despierte tu computadora:

1. Ejecuta el archivo `setup-scheduler.bat` como Administrador.

*Nota: Para que el auto-despertar funcione, tu laptop debe estar conectada a la corriente y la configuración de energía de Windows debe tener habilitados los "Wake Timers".*

## Stack
- Node.js
- Playwright (Automatización Chromium)

## Créditos

Basado en el [proyecto original](https://github.com/delacruzcrispingabriel-ui/bot-burrita-uni), con autoría original de Jean Paul Tomas Beltran Mendoza.
