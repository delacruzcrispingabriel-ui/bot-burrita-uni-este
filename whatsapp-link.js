function googleFormUrl(value, allowShortLink = true) {
  let url;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;

  const shortLink = allowShortLink && url.hostname === 'forms.gle' && /^\/[\w-]+\/?$/.test(url.pathname);
  const responseLink = url.hostname === 'docs.google.com'
    && /^\/forms\/(?:u\/\d+\/)?d\/(?:e\/)?[\w-]+\/viewform\/?$/.test(url.pathname);
  if (!shortLink && !responseLink) return null;
  url.hash = '';
  return url.href;
}

function findNewForm(previousMessages, messages) {
  const lastId = previousMessages.at(-1)?.id;
  const lastIndex = messages.findIndex(({ id }) => id === lastId);
  if (lastIndex < 0) return null;

  const freshLinks = messages.slice(lastIndex + 1).flatMap(({ links }) => links.map((link) => googleFormUrl(link)));
  return freshLinks.find(Boolean) ?? null;
}

function messageMinute(value) {
  const parts = /^(\d{1,2}):(\d{2})\s*(?:([ap])\.?\s*m\.?)?$/i.exec(value ?? '');
  if (!parts) return null;
  const hours = Number(parts[1]);
  const minutes = Number(parts[2]);
  if (hours > 23 || minutes > 59 || (parts[3] && (hours < 1 || hours > 12))) return null;
  const hour = parts[3] ? hours % 12 + (parts[3].toLowerCase() === 'p' ? 12 : 0) : hours;
  return hour * 60 + minutes;
}

function findAppendedForm(previousLinks, links, startedAt, now = new Date()) {
  function firstRecentForm(after) {
    const start = startedAt.getHours() * 60 + startedAt.getMinutes();
    const elapsedMinutes = Math.floor((now.getTime() - startedAt.getTime()) / 60_000) + 1;
    const fresh = links.slice(after).find(({ minute }) => minute === null ||
      (minute - start + 1440) % 1440 <= elapsedMinutes);
    return fresh?.url ?? null;
  }

  if (!previousLinks.length) return firstRecentForm(0);

  for (let count = Math.min(previousLinks.length, links.length); count > 0; count--) {
    const offset = previousLinks.length - count;
    if (links.slice(0, count).every(({ url, minute }, index) => {
      const previous = previousLinks[offset + index];
      return url === previous.url && minute === previous.minute;
    })) {
      return firstRecentForm(count);
    }
  }
  return null;
}

async function waitForWhatsAppLink(page, chatName, maxWaitMinutes, log) {
  const timeout = maxWaitMinutes * 60_000;
  if (!Number.isFinite(timeout) || timeout <= 0) {
    throw new Error('Configura maxWaitMinutes con un número mayor que cero.');
  }

  const conversation = page.locator('#main, main, [role="main"]');
  async function snapshot() {
    const state = await conversation.evaluateAll((panels, expectedName) => {
      function normalizeName(value) {
        return value.normalize('NFC')
          .replace(/[\p{Cf}\p{Extended_Pictographic}\uFE0E\uFE0F]/gu, '')
          .replace(/\s+/gu, ' ')
          .replace(/\s*([/\p{Pd}])\s*/gu, '$1')
          .trim();
      }

      const wanted = normalizeName(expectedName);
      function matchesName(element) {
        return [element.title, element.getAttribute('aria-label'), element.textContent]
          .some((value) => value && normalizeName(value) === wanted);
      }

      const panel = panels.find((candidate) => {
        const headers = candidate.querySelectorAll('header, [role="banner"], [data-testid="conversation-header"]');
        return Array.from(headers).some((header) => header.getClientRects().length &&
          [header, ...header.querySelectorAll('[title], [aria-label], [dir], span')]
            .some((element) => element.getClientRects().length && matchesName(element)));
      });
      if (!panel) return null;

      const linkSelector = 'a[href], [role="link"]';
      const readLink = (anchor) => [anchor.getAttribute('href'), anchor.textContent.trim()];
      const clockPattern = /^\d{1,2}:\d{2}\s*(?:[ap]\.?\s*m\.?)?$/i;
      function nearbyClock(anchor) {
        let node = anchor.parentElement;
        for (let depth = 0; node && node !== panel && depth < 8; depth++, node = node.parentElement) {
          const clocks = new Set(Array.from(node.querySelectorAll('time, span'))
            .filter((element) => !element.childElementCount)
            .map((element) => element.textContent.trim())
            .filter((value) => clockPattern.test(value)));
          if (clocks.size === 1) return [...clocks][0];
          if (clocks.size > 1) break;
        }
        return null;
      }
      const messages = new Map();
      for (const node of panel.querySelectorAll('[data-id], [data-message-id]')) {
        const id = node.getAttribute('data-id') || node.getAttribute('data-message-id');
        if (!id) continue;
        const received = node.closest('.message-in') || node.querySelector('.message-in');
        const sent = node.closest('.message-out') || node.querySelector('.message-out');
        if (!received && !sent && !/^(?:true|false)_/.test(id)) continue;

        const incoming = received || (!sent && id.startsWith('false_') ? node : null);
        const links = incoming
          ? Array.from(incoming.querySelectorAll(linkSelector)).flatMap(readLink)
          : [];
        messages.set(id, { id, links });
      }
      const visibleLinks = Array.from(panel.querySelectorAll(linkSelector))
        .filter((anchor) => anchor.getClientRects().length &&
          !anchor.closest('header, [role="banner"], .message-out, [data-id^="true_"], [data-message-id^="true_"]'))
        .map((anchor) => ({ candidates: readLink(anchor), clock: nearbyClock(anchor) }));
      const hasMessageArea = Boolean(panel.querySelector(
        '[role="log"], [data-pre-plain-text], [data-testid="msg-container"], .message-in, .message-out'
      ));
      return { messages: [...messages.values()], visibleLinks, hasMessageArea };
    }, chatName);

    if (!state) return null;
    const links = state.visibleLinks.flatMap(({ candidates, clock }) => {
      const url = candidates.map((link) => googleFormUrl(link)).find(Boolean);
      return url ? [{ url, minute: messageMinute(clock) }] : [];
    });
    return { messages: state.messages, links, ready: Boolean(state.messages.length || state.hasMessageArea || links.length) };
  }

  log(`Abre «${chatName}» en WhatsApp Web y deja el chat en sus mensajes más recientes.`);
  await page.goto('https://web.whatsapp.com/', { waitUntil: 'domcontentloaded', timeout: 30000 });
  const startDeadline = Date.now() + timeout;
  let previous = await snapshot();
  let lastStatus;
  let stableChecks = 0;
  while (stableChecks < 3 && Date.now() < startDeadline) {
    const status = previous?.ready ? 'cargando' : previous === null ? 'chat' : 'mensajes';
    if (status !== lastStatus) {
      const messages = {
        chat: 'Aún no detecto el encabezado del grupo. Ábrelo en la ventana de WhatsApp Web del bot.',
        mensajes: 'Grupo reconocido. Aún no puedo leer mensajes recientes. Ve al final del chat.',
        cargando: 'Grupo reconocido. Esperando que cargue el historial del chat.'
      };
      log(messages[status]);
      lastStatus = status;
    }
    await page.waitForTimeout(1000);
    const current = await snapshot();
    stableChecks = current?.ready && JSON.stringify(current) === JSON.stringify(previous) ? stableChecks + 1 : 0;
    previous = current;
  }
  if (stableChecks < 3) {
    throw new Error(previous
      ? 'Reconocí el nombre del chat, pero no pude leer sus mensajes. Deja abierto el chat en sus mensajes recientes.'
      : 'No pude reconocer el chat configurado. Revisa el nombre del grupo y que esté abierto en WhatsApp Web.');
  }

  const startedAt = new Date();
  log(`Esperando un enlace nuevo durante ${maxWaitMinutes} minutos.`);
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    await page.waitForTimeout(Math.min(1000, Math.max(0, deadline - Date.now())));
    const current = await snapshot();
    if (!current?.ready) {
      previous = null;
      continue;
    }
    if (!previous) {
      previous = current;
      continue;
    }

    const link = previous.messages.length && current.messages.length
      ? findNewForm(previous.messages, current.messages)
      : findAppendedForm(previous.links, current.links, startedAt);
    if (link) {
      log('Detecté un enlace nuevo de Google Forms. Abriendo el formulario.');
      return link;
    }
    previous = current;
  }
  throw new Error('No apareció un enlace nuevo de Google Forms en el chat dentro del plazo.');
}

module.exports = { findAppendedForm, findNewForm, googleFormUrl, messageMinute, waitForWhatsAppLink };
