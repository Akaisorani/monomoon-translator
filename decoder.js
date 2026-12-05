(function (root) {
  'use strict';

  const popcount = new Uint8Array(1 << 13);
  for (let i = 1; i < popcount.length; i++) popcount[i] = popcount[i >> 1] + (i & 1);

  function compile(masks, includeCompressed = false) {
    const entries = Object.entries(masks).map(([name, mask]) => [name, mask.split('/'), 0]);
    if (includeCompressed) {
      for (const [name, rows] of entries.slice()) {
        if (!/^[a-z]$/.test(name) || rows.length !== 7) continue;
        const variants = new Set();
        for (let row = 0; row < 6; row++) {
          const combined = [...rows[row]].map((pixel, x) => pixel === '#' ? pixel : rows[row + 1][x]).join('');
          variants.add([...rows.slice(0, row), combined, ...rows.slice(row + 2)].join('/'));
          variants.add(rows.filter((_, index) => index !== row).join('/'));
        }
        for (const variant of variants) entries.push([name, variant.split('/'), 0.09]);
      }
    }
    return entries.map(([name, rows, penalty]) => {
      const width = rows[0].length;
      const bits = rows.map(row => [...row].reduce((value, pixel, x) => {
        return value | (pixel === '#' ? 1 << x : 0);
      }, 0));
      return {
        name, char: name[0], width, height: rows.length, bits, penalty,
        anchor: rows[0].indexOf('#'), mask: (1 << width) - 1,
        ink: bits.reduce((sum, row) => sum + popcount[row], 0),
      };
    });
  }

  function smallDigit(mask) {
    return mask.split('/').filter((row, y) => y % 2 === 0).map(row => {
      return [...row].filter((pixel, x) => x % 2 === 0).join('');
    }).join('/');
  }

  const digits = {};
  for (const char of '345679') digits[char] = smallDigit(glyphMasks.chart[char]);
  const fonts = [compile({ ...digits, ...glyphMasks.game }), compile(glyphMasks.chart)];
  const compressed = compile(glyphMasks.game, true).filter(glyph => glyph.penalty);

  function getGray(data, width, height) {
    const gray = new Uint8Array(width * height);
    for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
      const alpha = data[p + 3] / 255;
      gray[i] = (3 * data[p] + 5 * data[p + 1] + 2 * data[p + 2]) * alpha / 10;
    }
    return gray;
  }

  function gridModes(gray, width, height, offsetX, offsetY) {
    const horizontal = new Float64Array(width);
    const vertical = new Float64Array(height);
    for (let y = 1; y < height; y++) {
      for (let x = 1; x < width; x++) {
        const i = y * width + x;
        horizontal[x] += Math.max(0, Math.abs(gray[i] - gray[i - 1]) - 5);
        vertical[y] += Math.max(0, Math.abs(gray[i] - gray[i - width]) - 5);
      }
    }

    function findPhase(edges, scale, offset) {
      const bins = new Float64Array(scale);
      let sum = 0;
      for (let i = 0; i < edges.length; i++) {
        bins[(i + offset) % scale] += edges[i];
        sum += edges[i];
      }
      const maximum = Math.max(...bins);
      const edge = bins.indexOf(maximum);
      const phase = (edge + Math.floor(scale / 2) - offset % scale + scale) % scale;
      return { phase, strength: maximum / Math.max(1, sum) };
    }

    const modes = [];
    for (let scale = 2; scale <= 16; scale++) {
      const x = findPhase(horizontal, scale, offsetX);
      const y = findPhase(vertical, scale, offsetY);
      const strength = (x.strength + y.strength) / 2;
      if (strength >= Math.max(0.31, 1 / scale + 0.10)) {
        modes.push({ step: scale, x: x.phase, y: y.phase, strength });
      }
    }
    modes.sort((a, b) => (b.strength + Math.log2(b.step) * 0.13) -
      (a.strength + Math.log2(a.step) * 0.13));
    return [...modes.slice(0, 3), { step: 1, x: 0, y: 0, strength: 0 }];
  }

  function sampleGrid(gray, width, height, mode) {
    const cols = Math.ceil((width - mode.x) / mode.step);
    const rows = Math.ceil((height - mode.y) / mode.step);
    const pixels = new Uint8Array(cols * rows);
    for (let j = 0; j < rows; j++) {
      const start = (mode.y + j * mode.step) * width + mode.x;
      for (let i = 0; i < cols; i++) pixels[j * cols + i] = gray[start + i * mode.step];
    }
    return { cols, rows, pixels };
  }

  // Outlined text can use a nearly background-colored fill surrounded by a much darker stroke.
  function isolateFill(grid) {
    const histogram = new Uint32Array(256);
    for (const pixel of grid.pixels) histogram[pixel]++;
    const total = grid.pixels.length;
    const background = histogram.indexOf(Math.max(...histogram));
    if (histogram[background] < total * 0.42) return null;
    const fill = Array.from(histogram.keys()).filter(value => {
      const distance = Math.abs(value - background);
      return distance >= 2 && distance <= 6 && histogram[value] >= total * 0.035 &&
        histogram[value] <= histogram[background] * 0.5;
    }).sort((a, b) => histogram[b] - histogram[a])[0];
    if (fill === undefined) return null;
    const hasOutline = histogram.some((count, value) => {
      return count >= total * 0.07 && (value - background) * (fill - background) < -16;
    });
    if (!hasOutline) return null;
    return { ...grid, pixels: grid.pixels.map(pixel => pixel === fill ? 255 : 0) };
  }

  function findGlyphs(grid, templates, minContrast, isChart, thresholdRatio = 0.53) {
    const { cols, rows, pixels } = grid;
    const maxHeight = Math.max(...templates.map(g => g.height));
    const left = Math.max(...templates.map(g => g.anchor)) + 1;
    const right = Math.max(...templates.map(g => g.width - g.anchor)) + 1;
    const patch = new Int32Array(maxHeight);
    const hits = [];
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const current = y * cols + x;
        const ink = pixels[current];
        const above = y > 0 ? pixels[current - cols] : pixels[current + cols];
        const difference = ink - above;
        if (Math.abs(difference) < minContrast) continue;
        const threshold = ink - difference * thresholdRatio;
        const polarity = Math.sign(difference);
        const start = Math.max(-left, -x);
        const end = Math.min(right, cols - x);
        const depth = Math.min(maxHeight, rows - y);
        for (let j = 0; j < depth; j++) {
          const row = current + j * cols;
          let bits = 0;
          for (let i = start; i < end; i++) {
            if ((pixels[row + i] - threshold) * polarity > 0) bits |= 1 << (i + left);
          }
          patch[j] = bits;
        }

        for (const glyph of templates) {
          const origin = x - glyph.anchor;
          if (origin < 0 || origin + glyph.width > cols || glyph.height > depth) continue;
          const shift = left - glyph.anchor;
          const limit = glyph.ink > 22 ? (isChart ? 4 : 3) : glyph.ink >= 12 ? 2 : glyph.ink >= 7 ? 1 : 0;
          let errors = 0;
          for (let j = 0; j < glyph.height; j++) {
            errors += popcount[((patch[j] >> shift) & glyph.mask) ^ glyph.bits[j]];
            if (errors > limit) break;
          }
          if (errors > limit) continue;
          if ((patch[0] & (1 << (shift - 1))) !== 0 && errors > 0) continue;

          let spill = 0;
          for (let j = 0; j < glyph.height; j++) {
            const edges = patch[j] >> (shift - 1);
            spill += (edges & 1) + ((edges >> (glyph.width + 1)) & 1);
          }
          if (glyph.height <= 2 && spill > 0) continue;
          const score = 1 - errors / glyph.ink - spill * 0.009 - glyph.penalty;
          if (score < 0.81) continue;
          const length = isChart ? 2 : 1;
          const baseline = y + glyph.height + (glyph.char === 'o' ? 2 * length : 0) -
            (glyph.char === '?' ? 1 : 0);
          hits.push({
            char: glyph.char, name: glyph.name, x: origin, y,
            w: glyph.width, h: glyph.height, polarity, baseline, score, errors,
          });
        }
      }
    }
    return hits;
  }

  function selectGlyphs(hits, cols, rows, unit) {
    hits.sort((a, b) => (b.score + Math.min(b.h, unit * 7) * 0.009) -
      (a.score + Math.min(a.h, unit * 7) * 0.009));
    const occupied = new Uint8Array(cols * rows);
    const selected = [];
    for (const hit of hits) {
      let overlap = 0;
      for (let y = hit.y; y < hit.y + hit.h; y++) {
        for (let x = hit.x; x < hit.x + hit.w; x++) overlap += occupied[y * cols + x];
      }
      if (overlap >= Math.max(1, hit.h * hit.w * 0.31)) continue;
      for (let y = hit.y; y < hit.y + hit.h; y++) {
        occupied.fill(1, y * cols + hit.x, y * cols + hit.x + hit.w);
      }
      selected.push(hit);
    }
    return selected;
  }

  function findNumberWheel(glyphs, grid) {
    const digits = Array.from({ length: 10 }, () => []);
    for (const hit of glyphs) {
      if (hit.polarity > 0 && hit.score >= 0.86 && /^[0-9]$/.test(hit.char)) {
        digits[Number(hit.char)].push({ ...hit, cx: hit.x + hit.w / 2, cy: hit.y + hit.h / 2 });
      }
    }
    if (digits.some(matches => !matches.length)) return null;

    // The 3 and 8 are opposite each other. Use them to locate the wheel at any image offset.
    for (const three of digits[3]) {
      for (const eight of digits[8]) {
        const dx = three.cx - eight.cx;
        const dy = three.cy - eight.cy;
        const radius = Math.hypot(dx, dy) / 2;
        if (radius < 35 || radius > Math.min(grid.cols, grid.rows) * 0.54 ||
            dx <= 0 || Math.abs(dy / dx - 0.325) > 0.12) continue;
        const x = (three.cx + eight.cx) / 2;
        const y = (three.cy + eight.cy) / 2;
        const tolerance = radius * 0.12;
        const ordered = digits.map((matches, digit) => {
          const angle = digit * Math.PI / 5;
          const expectedX = x + Math.sin(angle) * radius;
          return matches.find(hit => {
            const alongWheel = Math.hypot(hit.cx - expectedX, hit.cy - (y - Math.cos(angle) * radius));
            // In the reference, zero is visible inside the empty top slot, on the inner ring.
            const insideTop = Math.hypot(hit.cx - x, hit.cy - (y - radius * 0.56));
            return alongWheel < tolerance || (digit === 0 && insideTop < tolerance);
          });
        });
        if (ordered.every(Boolean)) return ordered;
      }
    }
    return null;
  }

  function getLines(glyphs, unit, grid) {
    const lines = [];
    glyphs.sort((a, b) => a.x - b.x || a.y - b.y);
    for (const glyph of glyphs) {
      let best;
      let distance = Infinity;
      for (const line of lines) {
        const last = line.at(-1);
        const gap = glyph.x - last.x - last.w;
        const rise = Math.abs(glyph.baseline - last.baseline);
        const numeric = /^[0-9?]$/.test(glyph.char) && /^[0-9?]$/.test(last.char);
        if (gap >= -unit && gap <= (numeric ? 13 : 10) * unit && rise <= 3 * unit &&
            glyph.polarity === last.polarity) {
          const cost = Math.max(0, gap) + rise * 2;
          if (cost < distance) {
            best = line;
            distance = cost;
          }
        }
      }
      if (best) best.push(glyph);
      else lines.push([glyph]);
    }
    const compact = grid.cols <= 18 * unit && grid.rows <= 13 * unit;
    return lines.map(line => {
      const alnum = line.filter(g => /[0-9a-z?]/.test(g.char));
      const hasDigit = alnum.some(g => /[0-9]/.test(g.char));
      const quality = alnum.reduce((sum, g) => sum + g.score, 0);
      if (alnum.length < 3 && !(hasDigit && alnum.length >= 2) && !compact) return null;
      if (!alnum.length || quality / alnum.length < 0.88) return null;
      if (alnum.length < 5 && !hasDigit && !compact && alnum.filter(g => g.errors === 0).length < 2) return null;
      let text = '';
      const uncertain = [];
      let previous;
      for (const glyph of line) {
        if (previous) {
          const gap = glyph.x - previous.x - previous.w;
          if (gap >= 5 * unit) {
            const from = previous.x + previous.w;
            const baseline = Math.round((previous.baseline + glyph.baseline) / 2);
            let inkEdges = 0;
            for (let y = Math.max(1, baseline - 8 * unit); y < Math.min(baseline, grid.rows); y++) {
              for (let x = from; x < glyph.x; x++) {
                const index = y * grid.cols + x;
                const edge = grid.pixels[index] - grid.pixels[index - grid.cols];
                if (edge * glyph.polarity >= 9) inkEdges++;
              }
            }
            text += inkEdges >= 3 * unit ? '?' : ' ';
          }
        }
        if (glyph.errors > 0 && glyph.score < 0.92) uncertain.push(text.length);
        text += glyph.char;
        previous = glyph;
      }
      return {
        text, uncertain, quality, count: alnum.length,
        x: Math.min(...line.map(g => g.x)), y: Math.min(...line.map(g => g.y)),
        right: Math.max(...line.map(g => g.x + g.w)), bottom: Math.max(...line.map(g => g.y + g.h)),
      };
    }).filter(Boolean);
  }

  function decode({ data, width, height }, options = {}) {
    if (width < 2 || height < 2) return { text: '', lines: [] };
    const offsetX = options.x || 0;
    const offsetY = options.y || 0;
    const gray = getGray(data, width, height);
    let best = { lines: [], score: 0 };
    for (const mode of gridModes(gray, width, height, offsetX, offsetY)) {
      const grid = sampleGrid(gray, width, height, mode);
      for (let i = 0; i < fonts.length; i++) {
        const font = fonts[i];
        const unit = i + 1;
        if (mode.step === 1 && grid.cols * grid.rows > 270000) continue;
        const glyphs = findGlyphs(grid, font, options.sensitive ? 5 : 6, i === 1);
        if (i === 0 && mode.step >= 2) {
          glyphs.push(...findGlyphs(grid, compressed, 14, false));
          glyphs.push(...findGlyphs(grid, font, 16, false, 0.76));
        }
        if (i === 1 && grid.cols >= 70 && grid.rows >= 70) {
          const wheel = findNumberWheel(glyphs, grid);
          if (wheel) {
            const text = wheel.map(glyph => glyph.char).join('');
            const regions = wheel.map(glyph => bounds({
              x: glyph.x, y: glyph.y, right: glyph.x + glyph.w, bottom: glyph.y + glyph.h,
            }, mode));
            return { text, lines: [{ text, uncertain: [] }], regions, kind: 'wheel' };
          }
        }
        consider(glyphs, grid, unit, mode);
      }
      const fill = mode.step >= 2 ? isolateFill(grid) : null;
      if (fill) {
        consider(findGlyphs(fill, fonts[0], 9, false), fill, 1, mode);
      }
    }
    if (!best.lines.length) return { text: '', lines: [] };

    best.lines.sort((a, b) => Math.abs(a.y - b.y) <= 2 ? a.x - b.x : a.y - b.y);
    const lines = best.lines.map(line => ({
      text: line.text,
      uncertain: line.uncertain,
      ...bounds(line, best.mode),
    }));
    return { text: lines.map(line => line.text).join('\n'), lines };

    function bounds(area, { x, y, step }) {
      return {
        x: Math.max(0, Math.round(offsetX + area.x * step + x - step / 2)),
        y: Math.max(0, Math.round(offsetY + area.y * step + y - step / 2)),
        width: (area.right - area.x) * step,
        height: (area.bottom - area.y) * step,
      };
    }

    function consider(glyphs, grid, unit, mode) {
      const selected = selectGlyphs(glyphs, grid.cols, grid.rows, unit);
      const lines = getLines(selected, unit, grid);
      const score = lines.reduce((sum, line) => {
        return sum + (line.quality - line.count * 0.74) * Math.min(1, line.count / 5);
      }, 0);
      if (score > best.score) best = { lines, score, mode };
    }
  }

  root.decodeMonomoon = decode;
})(globalThis);
