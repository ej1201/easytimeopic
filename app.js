'use strict';
/* ================= 데이터 ================= */
const KEY = 'opic.data.v1';
const TYPES = {
  basic: '기본', past: '과거경험', compare: '비교·변화',
  'rp-ask': '롤플·질문', 'rp-solve': '롤플·해결', 'rp-exp': '롤플·경험'
};
const PARTS = { 1: '주제별', 2: '롤플레이', 3: '돌발주제' };
const DRILL_FILTERS = [
  ['all', '전체'], ['basic', '기본'], ['past', '과거경험'], ['compare', '비교·변화'], ['rp', '롤플레이']
];

let db = load();
function load() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY));
    if (d && Array.isArray(d.groups) && Array.isArray(d.scripts)) {
      d.stats = d.stats || {}; d.settings = Object.assign({ rate: 0.9, voice: '', favs: [] }, d.settings);
      return d;
    }
  } catch (e) { }
  return fresh();
}
function fresh() {
  const s = window.SEED ? JSON.parse(JSON.stringify(window.SEED)) : { groups: [], scripts: [] };
  return { groups: s.groups, scripts: s.scripts, stats: {}, settings: { rate: 0.9, voice: '', favs: [] } };
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(db)); }
  catch (e) { toast('저장 공간이 부족해요. 백업 후 정리해 주세요.'); }
}
const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
const getScript = id => db.scripts.find(s => s.id === id);
const getGroup = id => db.groups.find(g => g.id === id);

/* ================= 유틸 ================= */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const wordCount = t => (t.match(/[A-Za-z0-9'’]+/g) || []).length;
const fmt = sec => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
const scoreCls = n => n == null ? 'none' : n >= 80 ? 'hi' : n >= 60 ? 'mid' : 'lo';
const today = () => new Date().toISOString().slice(0, 10);
let toastT;
function toast(msg) {
  const el = $('#toast'); el.textContent = msg; el.classList.add('on');
  clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), 2200);
}
function sentences(text) {
  return text.split(/\n\s*\n/).map(p => (p.match(/[^.!?]+[.!?]+["')]*\s*|[^.!?]+$/g) || [p]).map(x => x.trim()).filter(Boolean));
}
function rnd(i, seed) {
  let h = Math.imul(i + 1, 374761393) + Math.imul(seed + 1, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
/** 문단 → 단어 span. wf(wordIndex, token) 가 단어별 HTML을 만든다 */
function renderWords(text, wf) {
  let wi = 0;
  return text.split(/\n\s*\n/).map(p =>
    '<p>' + p.split(/(\s+)/).map(tok => /\S/.test(tok) ? wf(wi++, tok) : tok).join('') + '</p>').join('');
}
function targetSec(s) { return Math.max(20, Math.round(wordCount(s.text) / 2.2)); }

/* 질문 프롬프트 (모의연습용) */
function promptFor(s) {
  const g = getGroup(s.group), n = g ? g.name.replace(/\s*\(.*\)/, '') : '';
  const t = `[${n}] `;
  switch (s.type) {
    case 'basic': return t + 'Tell me about this topic. Describe it in detail and tell me what you like about it.';
    case 'past': return t + 'Tell me about a memorable experience related to this topic. What happened, and how did you feel?';
    case 'compare': return t + 'How has this changed over the years? Compare the past with the present.';
    case 'rp-ask': return t + 'Role-play: you want to find out more about this. Call and ask 3–4 questions.';
    case 'rp-solve': return t + 'Role-play: a problem has come up. Explain the situation and suggest 2–3 alternatives.';
    case 'rp-exp': return t + 'Role-play: have you ever had a similar problem or experience? Tell me about it.';
  }
  return s.title;
}

/* ================= 라우터 ================= */
const view = $('#view'), titleEl = $('#title'), backBtn = $('#backBtn'), topActions = $('#topActions');
const go = h => { location.hash = h; };
backBtn.onclick = () => history.length > 1 ? history.back() : go('#/list');
$$('#tabbar button').forEach(b => b.onclick = () => go('#/' + b.dataset.tab));
window.addEventListener('hashchange', route);

const LOGO = '<svg class="logo" viewBox="0 0 512 512" aria-hidden="true"><rect width="512" height="512" rx="112" fill="var(--app-primary)"/><path d="M156 236v80M206 196v160M256 156v240M306 206v140M356 246v60" stroke="#fff" stroke-width="36" stroke-linecap="round" fill="none"/><circle cx="392" cy="120" r="40" fill="var(--app-accent)"/></svg>';
function setTop(title, { back = false, actions = '', logo = false } = {}) {
  if (logo) titleEl.innerHTML = LOGO + '<span>EasyTime <em>OPIc</em></span>'; else titleEl.textContent = title; backBtn.hidden = !back; topActions.innerHTML = actions;
  document.body.classList.toggle('hide-tabs', back);
}
function route() {
  stopTTS(); stopRec(true);
  const [path, qs] = location.hash.slice(1).split('?');
  const p = path.split('/').filter(Boolean), q = Object.fromEntries(new URLSearchParams(qs || ''));
  const tab = p[0] || 'list';
  $$('#tabbar button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  view.scrollTop = 0;
  ({ list: viewList, script: () => viewScript(p[1], q), edit: () => viewEdit(p[1], q), drill: viewDrill, expr: viewExpr, stats: viewStats, settings: viewSettings }[tab] || viewList)();
}

/* ================= 목록 ================= */
const L = { part: 0, q: '' };
function statOf(id) { return db.stats[id]; }
function viewList() {
  setTop('', { logo: true, actions: '<button class="icon-btn txt" id="newBtn">+ 추가</button>' });
  $('#newBtn').onclick = () => go('#/edit/new');
  view.innerHTML = `
    <input type="search" id="q" placeholder="스크립트 검색 (제목·내용·주제)" value="${esc(L.q)}">
    <div class="chips" style="margin-top:8px">${[0, 1, 2, 3].map(n =>
      `<button class="chip ${L.part === n ? 'on' : ''}" data-part="${n}">${n ? PARTS[n] : '전체'}</button>`).join('')}</div>
    <div id="groups"></div>`;
  $('#q').oninput = e => { L.q = e.target.value; drawGroups(); };
  $$('[data-part]').forEach(b => b.onclick = () => { L.part = +b.dataset.part; viewList(); });
  drawGroups();
}
function drawGroups() {
  const q = L.q.trim().toLowerCase(); let html = '', lastPart = 0, shown = 0;
  for (const g of db.groups) {
    if (L.part && g.part !== L.part) continue;
    let items = db.scripts.filter(s => s.group === g.id);
    if (q) items = items.filter(s => (g.name + s.title + s.text).toLowerCase().includes(q));
    if (!items.length && (q || false)) continue;
    shown++;
    if (g.part !== lastPart && !L.part) { html += `<div class="part-label">${PARTS[g.part] || '기타'}</div>`; lastPart = g.part; }
    html += `<details class="grp" ${q ? 'open' : ''}><summary><span>${esc(g.name)}</span><span class="sub">${items.length}</span>
      <button class="icon-btn" style="font-size:16px;min-width:36px;min-height:36px;padding:2px 8px" data-ren="${g.id}" aria-label="이름 변경">✎</button></summary>
      ${g.note ? `<div class="sub" style="padding:0 14px 8px">${esc(g.note)}</div>` : ''}
      ${items.map(s => { const st = statOf(s.id); return `<div class="item" data-id="${s.id}">
        <span class="tag ${s.type}">${TYPES[s.type] || '기타'}</span>
        <div class="grow"><div>${esc(s.title)}</div><div class="sub">${wordCount(s.text)}단어 · 약 ${fmt(targetSec(s))}</div></div>
        <span class="score ${scoreCls(st && st.last)}">${st ? st.last + '%' : '미연습'}</span></div>`; }).join('')}
    </details>`;
  }
  $('#groups').innerHTML = html || '<div class="empty">스크립트가 없어요.<br>우측 위 “+ 추가”로 만들거나<br>설정 → “백업 불러오기”로 가져오세요.</div>';
  $$('.item', $('#groups')).forEach(el => el.onclick = () => go('#/script/' + el.dataset.id));
  $$('[data-ren]', $('#groups')).forEach(b => b.onclick = e => {
    e.preventDefault(); e.stopPropagation();
    const g = getGroup(b.dataset.ren), n = prompt('주제 이름', g.name);
    if (n && n.trim()) { g.name = n.trim(); save(); drawGroups(); }
  });
}

/* ================= 편집 ================= */
function viewEdit(id, q) {
  const isNew = id === 'new', s = isNew ? { title: '', type: 'basic', text: '', group: q.group || (db.groups[0] && db.groups[0].id) || 'new' } : getScript(id);
  if (!s) return go('#/list');
  setTop(isNew ? '스크립트 추가' : '스크립트 수정', { back: true, actions: '<button class="icon-btn txt" id="saveBtn">저장</button>' });
  view.innerHTML = `
    <label class="f">주제</label>
    <select id="fg">${db.groups.map(g => `<option value="${g.id}" ${g.id === s.group ? 'selected' : ''}>${esc(PARTS[g.part] || '')} · ${esc(g.name)}</option>`).join('')}
      <option value="new" ${s.group === 'new' ? 'selected' : ''}>＋ 새 주제 만들기…</option></select>
    <div id="newg" ${s.group === 'new' ? '' : 'hidden'}>
      <label class="f">새 주제 이름</label><input type="text" id="fgn" placeholder="예: 반려동물">
      <label class="f">분류</label><select id="fgp">${[1, 2, 3].map(n => `<option value="${n}">${PARTS[n]}</option>`).join('')}</select>
    </div>
    <label class="f">유형</label>
    <select id="ft">${Object.entries(TYPES).map(([k, v]) => `<option value="${k}" ${k === s.type ? 'selected' : ''}>${v}</option>`).join('')}</select>
    <label class="f">제목</label><input type="text" id="fti" value="${esc(s.title)}" placeholder="예: 과거 경험: 기억에 남는 프로젝트">
    <label class="f">스크립트 (문단은 빈 줄로 구분)</label>
    <textarea id="fx" placeholder="영어 스크립트를 입력하세요">${esc(s.text)}</textarea>
    <div class="sub" id="cnt" style="margin-top:4px"></div>
    ${isNew ? '' : '<div class="btns"><button class="btn bad" id="delBtn">이 스크립트 삭제</button></div>'}`;
  const cnt = () => { const n = wordCount($('#fx').value); $('#cnt').textContent = `${n}단어 · 말하기 약 ${fmt(Math.round(n / 2.2))} (분당 130단어 기준)`; };
  $('#fx').oninput = cnt; cnt();
  $('#fg').onchange = e => $('#newg').hidden = e.target.value !== 'new';
  $('#saveBtn').onclick = () => {
    const title = $('#fti').value.trim(), text = $('#fx').value.trim().replace(/\r/g, '');
    if (!title || !text) return toast('제목과 스크립트를 입력해 주세요');
    let gid = $('#fg').value;
    if (gid === 'new') {
      const name = $('#fgn').value.trim(); if (!name) return toast('새 주제 이름을 입력해 주세요');
      gid = uid('g'); db.groups.push({ id: gid, name, part: +$('#fgp').value });
    }
    if (isNew) db.scripts.push({ id: uid('s'), group: gid, title, type: $('#ft').value, text });
    else Object.assign(s, { group: gid, title, type: $('#ft').value, text });
    save(); toast('저장했어요'); history.back();
  };
  if (!isNew) $('#delBtn').onclick = () => {
    if (!confirm(`“${s.title}” 스크립트를 삭제할까요?`)) return;
    db.scripts = db.scripts.filter(x => x.id !== s.id); delete db.stats[s.id];
    if (!db.scripts.some(x => x.group === s.group)) db.groups = db.groups.filter(g => g.id !== s.group);
    save(); toast('삭제했어요'); go('#/list');
  };
}

/* ================= 연습 화면 ================= */
const P = { id: null, mode: 'read', level: 1, seed: 1, revealed: new Set(), view: 'hide', asr: true, drill: false, exam: false, examAuto: false, replays: 1 };
function viewScript(id, q) {
  const s = getScript(id); if (!s) return go('#/list');
  if (P.id !== id || q.mode) {
    Object.assign(P, { id, mode: q.mode || 'read', level: 1, seed: 1, revealed: new Set(), view: 'hide', drill: !!q.drill, exam: !!q.exam, examAuto: !!q.exam, replays: 1 });
    if (P.exam) P.asr = !!SR;
  }
  const g = getGroup(s.group);
  setTop(g ? g.name : '연습', { back: true, actions: `<button class="icon-btn txt" id="editBtn">수정</button>` });
  $('#editBtn').onclick = () => go('#/edit/' + id);
  view.innerHTML = `
    <div class="row" style="margin:0 2px 10px"><span class="tag ${s.type}">${TYPES[s.type]}</span><b class="grow">${esc(s.title)}</b></div>
    <div class="seg" id="modes">
      <button data-m="read">듣기·읽기</button><button data-m="memo">암기</button><button data-m="speak">말하기</button></div>
    <div id="pane"></div>`;
  $$('#modes button').forEach(b => {
    b.classList.toggle('on', b.dataset.m === P.mode);
    b.onclick = () => { stopTTS(); stopRec(true); P.mode = b.dataset.m; viewScript(id, {}); };
  });
  ({ read: paneRead, memo: paneMemo, speak: paneSpeak }[P.mode])(s, $('#pane'));
}

/* ---- 듣기·읽기 ---- */
let ttsRun = 0, voices = [];
function loadVoices() { try { voices = speechSynthesis.getVoices(); } catch (e) { } }
loadVoices(); try { speechSynthesis.onvoiceschanged = loadVoices; } catch (e) { }
function pickVoice() {
  return voices.find(v => v.name === db.settings.voice) || voices.find(v => /en[-_]US/i.test(v.lang)) || voices.find(v => /^en/i.test(v.lang));
}
function stopTTS() { ttsRun++; try { speechSynthesis.cancel(); } catch (e) { } }
function speakList(list, start, onIdx, onDone) {
  if (!('speechSynthesis' in window)) return toast('이 브라우저는 음성 재생을 지원하지 않아요');
  stopTTS(); const run = ttsRun; let i = start;
  const next = () => {
    if (run !== ttsRun) return;
    if (i >= list.length) return onDone && onDone();
    const u = new SpeechSynthesisUtterance(list[i]); u.lang = 'en-US'; u.rate = db.settings.rate;
    const v = pickVoice(); if (v) u.voice = v;
    onIdx && onIdx(i);
    u.onend = () => { i++; next(); };
    u.onerror = () => { if (run === ttsRun) { i++; next(); } };
    speechSynthesis.speak(u);
  };
  next();
}
function paneRead(s, box) {
  const paras = sentences(s.text), flat = paras.flat();
  let k = 0;
  box.innerHTML = `
    <div class="card"><div class="row">
      <button class="btn pri" id="play">▶ 재생</button><button class="btn" id="stop">■</button>
      <div class="range grow"><span>속도</span><input type="range" id="rate" min="0.6" max="1.3" step="0.05" value="${db.settings.rate}"><span id="rv">${db.settings.rate}x</span></div></div>
      <div class="hint">문장을 탭하면 그 문장부터 읽어줘요. 속도를 낮춰 따라 말하기(쉐도잉)를 해보세요.</div></div>
    ${aiBlock('AI로 이 스크립트 첨삭받기')}
    <div class="card script">${paras.map(p => '<p>' + p.map(t => `<span class="sent" data-k="${k++}">${esc(t)} </span>`).join('') + '</p>').join('')}</div>`;
  const mark = i => { $$('.sent', box).forEach(e => e.classList.toggle('now', +e.dataset.k === i)); const el = $(`.sent[data-k="${i}"]`, box); if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' }); };
  const play = from => speakList(flat, from, mark, () => mark(-1));
  $('#play').onclick = () => play(0);
  $('#stop').onclick = () => { stopTTS(); mark(-1); };
  $('#rate').oninput = e => { db.settings.rate = +e.target.value; $('#rv').textContent = e.target.value + 'x'; save(); };
  $$('.sent', box).forEach(e => e.onclick = () => play(+e.dataset.k));
  bindAi(box, () => scriptPrompt(s));
}

/* ---- 암기 ---- */
const LEVELS = ['전체', '30%', '55%', '80%', '첫글자'];
function paneMemo(s, box) {
  box.innerHTML = `
    <div class="card"><div class="seg" id="lv" style="margin-bottom:8px">${LEVELS.map((l, i) => `<button data-l="${i}" class="${i === P.level ? 'on' : ''}">${l}</button>`).join('')}</div>
      <div class="row"><div class="hint grow" style="margin:0">가려진 단어를 탭하면 열려요. 머릿속으로 말해 본 뒤 확인하세요.</div>
      <button class="btn" id="shuf">🔀</button></div></div>
    <div class="card script" id="txt"></div>`;
  const draw = () => {
    const frac = [0, .3, .55, .8, 1][P.level];
    $('#txt').innerHTML = renderWords(s.text, (i, tok) => {
      const hide = frac > 0 && !P.revealed.has(i) && (P.level === 4 || rnd(i, P.seed) < frac);
      if (!hide) return `<span class="w" data-i="${i}">${esc(tok)}</span>`;
      if (P.level === 4) return `<span class="w hid first" data-i="${i}"><u>${esc(tok[0])}</u>${esc(tok.slice(1))}</span>`;
      return `<span class="w hid" data-i="${i}">${esc(tok)}</span>`;
    });
    $$('.w.hid', $('#txt')).forEach(e => e.onclick = () => { P.revealed.add(+e.dataset.i); draw(); });
  };
  $$('#lv button').forEach(b => b.onclick = () => { P.level = +b.dataset.l; P.revealed.clear(); paneMemo(s, box); });
  $('#shuf').onclick = () => { P.seed++; P.revealed.clear(); draw(); };
  draw();
}

