(function (root) {
  'use strict';

  const shortWords = new Set('a i am an as at be by do go he if in is it me my no of oh ok on or so to up us we'.split(' '));
  let dictionary;

  function getDictionary() {
    if (dictionary) return dictionary;
    dictionary = { next: Object.create(null) };
    for (const row of englishWordFrequencies.trim().split('\n')) {
      const [frequency, ...words] = row.split(' ');
      for (const word of words) {
        if (word.length < 3 && !shortWords.has(word)) continue;
        let node = dictionary;
        for (const letter of word) {
          node = node.next[letter] ||= { next: Object.create(null) };
        }
        node.word = word;
        node.cost = 8.8 - Number(frequency) / 10;
      }
    }
    return dictionary;
  }

  function findWords(input, start, uncertain, context, fuzzy) {
    const groups = new Map();
    const stop = Math.min(input.length, start + 20);

    function add(node, end, wildcards, substituted, missingEnd = false) {
      const word = node.word;
      if (!word) return;
      const estimated = wildcards || substituted || missingEnd;
      const matched = end - start - wildcards - substituted;
      if (estimated && (matched < 2 || (wildcards === 2 && matched < 4) ||
          (substituted && matched < 3) || (missingEnd && matched < 4))) return;
      const penalty = wildcards * 0.65 + substituted * 2.1 + (missingEnd ? 2.4 : 0);
      const cost = node.cost + penalty - (estimated && context.has(word) ? 1.1 : 0);
      const match = { end, word, cost, known: true, estimated: Boolean(estimated) };
      if (!groups.has(end)) groups.set(end, []);
      groups.get(end).push(match);
    }

    function search(node, end, wildcards, substituted) {
      if (end > start) add(node, end, wildcards, substituted);
      if (end === input.length && fuzzy && !wildcards && !substituted && end - start >= 4) {
        for (const child of Object.values(node.next)) add(child, end, 0, 0, true);
      }
      if (end >= stop) return;
      const letter = input[end];
      if (node.next[letter]) search(node.next[letter], end + 1, wildcards, substituted);
      if (!fuzzy) return;
      if (letter === '?' && wildcards < 2 && !substituted) {
        for (const child of Object.values(node.next)) search(child, end + 1, wildcards + 1, false);
      } else if (uncertain.has(end) && !substituted && !wildcards) {
        for (const [other, child] of Object.entries(node.next)) {
          if (other !== letter) search(child, end + 1, 0, true);
        }
      }
    }

    search(getDictionary(), start, 0, false);
    const matches = [];
    for (const group of groups.values()) {
      const exact = group.find(match => !match.estimated);
      if (exact) {
        matches.push(exact);
        continue;
      }
      group.sort((a, b) => a.cost - b.cost);
      const best = group[0];
      const margin = context.has(best.word) ? 0.35 : best.word.length <= 4 ? 1.6 : 0.7;
      if (group.length === 1 || group[1].cost - best.cost >= margin) matches.push(best);
    }
    return matches;
  }

  function segmentToken(original, uncertain, context, fuzzy) {
    const input = original.toLowerCase();
    const path = Array(input.length + 1);
    path[input.length] = { total: 0 };
    for (let i = input.length - 1; i >= 0; i--) {
      const choices = findWords(input, i, uncertain, context, fuzzy);
      for (let end = i + 1; end <= Math.min(input.length, i + 24); end++) {
        choices.push({ end, word: original.slice(i, end), cost: 5.1 + 1.25 * (end - i) });
      }
      for (const choice of choices) {
        const next = path[choice.end];
        const touchesUnknown = (!choice.known && next.estimated) ||
          (choice.estimated && next.end !== undefined && !next.known);
        const total = choice.cost + next.total + (touchesUnknown ? 4 : 0);
        if (!path[i] || total < path[i].total) path[i] = { ...choice, total };
      }
    }
    const parts = [];
    for (let start = 0; start < input.length;) {
      const match = path[start];
      const source = original.slice(start, match.end);
      const word = match.estimated ? match.word : source;
      const last = parts.at(-1);
      if (last && !last.known && !match.known) last.word += word;
      else parts.push({ word, known: match.known, correction: match.estimated ? { from: source, to: word } : null });
      start = match.end;
    }
    return parts;
  }

  function segmentLine(line, context, fuzzy) {
    const words = [];
    const corrections = [];
    const text = line.text.replace(/[a-z0-9?]+/gi, (token, offset) => {
      if (/[0-9]/.test(token) || !/[a-z]/i.test(token)) return token;
      const uncertain = new Set((line.uncertain || []).map(index => index - offset));
      const parts = segmentToken(token, uncertain, context, fuzzy);
      for (const part of parts) {
        if (part.correction) corrections.push(part.correction);
        if (part.known && !part.correction && part.word.length >= 3) words.push(part.word.toLowerCase());
      }
      return parts.map(part => part.word).join(' ');
    });
    return { text, words, corrections };
  }

  function segmentMonomoon(lines) {
    const context = new Set();
    for (const line of lines) {
      for (const word of segmentLine(line, context, false).words) context.add(word);
    }
    const formatted = lines.map(line => segmentLine(line, context, true));
    return {
      text: formatted.map(line => line.text).join('\n'),
      corrections: formatted.flatMap(line => line.corrections),
    };
  }

  root.segmentMonomoon = segmentMonomoon;
})(globalThis);
