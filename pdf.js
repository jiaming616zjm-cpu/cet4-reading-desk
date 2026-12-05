let engine;
const questionStart = /^(4[6-9]|5[0-5])\s*[.．、)）]\s*(.*)$/;
const optionStart = /^([ABCD])\s*[.．、)）]\s*(.*)$/;

function textLines(content, height) {
  const lines = [];
  for (const item of content.items) {
    const value = item.str?.trim();
    if (!value) continue;
    const y = height - item.transform[5];
    const x = item.transform[4];
    const previous = lines.at(-1);
    if (previous && Math.abs(previous.y - y) <= 2 && x >= previous.x && !previous.ended) {
      previous.text += ' ' + value;
      previous.x = x;
      previous.ended = item.hasEOL;
    } else {
      lines.push({ y, x, text: value, height: item.height || 10, ended: item.hasEOL });
    }
  }
  return lines;
}

function sizeOf(line) {
  return Math.max(8, line.height);
}

export function identifySections(pages, content) {
  let section = null;
  let second = null;
  let end = null;
  for (let i = 0; i < content.length; i++) {
    for (const line of content[i]) {
      if (end) continue;
      if (!section && /^Passage\s+(One|1)\b/i.test(line.text)) {
        section = { page: i, y: Math.max(0, line.y - sizeOf(line) - 5) };
      } else if (section && /^Passage\s+(Two|2)\b/i.test(line.text)) {
        second = { page: i, y: Math.max(0, line.y - sizeOf(line) - 8) };
      } else if (second && /^Part\s*IV\b/i.test(line.text)) {
        end = { page: i, y: Math.max(0, line.y - sizeOf(line) - 7) };
      }
    }
  }
  if (!section || !second) {
    const all = pages.map(({ page, width, height }) => ({ page, width, height, start: 0, end: height }));
    return { recognized: false, ranges: [all, all] };
  }
  const last = end ?? { page: pages.length - 1, y: pages.at(-1).height };
  function range(start, finish) {
    return pages.slice(start.page, finish.page + 1).map((page, offset) => {
      const index = start.page + offset;
      return { ...page, start: index === start.page ? start.y : 0, end: index === finish.page ? finish.y : page.height };
    }).filter(page => page.end - page.start > 22);
  }
  return { recognized: true, ranges: [range(section, second), range(second, last)] };
}

export function extractQuestions(lines, ranges) {
  const result = {};
  for (const range of ranges) {
    let current;
    let letter;
    for (const segment of range) {
      const index = segment.page.pageNumber - 1;
      for (const { text, y } of lines[index]) {
        if (y <= segment.start || y > segment.end || /^\d*$|^(https?:|Part\s|Passage\s|Questions?\s+\d)/i.test(text)) continue;
        const question = text.match(questionStart);
        const option = text.match(optionStart);
        if (question) {
          current = { stem: question[2], options: {} };
          result[question[1]] = current;
          letter = undefined;
        } else if (current && option) {
          letter = option[1];
          current.options[letter] = option[2];
        } else if (current && letter && !/^(CET|大学英语|第\s*\d)/i.test(text)) {
          current.options[letter] += ' ' + text;
        } else if (current) {
          current.stem += ' ' + text;
        }
      }
    }
  }
  return Object.fromEntries(Object.entries(result).filter(([, q]) => q.stem.trim() && ['A', 'B', 'C', 'D'].every(letter => q.options[letter]?.trim())));
}

export async function openPdf(blob) {
  if (!engine) {
    engine = import('./vendor/pdf.min.mjs').then(pdf => {
      pdf.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdf.worker.min.mjs', import.meta.url).href;
      return pdf;
    }).catch(error => {
      engine = undefined;
      throw error;
    });
  }
  const lib = await engine;
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const task = lib.getDocument({ data: bytes, isEvalSupported: false, useWasm: false, stopAtErrors: true });
  try {
    const pdf = await task.promise;
    const pages = [];
    const lines = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      if (n > 40) throw new Error('请导入 40 页以内的试卷');
      const page = await pdf.getPage(n);
      const { width, height } = page.getViewport({ scale: 1 });
      pages.push({ page, width, height });
      lines.push(textLines(await page.getTextContent(), height));
    }
    const { recognized, ranges } = identifySections(pages, lines);
    const questions = recognized ? extractQuestions(lines, ranges) : {};
    return { ranges, recognized, questions, fingerprint: pdf.fingerprints[0], destroy: () => task.destroy() };
  } catch (error) {
    await task.destroy().catch(() => {});
    throw error;
  }
}

export async function renderSegment(segment, canvas, cssWidth) {
  const density = Math.min(2.35, Math.max(1.4, devicePixelRatio || 1));
  const scale = Math.min(2.8, Math.max(0.8, cssWidth * density / segment.width));
  const viewport = segment.page.getViewport({ scale, offsetY: -segment.start * scale });
  canvas.width = Math.round(segment.width * scale);
  canvas.height = Math.round((segment.end - segment.start) * scale);
  await segment.page.render({ canvas, viewport, background: '#fff' }).promise;
}
