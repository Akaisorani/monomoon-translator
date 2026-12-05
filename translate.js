(function (root) {
  'use strict';

  const encoder = new TextEncoder();
  const byteLimit = 500;
  const entities = { amp: '&', apos: "'", gt: '>', lt: '<', nbsp: ' ', quot: '"' };

  function splitForTranslation(text) {
    const chunks = [];
    const words = text.match(/\s+|\S+/gu) || [];
    let chunk = '';
    let bytes = 0;
    for (const word of words) {
      const size = encoder.encode(word).length;
      if (bytes + size > byteLimit && chunk.trim()) {
        chunks.push(chunk.trim());
        chunk = '';
        bytes = 0;
      }
      if (!chunk && !word.trim()) continue;
      if (size > byteLimit) {
        if (!word.trim()) continue;
        for (const letter of word) {
          const length = encoder.encode(letter).length;
          if (bytes + length > byteLimit) {
            chunks.push(chunk);
            chunk = '';
            bytes = 0;
          }
          chunk += letter;
          bytes += length;
        }
      } else {
        chunk += word;
        bytes += size;
      }
    }
    if (chunk.trim()) chunks.push(chunk.trim());
    return chunks;
  }

  function unescapeEntities(text) {
    return text.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (original, entity) => {
      if (!entity.startsWith('#')) return Object.hasOwn(entities, entity) ? entities[entity] : original;
      const point = entity[1].toLowerCase() === 'x' ? parseInt(entity.slice(2), 16) : Number(entity.slice(1));
      return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : original;
    });
  }

  async function requestTranslation(text, signal) {
    const url = new URL('https://api.mymemory.translated.net/get');
    url.search = new URLSearchParams({ q: text, langpair: 'en|zh-CN' });
    let response;
    try {
      response = await fetch(url, {
        signal: AbortSignal.any([signal, AbortSignal.timeout(18000)]),
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
      });
    } catch (error) {
      if (signal.aborted) throw error;
      throw new Error('无法连接翻译服务，请检查网络后重试。');
    }
    const data = await response.json().catch(() => null);
    if (response.status === 429 || Number(data?.responseStatus) === 429 || data?.quotaFinished) {
      throw new Error('MyMemory 的免费额度已用完，请稍后再试。');
    }
    const output = data?.responseData?.translatedText;
    if (!response.ok || Number(data?.responseStatus) !== 200 || typeof output !== 'string' || !output.trim()) {
      throw new Error('翻译服务暂时没有返回译文，请稍后重试。');
    }
    return unescapeEntities(output);
  }

  async function translateMonomoon(text, signal) {
    const translated = [];
    let lines = [];

    async function translateParagraph() {
      for (const chunk of splitForTranslation(lines.join('\n'))) {
        translated.push(await requestTranslation(chunk, signal));
      }
      lines = [];
    }

    for (const line of text.trim().split(/\r?\n/)) {
      if (/[a-z]/i.test(line)) lines.push(line);
      else {
        await translateParagraph();
        translated.push(line.trim());
      }
    }
    await translateParagraph();
    return translated.join('\n');
  }

  root.translateMonomoon = translateMonomoon;
})(globalThis);
