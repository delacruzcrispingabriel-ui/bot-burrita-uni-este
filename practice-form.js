const { randomInt } = require('node:crypto');

const demoFormData = {
  correoElectronico: 'prueba@example.com',
  apellidoPaterno: 'Calixto',
  apellidoMaterno: 'Guevara',
  nombres: 'Carlos',
  codigoAlumno: '20260123A',
  facultad: 'Ingeniería Civil',
  numeroCelular: '900000000',
  genero: 'varon'
};

const examples = ['apoyenconlachocoburra', 'yamete kudasai', 'mañana hay movilidad', 'universidad de ingeniería', 'apellidos paterno'];
const example = examples[randomInt(examples.length)];

function shuffled(items) {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index--) {
    const swapWith = randomInt(index + 1);
    [result[index], result[swapWith]] = [result[swapWith], result[index]];
  }
  return result;
}

const textQuestions = ['Apellidos paterno', 'Apellidos materno', 'Nombres', 'Código UNI', 'Número de Celular'];
const cards = [
  ...textQuestions.map((title) => `<div role="listitem"><h2>${title}</h2><input aria-label="${title}" type="text"></div>`),
  `<div role="listitem"><h2>FACULTAD</h2>
    <div role="listbox" aria-label="FACULTAD">
      <button type="button" aria-expanded="false">Elige una opción</button>
      ${shuffled(['Ingeniería Civil', 'Facultad de Ciencias']).map((name) => `<button type="button" role="option" hidden>${name}</button>`).join('')}
    </div>
  </div>`,
  `<div role="listitem"><h2>Recuerde que si no se encuentra al momento en que se les llama, perderá su sitio.</h2>
    <label><input type="checkbox"> Entendido</label>
  </div>`,
  `<div role="listitem"><h2>¿Qué genero eres?</h2>
    ${shuffled(['varon', 'mujer']).map((name) => `<label><input type="radio" name="genero"> ${name}</label>`).join('')}
  </div>`,
  `<div role="listitem"><h2>Escribe el siguiente ejemplo en mayúscula:</h2><strong>${example}</strong>
    <input aria-label="Respuesta en mayúsculas" type="text">
  </div>`
];

const practiceHtml = `<!doctype html>
<html lang="es">
<meta charset="utf-8">
<title>Práctica local del bot</title>
<style>
  body { font: 16px system-ui, sans-serif; background: #f5f5f5; margin: 24px auto; max-width: 640px; padding: 0 16px; }
  [role=listitem], .email { background: white; border-radius: 8px; margin: 12px 0; padding: 16px; }
  h2 { font-size: 1rem; margin: 0 0 8px; }
  input[type=text] { display: block; margin-top: 8px; font: inherit; padding: 6px; width: min(300px, 90%); }
  button { font: inherit; }
  [role=option] { display: block; margin-top: 4px; }
  [hidden] { display: none; }
</style>
<h1>Práctica local</h1>
<p>Las preguntas y opciones salen en distinto orden. Revisa el llenado con datos ficticios.</p>
<div class="email"><label><input type="checkbox"> Registrar ${demoFormData.correoElectronico} como el correo que se incluirá al enviar mi respuesta</label></div>
<div role="list">
  ${shuffled(cards).join('\n  ')}
</div>
<script>
  const listbox = document.querySelector('[role=listbox]');
  const toggle = listbox.querySelector('button');
  const options = [...listbox.querySelectorAll('[role=option]')];
  function setExpanded(expanded) {
    toggle.setAttribute('aria-expanded', expanded);
    options.forEach((option) => { option.hidden = !expanded; });
  }
  listbox.addEventListener('click', (event) => {
    if (options.includes(event.target)) {
      toggle.textContent = event.target.textContent;
      setExpanded(false);
    } else {
      setExpanded(toggle.getAttribute('aria-expanded') === 'false');
    }
  });
</script>
</html>`;

module.exports = { demoFormData, practiceHtml };
