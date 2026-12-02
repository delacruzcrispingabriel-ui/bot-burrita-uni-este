
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { parseArgs } = require('node:util');
const { uppercaseInstruction, readUppercaseAnswer } = require('./uppercase-prompt');

const configPath = path.join(__dirname, 'config.json');
if (!fs.existsSync(configPath)) {
  console.error('❌ No se encontró config.json. Crea el archivo con tus datos.');
  process.exit(1);
}
const config = JSON.parse(fs.readFileSync(configPath, 'utf-8'));

let args;
try {
  ({ values: args } = parseArgs({ options: {
    url: { type: 'string' },
    practicar: { type: 'boolean' },
    whatsapp: { type: 'boolean' },
    login: { type: 'boolean' },
    test: { type: 'boolean' },
    'test-discord': { type: 'boolean' }
  } }));
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
const formUrl = args.url ?? config.formUrl;

const BOT_PROFILE_DIR = path.join(__dirname, '.bot-chrome-profile');

const LOG_FILE = path.join(__dirname, 'bot-log.txt');


function log(msg) {
  const line = `[${timeStr()}] ${msg}`;
  console.log(line);
  try {
    fs.appendFileSync(LOG_FILE, line + '\n');
  } catch {  }
}

function timeStr() {
  return new Date().toLocaleString('es-PE', { timeZone: 'America/Lima' });
}

function checkBotProfile() {
  const destDefault = path.join(BOT_PROFILE_DIR, 'Default');
  const cookiesFile = path.join(destDefault, 'Cookies');

  if (!fs.existsSync(destDefault)) {
    fs.mkdirSync(destDefault, { recursive: true });
  }

  const hasSession = fs.existsSync(cookiesFile);
  if (!hasSession) {
    log('⚠️  El perfil del bot NO tiene sesión de Google.');
    log('   Se intentará relogin automático si la sesión está expirada.');
  } else {
    log('✅ Perfil del bot encontrado con sesión existente.');
  }
  return hasSession;
}

async function waitForLoginIfNeeded(page, context) {
  const url = page.url();
  const isLoginPage =
    url.includes('accounts.google.com') ||
    url.includes('login.microsoftonline.com') ||
    url.includes('/ServiceLogin') ||
    url.includes('signin/oauth');

  if (!isLoginPage) return null;

  log('🔐 Sesión expirada: Google redirigió a login.');
  log('   Abriendo Chrome visible para que puedas iniciar sesión...');

  await notifyDiscord([
    '🔐 **SESIÓN EXPIRADA - Acción requerida**',
    'Google cerró tu sesión universitaria.',
    '👉 **Abre la laptop y haz login en Chrome** (ya está abierto)',
    'El bot esperará hasta 10 minutos y luego continuará solo.',
    `⏰ ${timeStr()}`
  ].join('\n'));

  try {
    await page.goto('https://accounts.google.com', { timeout: 15000 });
  } catch {  }

  log('⏳ Esperando que inicies sesión... (máx. 10 minutos)');
  log('   El bot continuará automáticamente cuando detecte que ya estás logueado.');

  const maxLoginWaitMs = 10 * 60 * 1000;
  const loginStart = Date.now();

  while (Date.now() - loginStart < maxLoginWaitMs) {
    await page.waitForTimeout(3000);
    const currentUrl = page.url();
    const stillOnLogin =
      currentUrl.includes('accounts.google.com') ||
      currentUrl.includes('login.microsoftonline.com') ||
      currentUrl.includes('/ServiceLogin') ||
      currentUrl.includes('signin/oauth');

    if (!stillOnLogin) {
      log('✅ Login detectado. Continuando con el formulario...');
      await notifyDiscord(`✅ **Login exitoso** - Bot retomando...\n⏰ ${timeStr()}`);
      return true;
    }

    const elapsed = Math.round((Date.now() - loginStart) / 1000);
    process.stdout.write(`\r   ⏳ Esperando login... ${elapsed}s / 600s   `);
  }

  log('❌ Timeout esperando login. El bot no pudo continuar.');
  await notifyDiscord(`❌ **Timeout de login** - No se detectó sesión en 10 minutos.\n⏰ ${timeStr()}`);
  return false;
}

async function notifyDiscord(message) {
  if (!config.discordWebhookUrl || config.discordWebhookUrl === 'PEGAR_TU_WEBHOOK_AQUI') {
    log('⚠️  Discord webhook no configurado. Saltando notificación.');
    return;
  }

  try {
    const response = await fetch(config.discordWebhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: '🤖 Bot UNI',
        content: message
      })
    });

    if (response.ok) {
      log('✅ Notificación enviada a Discord.');
    } else {
      log(`❌ Error al enviar a Discord: ${response.status} ${response.statusText}`);
    }
  } catch (err) {
    log(`❌ Error de red al enviar a Discord: ${err.message}`);
  }
}

function questionByTitle(page, title) {
  return page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: title }) });
}

async function fillTextField(page, questionText, value) {
  log(`   📝 Llenando ${questionText}`);
  await fillQuestionInput(questionByTitle(page, questionText), value);
}

async function fillQuestionInput(questionBlock, value) {
  const input = questionBlock.locator('input[type="text"], input[type="number"], textarea');
  await input.waitFor({ state: 'visible', timeout: 10000 });
  await input.fill(value);
}

async function selectDropdown(page, questionText, optionText) {
  log(`   📝 Seleccionando "${questionText}" → "${optionText}"`);
  const dropdown = questionByTitle(page, questionText).getByRole('listbox');
  await dropdown.waitFor({ state: 'visible', timeout: 10000 });
  const visibleOptions = dropdown.locator('[role="option"]:visible');
  const selectedOptions = dropdown.locator('[role="option"][aria-selected="true"]:visible');
  const value = optionText.replace(/["\\]/g, '\\$&').replace(/\r\n|\r|\n/g, '\\a ');
  const savedValue = dropdown.locator(`[role="option"][data-value="${value}"]`);
  const desiredOption = savedValue.or(dropdown.getByRole('option', { name: optionText, exact: true }));
  const selection = desiredOption.and(selectedOptions).first();

  try {
    const expanded = await dropdown.getAttribute('aria-expanded');
    if (expanded === 'false' && await selection.isVisible()) return;
    if (expanded === null) {
      await dropdown.click();
    } else if (expanded === 'false') {
      const opened = dropdown.and(page.locator('[aria-expanded="true"]'));
      try {
        await selectedOptions.first().press('Space', { timeout: 2000 });
        await opened.waitFor({ state: 'visible', timeout: 2500 });
      } catch {
        if (await dropdown.getAttribute('aria-expanded') === 'false') await dropdown.click();
        await opened.waitFor({ state: 'visible', timeout: 5000 });
      }
    }
    await desiredOption.and(visibleOptions).first().click({ timeout: 8000 });
    if (expanded !== null) {
      await dropdown.and(page.locator('[aria-expanded="false"]')).waitFor({ state: 'visible', timeout: 5000 });
      await selection.waitFor({ state: 'visible', timeout: 5000 });
    }
  } catch (error) {
    throw new Error(`No pude seleccionar «${optionText}» en el desplegable de Facultad.`, { cause: error });
  }
  log(`   ✅ Facultad seleccionada: ${optionText}`);
}

async function selectAnswer(page, questionText, optionText) {
  log(`   📝 Seleccionando ${optionText}`);
  const questionBlock = questionByTitle(page, questionText);

  const name = { name: optionText, exact: true };
  const option = questionBlock.getByRole('radio', name).or(questionBlock.getByRole('checkbox', name));
  await markOption(page, option);
}

async function markOption(page, option) {
  const checked = await option.getAttribute('aria-checked', { timeout: 5000 });
  if (checked === null) {
    await option.check({ timeout: 5000 });
  } else if (checked !== 'true') {
    await option.click({ timeout: 5000 });
    await option.and(page.locator('[aria-checked="true"]')).waitFor({ state: 'visible', timeout: 5000 });
  }
}

async function registerEmail(page, expectedEmail) {
  const escapedEmail = expectedEmail.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const label = new RegExp(`^Registrar\\s+${escapedEmail}\\s+como\\s+el\\s+correo\\b`, 'i');
  const checkbox = page.getByRole('checkbox', { name: label });
  await markOption(page, checkbox).catch((error) => {
    throw new Error('No se pudo marcar el correo configurado. Verifica la cuenta activa y la casilla del formulario.', { cause: error });
  });
}

function validateFormData(formData) {
  const requiredFields = [
    'correoElectronico', 'apellidoPaterno', 'apellidoMaterno', 'nombres',
    'codigoAlumno', 'facultad', 'numeroCelular', 'genero'
  ];
  for (const field of requiredFields) {
    if (typeof formData?.[field] !== 'string' || !formData[field].trim()) {
      throw new Error(`Completa formData.${field} en config.json.`);
    }
  }
  if (!['varon', 'mujer'].includes(formData.genero)) {
    throw new Error('Usa "varon" o "mujer" en formData.genero, según la opción del formulario.');
  }
}

async function fillForm(page, formData) {
  const uppercaseQuestion = questionByTitle(page, uppercaseInstruction);
  await uppercaseQuestion.waitFor({ state: 'visible', timeout: 10000 });
  const uppercaseAnswer = readUppercaseAnswer(await uppercaseQuestion.innerText());
  if (!uppercaseAnswer) {
    throw new Error('No encontré el texto que pide la pregunta de mayúsculas. Revisa cómo está escrita.');
  }

  await registerEmail(page, formData.correoElectronico);
  await fillQuestionInput(uppercaseQuestion, uppercaseAnswer);
  log(`   📝 Texto en mayúsculas: ${uppercaseAnswer}`);
  await fillTextField(page, /Apellidos?\s+paterno/i, formData.apellidoPaterno);
  await fillTextField(page, /Apellidos?\s+materno/i, formData.apellidoMaterno);
  await fillTextField(page, /^\s*Nombres\b/i, formData.nombres);
  await fillTextField(page, /C[oó]digo\s+UNI/i, formData.codigoAlumno);
  await fillTextField(page, /N[uú]mero\s+de\s+celular/i, formData.numeroCelular);
  await selectAnswer(page, /Recuerde que si no se encuentra/i, 'Entendido');
  await selectAnswer(page, /Qu[eé]\s+g[eé]nero\s+eres/i, formData.genero);
  await selectDropdown(page, /^\s*FACULTAD\b/i, formData.facultad);
}

async function practice() {
  const context = await launchChrome();
  const page = context.pages()[0] || await context.newPage();
  try {
    if (args.url) {
      validateFormData(config.formData);
      await page.goto(formUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await fillForm(page, config.formData);
    } else {
      const { practiceHtml, demoFormData } = require('./practice-form');
      await page.setContent(practiceHtml, { waitUntil: 'domcontentloaded' });
      await fillForm(page, demoFormData);
    }
    log('✅ Práctica completada. Revisa los campos y cierra Chrome para terminar.');
    await context.waitForEvent('close', { timeout: 0 });
  } finally {
    await context.close();
  }
}

async function fillFromWhatsApp() {
  const { waitForWhatsAppLink, googleFormUrl } = require('./whatsapp-link');
  validateFormData(config.formData);
  const chatName = typeof config.whatsappChat === 'string' && config.whatsappChat.trim();
  if (!chatName) throw new Error('Escribe el nombre exacto del chat en whatsappChat dentro de config.json.');

  const context = await launchChrome();
  try {
    const chatPage = context.pages()[0] || await context.newPage();
    const link = await waitForWhatsAppLink(chatPage, chatName, config.maxWaitMinutes, log);
    const formPage = await context.newPage();
    try {
      await formPage.goto(link, { waitUntil: 'domcontentloaded', timeout: 30000 });
      if (!googleFormUrl(formPage.url(), false)) {
        throw new Error('El enlace no abrió un Google Form. Revisa el enlace y la sesión de Google del bot.');
      }
      await fillForm(formPage, config.formData);
      log('✅ Formulario rellenado. Revisa las respuestas y pulsa Enviar cuando quieras.');
    } catch (error) {
      log(`❌ ${error.message}`);
      log('El formulario queda abierto para que revises o termines los campos a mano.');
      process.exitCode = 1;
    }
    if (!formPage.isClosed()) await formPage.waitForEvent('close', { timeout: 0 });
  } finally {
    await context.close();
  }
}

async function launchChrome(headless = false) {
  const context = await chromium.launchPersistentContext(BOT_PROFILE_DIR, {
    headless: headless,
    ...(config.chromePath ? { executablePath: config.chromePath } : { channel: 'chrome' }),
    args: [
      '--disable-blink-features=AutomationControlled',
      '--start-maximized',
      '--no-first-run',
      '--no-default-browser-check'
    ],
    viewport: null
  });

  return context;
}

function sleepPC(delaySec) {
  log(`💤 La laptop entrará en suspensión en ${delaySec} segundos...`);
  setTimeout(() => {
    try {
      execSync('rundll32.exe powrprof.dll,SetSuspendState 0,1,0');
    } catch (err) {
      try {
        execSync('shutdown /h');
      } catch (err2) {
        console.error(`❌ Error al suspender: ${err2.message}`);
      }
    }
  }, delaySec * 1000);
}

(async () => {
  console.log('');
  console.log('╔══════════════════════════════════════════════════╗');
  console.log('║     🎯 BOT FRANCOTIRADOR UNI - v1.1             ║');
  console.log('║     Automatizador de Google Forms                ║');
  console.log('║     Lista Puente Piedra - UNI                    ║');
  console.log('╚══════════════════════════════════════════════════╝');
  console.log('');
  log(`⏰ Iniciado: ${timeStr()}`);
  if ((!args.practicar && !args.whatsapp) || args.url) log(`🌐 URL: ${formUrl}`);
  log(`💤 Auto-apagado: ${config.autoShutdownAfterSuccess ? 'SÍ' : 'NO'}`);
  console.log('');

  if (args.login) {
    log('🔐 MODO LOGIN: Abriendo Chrome para que inicies sesión...');
    console.log('');
    console.log('   👉 INSTRUCCIONES:');
    console.log('   1. Se abrirá Chrome con un perfil limpio');
    console.log('   2. Inicia sesión con la cuenta universitaria que usará el formulario');
    console.log('   3. Una vez logueado, cierra Chrome normalmente');
    console.log('   4. ¡Listo! El bot recordará tu sesión para siempre');
    console.log('');
    try {
      const context = await launchChrome();
      const loginPage = context.pages()[0] || await context.newPage();
      await loginPage.goto('https://accounts.google.com');
      log('⏳ Esperando a que cierres Chrome después de iniciar sesión...');
      await context.waitForEvent('close', { timeout: 0 }).catch(() => {});
      console.log('');
      log('✅ ¡Sesión guardada! Ahora puedes ejecutar: node bot.js');
    } catch (err) {
      log(`❌ Error: ${err.message}`);
    }
    process.exit(0);
  }

  if (args.test) {
    log('🧪 MODO TEST: Solo verificando que Chrome se abre correctamente...');
    try {
      const context = await launchChrome();
      const testPage = context.pages()[0] || await context.newPage();
      await testPage.goto(formUrl);
      log('✅ Chrome se abrió correctamente. Verificando formulario...');

      await testPage.waitForTimeout(3000);
      const closedEN = await testPage.getByText('This form is no longer accepting responses').isVisible().catch(() => false);
      const closedES = await testPage.getByText('Ya no se aceptan respuestas').isVisible().catch(() => false);

      if (closedEN || closedES) {
        log('🔒 Formulario está CERRADO (correcto, se detecta bien).');
      } else {
        log('🟢 Formulario parece estar ABIERTO (o no se detectó el texto de cerrado).');
      }

      log('   Cerrando en 5 segundos...');
      await testPage.waitForTimeout(5000);
      await context.close();
      log('✅ Test completado exitosamente.');
    } catch (err) {
      log(`❌ Error al abrir Chrome: ${err.message}`);
    }
    process.exit(0);
  }

  if (args['test-discord']) {
    log('🧪 MODO TEST DISCORD: Enviando mensaje de prueba...');
    await notifyDiscord('🧪 **Test de Discord** - Si ves este mensaje, el webhook funciona correctamente! 🎉');
    process.exit(0);
  }

  if (args.practicar || args.whatsapp) {
    try {
      if (args.whatsapp) await fillFromWhatsApp();
      else await practice();
    } catch (error) {
      log(`❌ ${error.message}`);
      process.exitCode = 1;
    }
    return;
  }

  const { formData } = config;
  try {
    validateFormData(formData);
  } catch (error) {
    log(`❌ ${error.message}`);
    process.exit(1);
  }

  log('━━━ FASE 0: Laptop encendida ━━━');
  await notifyDiscord([
    '🟢 **Laptop ENCENDIDA**',
    `⏰ ${timeStr()}`,
    '🎯 Iniciando Bot Francotirador UNI...',
    '📋 Próximo paso: abrir Chrome y monitorear formulario'
  ].join('\n'));

  log('━━━ FASE 1: Abriendo Chrome ━━━');
  let context;
  let page;

  try {
    context = await launchChrome();
    page = context.pages()[0] || await context.newPage();
    checkBotProfile();
    log('✅ Chrome abierto con perfil del bot.');
  } catch (err) {
    log(`❌ Error al abrir Chrome: ${err.message}`);
    await notifyDiscord(`❌ **Error al abrir Chrome**\n\`\`\`${err.message}\`\`\`\n⏰ ${timeStr()}`);
    if (config.autoShutdownAfterSuccess) {
      shutdownPC(config.shutdownDelaySeconds);
    }
    process.exit(1);
  }

  try {
    log('🌐 Navegando al formulario...');
    await page.goto(formUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
    log('✅ Página cargada.');

    const didRelogin = await waitForLoginIfNeeded(page, context);
    if (didRelogin === false) {
      log('❌ Abortando: no se pudo iniciar sesión en el tiempo límite.');
      await context.close();
      if (config.autoShutdownAfterSuccess) sleepPC(config.shutdownDelaySeconds || 60);
      process.exit(1);
    }
    if (didRelogin === true) {
      log('🌐 Redirigiendo al formulario tras login...');
      await page.goto(formUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
      log('✅ Formulario cargado después del login.');
    }

    console.log('');
    log('━━━ FASE 2: Bucle Francotirador ━━━');
    log('🔍 Monitoreando formulario. Recargando cada segundo...');
    log('   El formulario se habilita manualmente ~7:00 PM (máx 7:00:10)');

    let isClosed = true;
    const startTime = Date.now();
    const maxWaitMs = config.maxWaitMinutes * 60 * 1000;
    let reloadCount = 0;

    while (isClosed) {
      const elapsed = Date.now() - startTime;
      if (elapsed > maxWaitMs) {
        const msg = `⚠️ **TIMEOUT**: El formulario no se abrió después de ${config.maxWaitMinutes} minutos.`;
        log(`❌ ${msg}`);
        await notifyDiscord(`${msg}\n⏰ ${timeStr()}`);
        await context.close();
        if (config.autoShutdownAfterSuccess) {
          await notifyDiscord(`💤 **Laptop se apagará** en ${config.shutdownDelaySeconds}s (timeout)\n⏰ ${timeStr()}`);
          shutdownPC(config.shutdownDelaySeconds);
        }
        process.exit(1);
      }

      const closedEN = await page.getByText('This form is no longer accepting responses').isVisible().catch(() => false);
      const closedES = await page.getByText('Ya no se aceptan respuestas').isVisible().catch(() => false);
      const closedES2 = await page.getByText('Este formulario ya no acepta respuestas').isVisible().catch(() => false);

      const currentUrl = page.url();
      const urlSaysClosed = currentUrl.includes('closedform');

      if (closedEN || closedES || closedES2 || urlSaysClosed) {
        reloadCount++;
        const elapsedSec = Math.round(elapsed / 1000);
        process.stdout.write(`\r   🔄 Recarga #${reloadCount} | Tiempo: ${elapsedSec}s | Formulario CERRADO...   `);
        await page.waitForTimeout(config.refreshIntervalMs);
        await page.reload({ waitUntil: 'domcontentloaded' });
      } else {
        isClosed = false;
      }
    }

    console.log('');
    console.log('');
    log('🎉 ¡¡¡EL FORMULARIO SE ABRIÓ!!!');
    log(`   Recargas necesarias: ${reloadCount}`);
    log(`   Tiempo de espera: ${Math.round((Date.now() - startTime) / 1000)}s`);
    await notifyDiscord([
      '🟢 **¡FORMULARIO ABIERTO!** 🎯',
      `🔄 Recargas: ${reloadCount}`,
      `⏰ ${timeStr()}`,
      '📝 Procediendo a llenar campos...'
    ].join('\n'));

    await page.waitForTimeout(1500);

    console.log('');
    log('━━━ FASE 3: Llenando el formulario ━━━');
    log('   (El orden de las preguntas no importa, se buscan por texto)');

    await fillForm(page, formData);

    console.log('');
    log('✅ Todos los campos llenados correctamente.');

    await page.waitForTimeout(500);

    console.log('');
    log('━━━ FASE 4: Enviando formulario ━━━');

    const submitButton = page.locator('div[role="button"]').filter({ hasText: 'Enviar' });
    await submitButton.waitFor({ state: 'visible', timeout: 5000 });
    await submitButton.click();
    log('   📤 Click en "Enviar"...');

    await page.waitForTimeout(3000);

    const successText = await page.getByText('Se registró tu respuesta').isVisible().catch(() => false);
    const successTextEN = await page.getByText('Your response has been recorded').isVisible().catch(() => false);

    const formSent = successText || successTextEN;

    if (formSent) {
      console.log('');
      console.log('╔══════════════════════════════════════════════════╗');
      console.log('║   ✅ ¡¡FORMULARIO ENVIADO EXITOSAMENTE!!        ║');
      console.log('╚══════════════════════════════════════════════════╝');
      console.log('');
    } else {
      console.log('');
      log('⚠️  No se detectó el mensaje de confirmación.');
      log('   Puede que se haya enviado igualmente. Revisa el log.');
    }

    console.log('');
    log('━━━ FASE 5: Notificación ━━━');

    const totalTime = Math.round((Date.now() - startTime) / 1000);

    if (formSent) {
      await notifyDiscord([
        '✅ **¡FORMULARIO ENVIADO EXITOSAMENTE!** 🎉🎉🎉',
        '',
        `👤 **Alumno:** ${formData.nombres} ${formData.apellidoPaterno} ${formData.apellidoMaterno}`,
        `🏛️ **Facultad:** ${formData.facultad}`,
        `🔢 **Código:** ${formData.codigoAlumno}`,
        `📱 **Celular:** ${formData.numeroCelular}`,
        '',
        `🔄 **Recargas:** ${reloadCount}`,
        `⏱️ **Tiempo total:** ${totalTime}s`,
        `⏰ **Hora de envío:** ${timeStr()}`
      ].join('\n'));
    } else {
      await notifyDiscord([
        '⚠️ **Formulario enviado pero SIN confirmación visual**',
        'Puede que se haya enviado correctamente. Verifica manualmente.',
        `⏰ ${timeStr()}`
      ].join('\n'));
    }

    await page.waitForTimeout(5000);

  } catch (err) {
    console.error('');
    log(`❌ ERROR DURANTE LA EJECUCIÓN: ${err.message}`);
    log(`Stack: ${err.stack}`);

    await notifyDiscord([
      '❌ **ERROR en el Bot**',
      `\`\`\`${err.message}\`\`\``,
      `⏰ ${timeStr()}`
    ].join('\n'));
  } finally {
    try {
      await context.close();
      log('🔒 Chrome cerrado.');
    } catch {  }

    if (config.autoShutdownAfterSuccess) {
      console.log('');
      log('━━━ FASE 6: Suspensión automática ━━━');
      const delaySec = config.shutdownDelaySeconds || 60;
      await notifyDiscord([
        `💤 **Laptop entrará en SUSPENSIÓN** en ${delaySec} segundos`,
        '_(Se despertará sola mañana a las 6:58 PM)_',
        `⏰ ${timeStr()}`
      ].join('\n'));
      sleepPC(delaySec);
    }

    console.log('');
    log('👋 Bot finalizado.');
  }
})();
