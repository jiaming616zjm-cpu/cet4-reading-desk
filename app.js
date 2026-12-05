import { papers, letters, sources } from './papers.js';
import { emptyRecord, readAll, saveRecords, makeBackup, readBackup } from './storage.js';
import { openPdf, renderSegment } from './pdf.js';
import { attachInk, colors } from './ink.js';
import { icon, escapeHtml as esc } from './ui.js';

const byId = Object.fromEntries(papers.map(paper => [paper.id, paper]));
const main = document.querySelector('#main');
const dialog = document.querySelector('#dialog');
const dialogBody = document.querySelector('#dialogBody');
const paperFile = document.querySelector('#paperFile');
const backupFile = document.querySelector('#backupFile');
const toast = document.querySelector('#toast');
const settings = { mode: 'read', color: colors[0], finger: false, wide: false };
const toolLabels = { read: ['hand', '滚动'], pen: ['pen', '画笔'], highlight: ['highlight', '荧光笔'], erase: ['erase', '橡皮'] };
const colorLabels = ['墨绿', '朱红', '靛蓝', '金黄'];
const documents = new Map();
const historyByPaper = new Map();
const loads = new Map();
const failures = new Map();
let records = {};
let current = null;
let filter = 'all';
let importId;
let toastTimer;
let readerToken = 0;
let paints = new Map();
let pendingSaves = Promise.resolve();

function recordOf(id) {
  return records[id] ??= emptyRecord();
}

function notify(message) {
  clearTimeout(toastTimer);
  toast.textContent = message;
  toastTimer = setTimeout(() => { toast.textContent = ''; }, 4400);
}

function persist(id) {
  pendingSaves = pendingSaves.catch(() => {}).then(() => saveRecords({ [id]: recordOf(id) }));
  pendingSaves.catch(() => notify('保存失败。请检查 Safari 储存空间，并导出备份。'));
}

function showDialog(title, html) {
  dialogBody.innerHTML = '<h2>' + title + '</h2>' + html;
  if (!dialog.open) dialog.showModal();
}

function closeButton(label = '关闭') {
  return '<button type="button" class="button" data-act="close">' + label + '</button>';
}

function nav(page) {
  document.querySelector('#homeNav').toggleAttribute('aria-current', page !== 'notes');
  document.querySelector('#notesNav').toggleAttribute('aria-current', page === 'notes');
}

function titleOf(paper, withYear = true) {
  return (withYear ? '2025 年 ' : '') + paper.month + ' 月 · 第 ' + paper.set + ' 套';
}

function practiceLink(id, passage = 0) {
  return '#paper/' + id + '/' + (passage + 1);
}

function timeCount(record) {
  return Object.keys(record.answers).length;
}

function scoreOf(paper, record) {
  return [...paper.key].filter((_, i) => accepted(paper, i + 46).includes(record.answers[i + 46])).length;
}

function accepted(paper, question) {
  return paper.alternates?.[question] ?? paper.key[question - 46];
}

function renderHome() {
  nav('home');
  current = null;
  main.className = '';
  const answered = papers.reduce((sum, p) => sum + timeCount(recordOf(p.id)), 0);
  const finished = papers.filter(p => recordOf(p.id).submitted).length;
  main.innerHTML = `
    <section class="hero">
      <div><div class="eyebrow">CET-4 / 2025 年真题</div><h1>四级仔细阅读</h1><p>6 套真题 · 12 篇阅读 · 60 道选择题</p></div>
      <div class="hero-stats"><div class="hero-stats-head"><span>练习进度</span>${icon('progress')}</div>
        <div class="hero-count">${answered}<small> / 60 题已作答</small></div>
        <div class="track" role="progressbar" aria-label="已答题数" aria-valuenow="${answered}" aria-valuemin="0" aria-valuemax="60"><div style="width:${answered / 60 * 100}%"></div></div>
        <div class="small" style="margin-top:9px;color:#cfdfd4">已交卷 ${finished} / 6 套</div>
      </div>
    </section>
    <div class="section-head"><h2>选择试卷</h2><div class="filters" aria-label="按考试月份筛选">${[['all','全部'],['06','6 月'],['12','12 月']].map(([key, label]) =>
      `<button data-filter="${key}" aria-pressed="${filter === key}">${label}</button>`).join('')}</div></div>
    <section class="grid" aria-label="试卷列表">${papers.filter(p => filter === 'all' || p.id.startsWith(filter)).map(paper => {
      const record = recordOf(paper.id);
      const count = timeCount(record);
      const status = record.submitted ? '已批改' : count ? '进行中' : '未开始';
      const button = record.submitted ? '查看批改' : count || record.pdf ? '继续练习' : '开始练习';
      const place = !record.submitted && [46,47,48,49,50].every(n => record.answers[n]) ? 1 : 0;
      return `<article class="card"><div class="card-top"><span class="card-icon">${icon('sheet')}</span><span class="pill ${record.submitted ? 'finished' : ''}">${status}</span></div>
        <h3>${titleOf(paper, false)}</h3><p class="theme">${paper.topics.join(' / ')}</p>
        <div class="card-foot"><span class="small muted">${record.submitted ? scoreOf(paper, record) + ' / 10 题正确' : '2 篇 · ' + count + ' / 10 题'}</span>
        <a class="button" href="${practiceLink(paper.id, place)}" aria-label="${titleOf(paper, false)} ${button}">${button}</a></div></article>`;
    }).join('')}</section>`;
}

function paperNoteCount(record, passage) {
  return Object.entries(record.ink).filter(([key]) => key.startsWith(passage + '-')).reduce((sum, [, strokes]) => sum + strokes.length, 0);
}

function renderNotes() {
  nav('notes');
  current = null;
  main.className = 'notes-view';
  const entries = papers.flatMap(paper => [0, 1].map(passage => {
    const record = recordOf(paper.id);
    return { paper, passage, note: record.notes[passage], count: paperNoteCount(record, passage) };
  })).filter(entry => entry.note.trim() || entry.count);
  main.innerHTML = `<h1>我的笔记</h1><p class="muted">打开一篇阅读，查看原卷上的圈画和文字笔记。</p>
    ${entries.length ? `<section class="grid" aria-label="笔记列表">${entries.map(({ paper, passage, note, count }) =>
      `<article class="card"><div class="card-top"><span class="card-icon">${icon('note')}</span><span class="pill">${count} 笔圈画</span></div>
        <h3>${paper.topics[passage]}</h3><p class="small muted">${titleOf(paper, false)} · 第 ${passage + 1} 篇</p>
        <p class="note-snippet">${esc(note.trim() || '打开原卷查看圈画。')}</p>
        <div class="card-foot"><a class="button" href="${practiceLink(paper.id, passage)}">打开原文和笔记</a></div></article>`).join('')}</section>`
      : '<div class="empty">当前没有笔记。打开任意试卷，用画笔圈画，或在原卷下方输入文字笔记。</div>'}`;
}

function renderPractice(paper, passage) {
  nav('home');
  current = { paper, passage };
  const record = recordOf(paper.id);
  main.className = 'practice';
  main.innerHTML = `
    <div class="practice-head"><div><a class="small muted" href="#">全部试卷</a><h1>${titleOf(paper)}</h1>
      <p class="muted">仔细阅读 · 第 46–55 题</p></div>
      <div class="action-row"><button class="button" data-act="source">${icon('info')} 来源</button><button class="button" data-act="import">导入 PDF</button></div></div>
    <div class="practice-strip"><div class="tabs" aria-label="切换篇目">${paper.topics.map((topic, i) =>
      `<button aria-pressed="${i === passage}" data-passage="${i}">第 ${i + 1} 篇 <span>${topic}</span></button>`).join('')}</div>
      <span class="small muted" id="pdfStatus">正在准备原卷…</span></div>
    <div class="workspace ${settings.wide ? 'wide' : ''}"><div>
      <section class="reader" aria-label="试卷原文及手写批注"><div class="panel-title"><h2>试卷原文</h2><button class="tool" data-act="wide" aria-pressed="${settings.wide}">${settings.wide ? '恢复双栏' : '放大阅读区'}</button></div>
        <div class="toolbar" aria-label="手写工具">${Object.entries(toolLabels).map(([mode, [symbol, label]]) =>
          `<button class="tool" data-mode="${mode}" aria-pressed="${settings.mode === mode}">${icon(symbol)} ${label}</button>`).join('')}
          <select id="inkColor" aria-label="笔迹颜色">${colors.map((color, index) =>
            `<option value="${color}" ${settings.color === color ? 'selected' : ''}>${colorLabels[index]}</option>`).join('')}</select>
          <button class="tool" data-act="finger" aria-pressed="${settings.finger}">手指绘制</button>
          <button class="tool" data-act="undo">${icon('undo')} 撤销</button>
        </div>
        <div class="reader-scroll" id="readerScroll" tabindex="0" aria-label="可滚动的试卷原文"></div>
      </section>
      <section class="note-box"><div class="panel-title"><h2><label for="noteText">文字笔记</label></h2><span id="saveLabel" class="small muted" role="status">自动保存到当前设备</span></div>
      <textarea id="noteText" maxlength="80000" placeholder="记录生词、定位句或错题原因…">${esc(record.notes[passage])}</textarea></section>
    </div>
    <aside class="answer-pane" aria-label="答题和批改"><div class="panel-title"><h2 id="answerHeading"></h2><span id="answerCount" class="small muted"></span></div>
      <div class="questions" id="questions" tabindex="0" aria-labelledby="answerHeading"></div>
      <div class="answer-foot" id="answerFooter"></div>
    </aside></div>`;
  document.querySelector('#noteText').addEventListener('input', event => {
    record.notes[passage] = event.target.value;
    const label = document.querySelector('#saveLabel');
    if (label) label.textContent = '正在保存…';
    persist(paper.id);
    pendingSaves.then(() => {
      if (label?.isConnected) label.textContent = '已保存到当前设备';
    }).catch(() => { if (label?.isConnected) label.textContent = '保存失败'; });
  });
  document.querySelector('#inkColor').addEventListener('change', event => { settings.color = event.target.value; });
  renderQuestions();
  renderReader();
  if (!documents.has(paper.id) && !loads.has(paper.id) && !failures.has(paper.id)) loadPaper(paper);
}

function renderQuestions() {
  if (!current) return;
  const { paper, passage } = current;
  const record = recordOf(paper.id);
  const questions = document.querySelector('#questions');
  const scroll = questions.scrollTop;
  const focus = document.activeElement?.dataset?.pick;
  const full = documents.get(paper.id)?.questions ?? {};
  const count = timeCount(record);
  const score = scoreOf(paper, record);
  document.querySelector('#answerHeading').textContent = record.submitted ? '批改结果' : '选择答案';
  document.querySelector('#answerCount').textContent = record.submitted ? '全卷 ' + score + ' / 10 题正确' : '全卷已答 ' + count + ' / 10';
  questions.innerHTML = (record.submitted ? `<div class="result-banner">正确 ${score} 题 · 错误 ${count - score} 题 · 未答 ${10 - count} 题</div>` : '') +
    `<p class="small muted question-hint">第 ${passage === 0 ? '46–50' : '51–55'} 题${Object.keys(full).length ? '' : ' · 请对照左侧原卷'}</p>` +
    Array.from({ length: 5 }, (_, i) => {
      const n = 46 + passage * 5 + i;
      const details = full[n];
      const picked = record.answers[n];
      const correct = accepted(paper, n);
      return `<section class="question" aria-labelledby="qn${n}"><h3 id="qn${n}"><strong>${n}.</strong>${details ? '<span class="stem" lang="en">' + esc(details.stem) + '</span>' : '选择一项'}</h3>
        <div class="choices ${details ? 'full' : ''}" role="group" aria-labelledby="qn${n}">${letters.map(letter => {
          const style = record.submitted ? (correct.includes(letter) ? 'correct' : picked === letter ? 'wrong' : '') : (picked === letter ? 'selected' : '');
          return `<button class="choice ${style}" data-pick="${n}${letter}" aria-pressed="${picked === letter}" ${record.submitted ? 'disabled' : ''}>
          <span>${letter}</span>${details ? '<span class="choice-copy" lang="en">' + esc(details.options[letter]) + '</span>' : ''}</button>`;
        }).join('')}</div>
        ${record.submitted ? `<p class="grade-msg">${!picked ? '未答' : correct.includes(picked) ? '答对' : '答错 · 你选了 ' + picked} · ${correct.length > 1 ? '参考来源有分歧，' + [...correct].join(' / ') + ' 均计分' : '参考答案 ' + correct}</p>` : ''}</section>`;
    }).join('');
  questions.scrollTop = scroll;
  if (focus && !record.submitted) questions.querySelector('[data-pick="' + focus + '"]')?.focus({ preventScroll: true });
  const other = passage === 0 ? '<button class="button" data-passage="1">去第 2 篇</button>' : '<button class="button" data-passage="0">回第 1 篇</button>';
  document.querySelector('#answerFooter').innerHTML = record.submitted
    ? other + '<button class="button" data-act="retry">重做本套</button>'
    : other + `<button class="button primary" data-act="grade" ${count ? '' : 'disabled'}>交卷并批改</button>`;
}

function historyFor(id) {
  if (!historyByPaper.has(id)) historyByPaper.set(id, []);
  return historyByPaper.get(id);
}

function updateToolbar() {
  main.querySelectorAll('[data-mode]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.mode === settings.mode)));
  main.querySelector('[data-act="finger"]')?.setAttribute('aria-pressed', String(settings.finger));
  main.querySelectorAll('.ink').forEach(canvas => {
    canvas.classList.toggle('drawable', settings.mode !== 'read');
  });
  const undo = main.querySelector('[data-act="undo"]');
  if (undo && current) undo.disabled = !historyFor(current.paper.id).some(entry => paints.has(entry.key));
}

async function renderReader() {
  if (!current) return;
  const { paper, passage } = current;
  const token = ++readerToken;
  const container = document.querySelector('#readerScroll');
  const status = document.querySelector('#pdfStatus');
  const documentData = documents.get(paper.id);
  const record = recordOf(paper.id);
  paints = new Map();
  container.replaceChildren();
  container.scrollTop = 0;
  if (!documentData) {
    const error = failures.get(paper.id);
    status.textContent = error ? '原卷暂未打开' : '正在读取来源 PDF…';
    container.innerHTML = `<div class="reading-placeholder"><span class="card-icon" style="margin:0 auto 12px">${icon('book')}</span>
      <h3>${error ? '暂时无法打开原卷' : '正在打开原卷'}</h3>
      <p class="small muted">${esc(error || '首次打开需要联网。读取后，试卷和笔记会保存在当前设备。')}</p>
      <div class="action-row">${error ? '<button class="button primary" data-act="reload">重试读取</button>' : ''}
      <a class="button" href="${paper.pdf}" target="_blank" rel="noopener">打开来源 PDF</a>
      <button class="button" data-act="import">导入 PDF</button></div></div>`;
    updateToolbar();
    return;
  }
  status.textContent = documentData.recognized ? '原卷已加载' : '已加载完整 PDF · 可滚动查找仔细阅读';
  for (const segment of documentData.ranges[passage]) {
    const sheet = document.createElement('div');
    sheet.className = 'pdf-sheet';
    sheet.style.aspectRatio = segment.width + ' / ' + (segment.end - segment.start);
    const canvas = document.createElement('canvas');
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', '试卷原文第 ' + segment.page.pageNumber + ' 页');
    const ink = document.createElement('canvas');
    ink.className = 'ink';
    ink.setAttribute('aria-label', '手写批注画布');
    ink.width = 1300;
    ink.height = Math.round(1300 * (segment.end - segment.start) / segment.width);
    sheet.append(canvas, ink);
    container.append(sheet);
    const key = [passage, documentData.fingerprint, segment.page.pageNumber].join('-');
    const repaint = attachInk(ink, key, record, settings, before => {
      const stack = historyFor(paper.id);
      stack.push({ key, before });
      if (stack.length > 80) stack.shift();
      persist(paper.id);
      updateToolbar();
    });
    paints.set(key, repaint);
    renderSegment(segment, canvas, sheet.clientWidth).catch(() => {
      if (token === readerToken) {
        status.textContent = '此页渲染失败，可打开来源 PDF';
      }
    });
  }
  updateToolbar();
}

async function loadPaper(paper, file) {
  if (loads.has(paper.id)) return;
  failures.delete(paper.id);
  const task = Symbol();
  loads.set(paper.id, task);
  const record = recordOf(paper.id);
  try {
    let blob = file ?? record.pdf;
    let isFromNetwork = false;
    if (!blob) {
      blob = await downloadPdf(paper.readerUrl, 24000).catch(() => downloadPdf(paper.pdf, 40000));
      isFromNetwork = true;
    }
    if (blob.size > 15 * 1024 * 1024 || new TextDecoder().decode(await blob.slice(0, 5).arrayBuffer()) !== '%PDF-') {
      throw new Error('请选择 15 MB 以内的有效 PDF 文件。');
    }
    const parsed = await openPdf(blob);
    if (parsed.fingerprint !== paper.fingerprint) {
      await parsed.destroy();
      throw new Error('导入的 PDF 与本套使用的核对版本不同。请打开“来源”，下载本套对应的 PDF 后导入。');
    }
    const previous = documents.get(paper.id);
    documents.set(paper.id, parsed);
    if (previous) previous.destroy().catch(() => {});
    if (!record.pdf || file || isFromNetwork) {
      record.pdf = blob;
      persist(paper.id);
    }
    if (current?.paper.id === paper.id) {
      renderReader();
      renderQuestions();
    }
    if (file) notify('原卷已导入');
  } catch (error) {
    const message = error.name === 'AbortError' || error instanceof TypeError
      ? '连接来源超时。可重试读取，或下载后导入 PDF。'
      : error.message || '暂时无法读取该 PDF。';
    if (!documents.has(paper.id)) {
      failures.set(paper.id, message);
      if (current?.paper.id === paper.id) renderReader();
    }
    if (file) notify(message);
  } finally {
    if (loads.get(paper.id) === task) loads.delete(paper.id);
  }
}
function handleAction(action) {
  if (action === 'close') return dialog.close();
  if (action === 'restore') return backupFile.click();
  if (action === 'export') return exportBackup();
  if (!current) return;
  const { paper, passage } = current;
  const record = recordOf(paper.id);
  switch (action) {
    case 'source':
      showDialog('原卷与参考答案', `<p class="small muted">本套按所链接试卷的题号和选项顺序批改。答案为公开参考答案。首次读取 PDF 需要联网。</p>
        <div class="links"><a href="${paper.pdf}" target="_blank" rel="noopener">本套原卷 PDF</a>
        <a href="${paper.nju}" target="_blank" rel="noopener">南京大学平台 · 同套试题与参考答案</a>
        <a href="${sources[paper.month]}" target="_blank" rel="noopener">新东方 · 同场参考答案</a></div>
        ${paper.dispute ? '<p class="small muted">' + paper.dispute + '</p>' : ''}
        <div class="action-row">${closeButton()}</div>`);
      break;
    case 'import':
      importId = paper.id;
      paperFile.click();
      break;
    case 'reload':
      renderReader();
      loadPaper(paper);
      break;
    case 'finger':
      settings.finger = !settings.finger;
      if (settings.finger && settings.mode === 'read') settings.mode = 'pen';
      updateToolbar();
      break;
    case 'wide': {
      settings.wide = !settings.wide;
      main.querySelector('.workspace').classList.toggle('wide', settings.wide);
      const button = main.querySelector('[data-act="wide"]');
      button.setAttribute('aria-pressed', String(settings.wide));
      button.textContent = settings.wide ? '恢复双栏' : '放大阅读区';
      renderReader();
      break;
    }
    case 'undo': {
      const stack = historyFor(paper.id);
      const index = stack.findLastIndex(entry => entry.key.startsWith(passage + '-') && paints.has(entry.key));
      if (index === -1) return;
      const [{ key, before }] = stack.splice(index, 1);
      record.ink[key] = before;
      paints.get(key)?.repaint();
      persist(paper.id);
      updateToolbar();
      break;
    }
    case 'grade': {
      const remaining = 10 - timeCount(record);
      if (!remaining) return handleAction('confirm-grade');
      showDialog('交卷并批改', `<p>还有 ${remaining} 题未答。交卷后会显示参考答案和得分。</p>
        <div class="action-row">${closeButton('继续作答')}<button class="button primary" data-act="confirm-grade">确认交卷</button></div>`);
      break;
    }
    case 'confirm-grade':
      if (!timeCount(record)) return;
      record.submitted = true;
      persist(paper.id);
      if (dialog.open) dialog.close();
      renderQuestions();
      document.querySelector('#questions').scrollTop = 0;
      break;
    case 'retry':
      showDialog('重做这套', `<p>清除本套答题记录，保留原卷、笔迹和文字笔记。</p>
        <div class="action-row">${closeButton('取消')}<button class="button danger" data-act="confirm-retry">清除作答并重做</button></div>`);
      break;
    case 'confirm-retry':
      record.answers = {};
      record.submitted = false;
      persist(paper.id);
      dialog.close();
      if (passage) location.hash = practiceLink(paper.id);
      else renderQuestions();
      notify('可以重新作答');
      break;
  }
}

async function downloadPdf(url, milliseconds) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), milliseconds);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error('原卷来源暂时无法连接。可重试，或从“文件”导入 PDF。');
    return await response.blob();
  } finally {
    clearTimeout(timeout);
  }
}

function chooseAnswer(value) {
  if (!current) return;
  const id = current.paper.id;
  const record = recordOf(id);
  if (record.submitted) return;
  const number = value.slice(0, 2);
  const letter = value.slice(-1);
  record.answers[number] = letter;
  persist(id);
  renderQuestions();
}

function route() {
  const hash = location.hash;
  const match = hash.match(/^#paper\/(\d{2}-\d{2})\/(1|2)$/);
  if (match && byId[match[1]]) {
    const samePaper = current?.paper.id === match[1];
    renderPractice(byId[match[1]], Number(match[2]) - 1);
    if (!samePaper || window.scrollY > main.offsetTop + 260) window.scrollTo(0, 0);
  } else if (hash === '#notes') {
    renderNotes();
    window.scrollTo(0, 0);
  } else {
    renderHome();
    window.scrollTo(0, 0);
  }
}

document.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;
  const { act, pick, mode, passage, filter: selectedFilter } = button.dataset;
  if (act) handleAction(act);
  else if (pick) chooseAnswer(pick);
  else if (current && passage !== undefined) location.hash = practiceLink(current.paper.id, Number(passage));
  else if (mode) {
    settings.mode = mode;
    updateToolbar();
  } else if (selectedFilter) {
    filter = selectedFilter;
    renderHome();
    main.querySelector('[data-filter="' + filter + '"]')?.focus({ preventScroll: true });
  }
});

document.querySelector('#backupButton').addEventListener('click', () => {
  showDialog('备份和恢复', `<p>导出原卷、作答和笔记，或把备份导入另一台设备。恢复时会替换备份中涉及的试卷记录。</p>
    <div class="action-row"><button class="button primary" data-act="export">导出备份</button>
      <button class="button" data-act="restore">导入备份</button>${closeButton()}</div>`);
});

async function exportBackup() {
  try {
    await pendingSaves.catch(() => {});
    const blob = await makeBackup(records);
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'CET4-2025-' + new Date().toISOString().slice(0, 10) + '.json';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    notify('备份文件已生成');
  } catch {
    notify('备份失败，请重试');
  }
}

paperFile.addEventListener('change', async () => {
  const file = paperFile.files?.[0];
  const paper = byId[importId];
  paperFile.value = '';
  if (file && paper) {
    if (loads.has(paper.id)) {
      notify('原卷正在读取，请稍候再导入');
      return;
    }
    await loadPaper(paper, file);
  }
});

backupFile.addEventListener('change', async () => {
  const file = backupFile.files?.[0];
  backupFile.value = '';
  if (!file) return;
  if (loads.size) {
    notify('原卷正在读取，请稍候再恢复');
    return;
  }
  try {
    const incoming = await readBackup(file, Object.keys(byId), colors);
    await pendingSaves.catch(() => {});
    await saveRecords(incoming);
    for (const id of Object.keys(incoming)) {
      documents.get(id)?.destroy().catch(() => {});
      documents.delete(id);
      historyByPaper.delete(id);
      failures.delete(id);
    }
    records = { ...records, ...incoming };
    dialog.close();
    route();
    notify('备份已恢复');
  } catch (error) {
    notify(error.message || '备份恢复失败');
  }
});

for (const node of document.querySelectorAll('[data-icon]')) node.insertAdjacentHTML('afterbegin', icon(node.dataset.icon));

try {
  records = await readAll();
} catch {
  notify('Safari 储存暂不可用。作答后可导出备份。');
}
window.addEventListener('hashchange', route);
route();

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
