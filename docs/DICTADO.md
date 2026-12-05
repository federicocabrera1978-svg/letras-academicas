# Dictado por voz (diciembre 2026)

PR `d3-dictado` → `master`. **No tiene migraciones.**

## Qué hace
- Aparece un botón **🎤 Dictar** debajo de cada campo de escritura:
  - el editor de textos (Publicar/Editar);
  - las devoluciones;
  - en foros: la consigna, los mensajes, las respuestas y la edición;
  - en debates: la descripción, los argumentos, las réplicas y la síntesis.
  No aparece en la lista de posturas ni en los campos cortos.
- Al tocarlo, el navegador pide permiso para usar el micrófono. Lo dictado se va insertando **donde está el cursor**, con espacio y
  mayúscula al empezar una oración. Mientras escucha muestra el texto parcial ("Escuchando…"). Con otro toque, o al cambiar de vista, se detiene.
- Si el navegador **no soporta** reconocimiento de voz (Firefox, por ejemplo), el botón **no aparece**.
- Idioma: `es-AR`.

## Seguridad y privacidad
- Lo dictado se inserta como **texto plano**: con `setRangeText` en los textarea y con `insertText` en Quill. Nunca se interpreta como HTML.
  Hay una prueba con `<img onerror>` dictado.
- Se respeta el `maxlength` de cada campo.
- `Permissions-Policy`: pasa de `microphone=()` a **`microphone=(self)`**. Solo esta página puede pedir el micrófono, nunca un iframe ni otro origen.
  Cámara, geolocalización, pagos y USB siguen bloqueados.
- La CSP **no cambia**. El reconocimiento lo hace el navegador por su cuenta (en Chrome/Edge, con servidores de Google/Microsoft).
  **La plataforma no graba, no sube ni guarda audio.** El botón lo aclara en su descripción emergente.
- Los botones se crean con DOM (`createElement`/`textContent`), sin `innerHTML`.

## Archivos
- `dictado.js` (nuevo): engancha los botones con un `MutationObserver` sobre la vista, así no hace falta tocar cada plantilla.
- `conversacion.css` (estilos), `index.html` (script), `index.js` (detener al navegar), `conversacion.js` (sin dictado en posturas),
  `vercel.json` (Permissions-Policy).
- `tests/e2e/e2e_dictado.js` y `tests/e2e/comun.js` (utilidades compartidas).

## Pruebas
- `e2e_dictado.js`: 19 ok. Usa un `SpeechRecognition` falso porque Chrome headless no tiene micrófono. Cubre:
  - el encabezado;
  - el editor, las devoluciones, la consigna y el mensaje del foro;
  - mayúscula y espacio;
  - el máximo de caracteres;
  - HTML dictado que queda como texto;
  - detener al cambiar de vista;
  - las posturas sin dictado;
  - un navegador sin soporte, donde no aparece ningún botón.
- Regresión: `e2e.js` 39, `e2e_foros.js` 58, `e2e_alta.js` 38. Todo ok, sin CSP ni errores JS.
- **No probado**: un micrófono real ni la calidad del reconocimiento. Conviene probarlo en el celular (Chrome Android) y en la PC (Chrome/Edge).
