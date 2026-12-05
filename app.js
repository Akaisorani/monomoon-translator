'use strict';

const fileInput = document.querySelector('#file');
const drop = document.querySelector('#drop');
const replace = document.querySelector('#replace');
const preview = document.querySelector('#preview');
const canvas = document.querySelector('#image');
const context = canvas.getContext('2d', { willReadFrequently: true });
const footer = document.querySelector('#source-footer');
const filename = document.querySelector('#filename');
const resetRegion = document.querySelector('#reset-region');
const lineMarks = document.querySelector('#line-marks');
const selection = document.querySelector('#selection');
const result = document.querySelector('#result');
const status = document.querySelector('#status');
const copy = document.querySelector('#copy');
const rawDetails = document.querySelector('#raw-details');
const rawSummary = document.querySelector('#raw-summary');
const rawResult = document.querySelector('#raw-result');
const corrections = document.querySelector('#corrections');
const translationResult = document.querySelector('#translation-result');
const translationStatus = document.querySelector('#translation-status');
const copyTranslation = document.querySelector('#copy-translation');
const translationBox = document.querySelector('#translation-box');
const translationPending = document.querySelector('#translation-pending');
const retryTranslation = document.querySelector('#retry-translation');

let revision = 0;
let pointer = null;
let activeRegion = null;
let dragging = 0;
let activeTranslation = null;
let translationTimer;
const recentTranslations = new Map();

function setStatus(message, error = false) {
  status.textContent = message;
  status.dataset.error = error;
}

function setResult(value) {
  result.value = value;
  scheduleTranslation();
}

function setTranslationStatus(message, error = false) {
  translationStatus.textContent = message;
  translationStatus.dataset.error = error;
}

function clearTranslation() {
  clearTimeout(translationTimer);
  activeTranslation?.abort();
  activeTranslation = null;
  setTranslationPending(false);
  translationResult.value = '';
  copyTranslation.disabled = true;
  retryTranslation.hidden = true;
  setTranslationStatus('');
}

function setTranslationPending(pending) {
  translationPending.hidden = !pending;
  translationBox.setAttribute('aria-busy', String(pending));
}

function showTranslation(text, message) {
  translationResult.value = text;
  copyTranslation.disabled = !text.trim();
  setTranslationStatus(message);
}

function scheduleTranslation(delay = 0) {
  clearTranslation();
  const source = result.value.trim();
  copy.disabled = !source;
  if (!source) return;
  if (!/[a-z]/i.test(source)) {
    showTranslation(source, '数字和符号按原样保留。');
    return;
  }
  if (recentTranslations.has(source)) {
    showTranslation(recentTranslations.get(source), '已完成中文翻译。');
    return;
  }
  setTranslationPending(true);
  setTranslationStatus('正在准备中文翻译…');
  translationTimer = setTimeout(() => requestChinese(source), delay);
}

function showRaw(text, guesses = []) {
  rawDetails.hidden = !text;
  rawDetails.open = false;
  rawResult.textContent = text;
  rawSummary.textContent = guesses.length ? `原始识别 · ${guesses.length} 处推测` : '原始识别';
  corrections.hidden = !guesses.length;
  corrections.textContent = guesses.map(guess => `${guess.from} → ${guess.to}`).join('　');
}

function paintRect(element, { x, y, width, height }) {
  element.style.left = x / canvas.width * 100 + '%';
  element.style.top = y / canvas.height * 100 + '%';
  element.style.width = width / canvas.width * 100 + '%';
  element.style.height = height / canvas.height * 100 + '%';
}

function paintLines(lines) {
  lineMarks.replaceChildren(...lines.map(line => {
    const mark = document.createElement('span');
    mark.className = 'mark';
    paintRect(mark, line);
    return mark;
  }));
}

async function recognize(region = null) {
  const current = ++revision;
  const area = region || { x: 0, y: 0, width: canvas.width, height: canvas.height };
  activeRegion = region;
  resetRegion.hidden = !region;
  setResult('');
  showRaw('');
  setStatus('正在识别…');
  paintLines([]);
  selection.hidden = true;
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  if (current !== revision) return;
  try {
    const decoded = decodeMonomoon(context.getImageData(area.x, area.y, area.width, area.height),
      { x: area.x, y: area.y, sensitive: Boolean(region) });
    const english = segmentMonomoon(decoded.lines);
    paintLines(decoded.regions || decoded.lines);
    setResult(english.text);
    showRaw(decoded.text, english.corrections);
    if (!decoded.lines.length) {
      setStatus(region ? '这个区域没有识别到符号。可扩大框选范围。' : '没有识别到符号。可框选一小段文字重试。');
    } else if (decoded.kind === 'wheel') {
      setStatus('已从数字盘顶部沿顺时针识别 10 个数字。');
    } else {
      const uncertain = english.text.includes('?') ? '，? 表示待确认的符号' : '';
      setStatus(`已识别并分词 ${decoded.lines.length} 行${uncertain}。`);
    }
  } catch (error) {
    console.error(error);
    setStatus('识别失败，请尝试更小的截图。', true);
  }
}

async function openImage(file) {
  if (!file) return;
  const current = ++revision;
  setStatus('正在打开图片…');
  try {
    const bitmap = await createImageBitmap(file);
    try {
      if (current !== revision) return;
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      context.drawImage(bitmap, 0, 0);
    } finally {
      bitmap.close();
    }
    pointer = null;
    filename.textContent = `${file.name || '剪贴板截图'} · ${canvas.width} × ${canvas.height}`;
    drop.hidden = true;
    replace.hidden = false;
    preview.hidden = false;
    footer.hidden = false;
    await recognize();
  } catch (error) {
    if (current !== revision) return;
    setStatus('无法打开这张图片，请试试 PNG、JPG 或 WebP。', true);
  }
}

function chooseFile() { fileInput.click(); }
drop.addEventListener('click', chooseFile);
replace.addEventListener('click', chooseFile);
fileInput.addEventListener('change', () => {
  openImage(fileInput.files[0]);
  fileInput.value = '';
});

function containsFiles(event) { return event.dataTransfer.types.includes('Files'); }
document.addEventListener('dragenter', event => {
  if (!containsFiles(event)) return;
  event.preventDefault();
  dragging++;
  document.body.classList.add('dragging');
});
document.addEventListener('dragover', event => {
  if (!containsFiles(event)) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = 'copy';
});
document.addEventListener('dragleave', () => {
  dragging = Math.max(0, dragging - 1);
  if (!dragging) document.body.classList.remove('dragging');
});
document.addEventListener('drop', event => {
  if (!containsFiles(event)) return;
  event.preventDefault();
  dragging = 0;
  document.body.classList.remove('dragging');
  openImage(event.dataTransfer.files[0]);
});
document.addEventListener('paste', event => {
  const item = [...event.clipboardData.items].find(entry => entry.type.startsWith('image/'));
  if (!item) return;
  event.preventDefault();
  openImage(item.getAsFile());
});

function imagePoint(event) {
  const bounds = canvas.getBoundingClientRect();
  return {
    x: Math.max(0, Math.min(canvas.width, (event.clientX - bounds.left) / bounds.width * canvas.width)),
    y: Math.max(0, Math.min(canvas.height, (event.clientY - bounds.top) / bounds.height * canvas.height)),
  };
}

function rectangle(a, b) {
  const x = Math.floor(Math.min(a.x, b.x));
  const y = Math.floor(Math.min(a.y, b.y));
  return { x, y, width: Math.ceil(Math.max(a.x, b.x)) - x, height: Math.ceil(Math.max(a.y, b.y)) - y };
}

canvas.addEventListener('pointerdown', event => {
  if (!event.isPrimary || event.button !== 0 || event.pointerType === 'touch') return;
  event.preventDefault();
  canvas.setPointerCapture(event.pointerId);
  pointer = { id: event.pointerId, start: imagePoint(event) };
});
canvas.addEventListener('pointermove', event => {
  if (pointer?.id !== event.pointerId) return;
  const region = rectangle(pointer.start, imagePoint(event));
  paintRect(selection, region);
  selection.hidden = false;
});
canvas.addEventListener('pointerup', event => {
  if (pointer?.id !== event.pointerId) return;
  const region = rectangle(pointer.start, imagePoint(event));
  pointer = null;
  selection.hidden = true;
  if (region.width >= 8 && region.height >= 8) recognize(region);
});
canvas.addEventListener('pointercancel', () => {
  pointer = null;
  selection.hidden = true;
});
resetRegion.addEventListener('click', () => {
  if (activeRegion) recognize();
});

result.addEventListener('input', () => scheduleTranslation(750));
retryTranslation.addEventListener('click', () => scheduleTranslation());

async function requestChinese(source) {
  const request = new AbortController();
  activeTranslation = request;
  setTranslationStatus('正在获取简体中文译文…');
  try {
    const chinese = await translateMonomoon(source, request.signal);
    if (activeTranslation !== request) return;
    recentTranslations.set(source, chinese);
    if (recentTranslations.size > 24) recentTranslations.delete(recentTranslations.keys().next().value);
    showTranslation(chinese, '已完成中文翻译。');
  } catch (error) {
    if (activeTranslation === request) {
      retryTranslation.hidden = false;
      setTranslationStatus(error.message || '翻译失败，请重试。', true);
    }
  } finally {
    if (activeTranslation === request) {
      activeTranslation = null;
      setTranslationPending(false);
    }
  }
}

async function copyText(field, updateStatus) {
  try {
    if (!navigator.clipboard) throw new Error('Clipboard unavailable');
    await navigator.clipboard.writeText(field.value);
  } catch {
    field.select();
    if (!document.execCommand('copy')) {
      updateStatus('文字已选中，可按 Ctrl+C 复制。');
      return;
    }
  }
  updateStatus('已复制到剪贴板。');
}

copy.addEventListener('click', () => copyText(result, setStatus));
copyTranslation.addEventListener('click', () => copyText(translationResult, setTranslationStatus));
