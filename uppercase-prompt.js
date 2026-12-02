const uppercaseInstruction = /(?:escribe|escriba)\s+(?:la\s+siguiente\s+(?:palabra|frase)|el\s+siguiente\s+(?:ejemplo|texto))\s+en\s+may[uú]sculas?\b/iu;

function readUppercaseAnswer(text) {
  const instruction = uppercaseInstruction.exec(text);
  if (!instruction) return null;

  const phrase = text.slice(instruction.index + instruction[0].length)
    .replace(/^\s*[:：]?\s*\*?\s*/u, '')
    .replace(/(?:^|\r?\n)[^\S\r\n]*(?:Tu respuesta|Your answer)\s*$/iu, '')
    .replace(/\s*\*\s*$/u, '')
    .trim()
    .replace(/[^\S\r\n]*\r?\n\s*/gu, ' ')
    .replace(/^(?:"(.+)"|“(.+)”|«(.+)»|‘(.+)’|'(.+)')$/u, '$1$2$3$4$5');
  return /[\p{L}\p{N}]/u.test(phrase) ? phrase.toLocaleUpperCase('es-PE') : null;
}

module.exports = { uppercaseInstruction, readUppercaseAnswer };
