const database = new Promise((resolve, reject) => {
  const request = indexedDB.open('cet4-reading-desk-2025', 1);
  request.onupgradeneeded = () => request.result.createObjectStore('papers');
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

export function emptyRecord() {
  return { answers: {}, submitted: false, notes: ['', ''], ink: {}, pdf: null };
}

export async function readAll() {
  const db = await database;
  return new Promise((resolve, reject) => {
    const records = {};
    const request = db.transaction('papers').objectStore('papers').openCursor();
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return resolve(records);
      records[cursor.key] = cursor.value;
      cursor.continue();
    };
    request.onerror = () => reject(request.error);
  });
}

export async function saveRecords(records) {
  const db = await database;
  return new Promise((resolve, reject) => {
    const tx = db.transaction('papers', 'readwrite');
    const store = tx.objectStore('papers');
    for (const [id, record] of Object.entries(records)) store.put(record, id);
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error);
    tx.onerror = () => reject(tx.error);
  });
}

function encode(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(',')[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export async function makeBackup(records) {
  const entries = await Promise.all(Object.entries(records).map(async ([id, record]) => {
    const { pdf, ...rest } = record;
    return [id, { ...rest, pdf: pdf ? await encode(pdf) : null }];
  }));
  return new Blob([JSON.stringify({ format: 'cet4-reading-desk', version: 1, papers: Object.fromEntries(entries) })], { type: 'application/json' });
}

export async function readBackup(file, ids, palette) {
  if (file.size > 120 * 1024 * 1024) throw new Error('备份文件过大');
  const data = JSON.parse(await file.text());
  if (data.format !== 'cet4-reading-desk' || data.version !== 1 || !data.papers || Array.isArray(data.papers)) {
    throw new Error('请选择由本练习册导出的备份');
  }
  const checked = {};
  for (const [id, value] of Object.entries(data.papers)) {
    if (!ids.includes(id) || !value || typeof value !== 'object') continue;
    const item = emptyRecord();
    for (const [number, letter] of Object.entries(value.answers ?? {})) {
      if (/^(4[6-9]|5[0-5])$/.test(number) && /^[ABCD]$/.test(letter)) item.answers[number] = letter;
    }
    item.submitted = value.submitted === true && Object.keys(item.answers).length > 0;
    item.notes = [0, 1].map(i => typeof value.notes?.[i] === 'string' ? value.notes[i].slice(0, 80000) : '');
    for (const [key, strokes] of Object.entries(value.ink ?? {})) {
      if (!/^[a-zA-Z0-9_-]{1,130}$/.test(key) || !Array.isArray(strokes)) continue;
      item.ink[key] = strokes.filter(stroke => stroke && ['pen', 'highlight'].includes(stroke.mode)
        && palette.includes(stroke.color) && Array.isArray(stroke.points)
        && stroke.points.length && stroke.points.every(point => Array.isArray(point) && point.length === 3
          && point.every(n => typeof n === 'number' && n >= 0 && n <= 1)));
    }
    if (typeof value.pdf === 'string') {
      const bytes = Uint8Array.from(atob(value.pdf), char => char.charCodeAt(0));
      if (bytes.length > 15 * 1024 * 1024 || new TextDecoder().decode(bytes.slice(0, 5)) !== '%PDF-') {
        throw new Error('备份中的 PDF 无效');
      }
      item.pdf = new Blob([bytes], { type: 'application/pdf' });
    }
    checked[id] = item;
  }
  if (!Object.keys(checked).length) throw new Error('备份里没有练习记录');
  return checked;
}
