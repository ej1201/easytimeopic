'use strict';
/* ---- 말하기 ---- */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const R = { rec: false, base: '', cur: '', t0: 0, timer: null, recog: null, mr: null, chunks: [], stream: null, done: false };
function stopRec(silent) {
  const was = R.rec; R.rec = false; clearInterval(R.timer);
  try { R.recog && R.recog.stop(); } catch (e) { }
  try { R.mr && R.mr.state !== 'inactive' && R.mr.stop(); } catch (e) { }
  if (R.stream) { R.stream.getTracks().forEach(t => t.stop()); R.stream = null; }
  if (silent) { R.recog = null; R.mr = null; R.done = true; }
  return was;
}
const NUMW = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'.split(' ');
function normPieces(tok) {
  return tok.toLowerCase().replace(/[’‘]/g, "'").replace(/[-–—/]/g, ' ')
    .replace(/\bi'm\b/g, 'i am').replace(/n't\b/g, ' not').replace(/'re\b/g, ' are').replace(/'ve\b/g, ' have').replace(/'ll\b/g, ' will').replace(/'d\b/g, ' would').replace(/'/g, '').replace(/[^a-z0-9 ]/g, '')
    .split(' ').filter(Boolean).map(w => /^\d+$/.test(w) && +w <= 20 ? NUMW[+w] : w);
}
/** 스크립트 단어 중 말한 내용에 포함된 비율(LCS 기준) */
function analyze(text, spoken) {
  const sw = []; // {n, tok}
  let ti = 0; text.split(/\s+/).filter(Boolean).forEach(tok => { normPieces(tok).forEach(n => sw.push({ n, tok: ti })); ti++; });
  const tw = spoken.split(/\s+/).filter(Boolean).flatMap(normPieces);
  const n = sw.length, m = tw.length, W = m + 1, dp = new Uint16Array((n + 1) * W);
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++)
    dp[i * W + j] = sw[i - 1].n === tw[j - 1] ? dp[(i - 1) * W + j - 1] + 1 : Math.max(dp[(i - 1) * W + j], dp[i * W + j - 1]);
  const hit = new Set(); let i = n, j = m;
  while (i > 0 && j > 0) {
    if (sw[i - 1].n === tw[j - 1]) { hit.add(i - 1); i--; j--; }
    else if (dp[(i - 1) * W + j] >= dp[i * W + j - 1]) i--; else j--;
  }
  const missTok = new Set(); sw.forEach((w, k) => { if (!hit.has(k)) missTok.add(w.tok); });
  return { score: n ? Math.round(hit.size / n * 100) : 0, missTok, spokenWords: tw.length };
}
function addAttempt(id, a) {
  const st = db.stats[id] || (db.stats[id] = { tries: 0, best: 0, last: 0, history: [] });
  st.tries++; st.last = a.score; st.best = Math.max(st.best, a.score);
  st.history.push({ d: today(), t: Date.now(), ...a }); if (st.history.length > 50) st.history.shift();
  save();
}

function paneSpeak(s, box) {
  const est = targetSec(s), sents = sentences(s.text);
  const prompt = promptFor(s);
  const canASR = !!SR, asr = P.asr && canASR;
  box.innerHTML = `
    <div class="card"><div class="sub">문제${P.exam ? ' (시험 모드: 문제는 음성으로 나오고 다시 듣기는 1회)' : ''}</div>
      ${P.exam ? `<details style="margin:6px 0"><summary class="sub" style="cursor:pointer">문제 텍스트 보기</summary><div style="margin-top:6px">${esc(prompt)}</div></details>`
        : `<div style="margin:4px 0 8px">${esc(prompt)}</div>`}
      <button class="btn" id="askTts">🔊 ${P.exam ? '다시 듣기' : '질문 듣기'}</button></div>
    <div class="seg" id="sv">
      <button data-v="hide">가리기</button><button data-v="hint">힌트</button><button data-v="show">보기</button></div>
    <div class="card" id="cue" ${P.view === 'hide' ? 'hidden' : ''}></div>
    <div class="seg" id="sm">
      <button data-a="1" ${canASR ? '' : 'disabled'}>🎙 음성인식 채점</button><button data-a="0">🔴 녹음만</button></div>
    ${canASR ? '' : '<div class="hint">이 브라우저는 음성인식을 지원하지 않아요. 안드로이드 Chrome에서 채점 기능을 쓸 수 있고, 지금은 녹음 모드로 연습할 수 있어요.</div>'}
    <div class="card"><div class="timer"><span id="tm">0:00</span><small>스크립트 기준 약 ${fmt(est)} · IH 이상은 막힘 없이 길게 이어 말하기</small></div>
      <button class="rec" id="rec" aria-label="녹음 시작">🎙</button>
      <div class="live" id="live">${asr ? '버튼을 누르고 스크립트를 보지 않고 말해 보세요.' : '버튼을 누르고 말한 뒤, 다시 들어보며 스스로 평가해요.'}</div></div>
    <div id="result"></div>`;
  $$('#sv button').forEach(b => { b.classList.toggle('on', b.dataset.v === P.view); b.onclick = () => { P.view = b.dataset.v; paneSpeak(s, box); }; });
  $$('#sm button').forEach(b => { b.classList.toggle('on', (b.dataset.a === '1') === asr); b.onclick = () => { P.asr = b.dataset.a === '1'; paneSpeak(s, box); }; });
  const cue = $('#cue');
  if (P.view === 'show') cue.innerHTML = `<div class="script">${renderWords(s.text, (i, t) => esc(t))}</div>`;
  if (P.view === 'hint') cue.innerHTML = `<div class="sub" style="margin-bottom:6px">문장 첫 부분만 보고 이어 말해 보세요</div>` +
    sents.map(p => `<p style="margin:0 0 10px">${p.map(t => `<span style="background:var(--app-surface-muted);padding:2px 8px;border-radius:8px;margin-right:6px;display:inline-block;margin-bottom:4px">${esc(t.split(/\s+/).slice(0, 3).join(' '))} …</span>`).join('')}</p>`).join('');
  const qText = prompt.replace(/^\[[^\]]*\]\s*/, '');
  $('#askTts').onclick = () => {
    if (P.exam) { if (P.replays <= 0) return toast('시험에서는 문제를 한 번만 다시 들을 수 있어요'); P.replays--; }
    speakList([qText], 0);
  };

  const recBtn = $('#rec'), live = $('#live'), tm = $('#tm');
  recBtn.onclick = async () => {
    if (R.rec) return finish();
    stopTTS(); $('#result').innerHTML = '';
    Object.assign(R, { base: '', cur: '', chunks: [], done: false });
    try {
      if (asr) startASR(live);
      else {
        R.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        R.mr = new MediaRecorder(R.stream);
        R.mr.ondataavailable = e => e.data.size && R.chunks.push(e.data);
        R.mr.onstop = () => { if (!R.done) { R.done = true; showRecResult(s, new Blob(R.chunks, { type: R.mr.mimeType || 'audio/webm' })); } };
        R.mr.start();
      }
    } catch (e) { return toast('마이크를 사용할 수 없어요. 권한과 HTTPS 접속을 확인해 주세요.'); }
    R.rec = true; R.t0 = Date.now(); recBtn.classList.add('on'); recBtn.textContent = '■';
    if (!asr) live.textContent = '녹음 중… 끝나면 ■ 를 눌러 주세요';
    R.timer = setInterval(() => {
      const el = (Date.now() - R.t0) / 1000; tm.textContent = fmt(el);
      if (P.exam && el >= 120) { toast('제한 시간(2분)이 끝났어요'); finish(); }
    }, 250);
  };
  function finish() {
    const sec = (Date.now() - R.t0) / 1000; R.sec = sec;
    stopRec(); recBtn.classList.remove('on'); recBtn.textContent = '🎙'; tm.textContent = fmt(sec);
    if (asr) { live.textContent = '채점 중…'; setTimeout(() => finalizeASR(s), 1200); }
  }
  R.onSilentFail = () => { recBtn.classList.remove('on'); recBtn.textContent = '🎙'; };
  if (P.examAuto) {
    P.examAuto = false; live.textContent = '문제를 들려드려요… 끝나면 자동으로 녹음이 시작돼요.';
    speakList([qText], 0, null, () => setTimeout(() => { if (!R.rec && $('#rec') === recBtn) recBtn.onclick(); }, 800));
  }
}
function startASR(live) {
  const r = new SR(); r.lang = 'en-US'; r.continuous = true; r.interimResults = true; R.recog = r;
  r.onresult = e => {
    let t = ''; for (let i = 0; i < e.results.length; i++) t += e.results[i][0].transcript + ' ';
    R.cur = t; live.textContent = (R.base + R.cur).trim().slice(-220);
  };
  r.onerror = e => {
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { toast('마이크 권한을 허용해 주세요 (HTTPS 필요)'); R.rec = false; R.onSilentFail && R.onSilentFail(); clearInterval(R.timer); }
  };
  r.onend = () => { if (R.rec) { R.base += R.cur + ' '; R.cur = ''; try { r.start(); } catch (e) { } } };
  r.start();
}
function finalizeASR(s) {
  if (R.done) return; R.done = true;
  const spoken = (R.base + ' ' + R.cur).trim(), box = $('#result'); if (!box) return;
  $('#live').textContent = '';
  if (!spoken) { box.innerHTML = '<div class="card empty" style="padding:20px">인식된 음성이 없어요. 마이크 가까이에서 다시 해보세요.</div>'; return; }
  const a = analyze(s.text, spoken), sec = Math.max(1, R.sec), wpm = Math.round(a.spokenWords / (sec / 60));
  addAttempt(s.id, { score: a.score, sec: Math.round(sec), wpm, mode: 'asr' });
  const miss = renderWords(s.text, (i, t) => `<span class="w ${a.missTok.has(i) ? 'miss' : 'ok'}">${esc(t)}</span>`);
  box.innerHTML = `
    <div class="card"><div class="big-score ${scoreCls(a.score)} score" style="font-size:46px;text-align:center">${a.score}%</div>
      <div class="sub" style="text-align:center;margin-bottom:10px">스크립트 내용 재현율 · ${a.score >= 80 ? '훌륭해요! 🎉' : a.score >= 60 ? '좋아요, 빠진 부분을 다시 확인해요' : '스크립트를 더 익힌 뒤 다시 도전!'}</div>
      <div class="kv"><div><b>${fmt(sec)}</b><span class="sub">말한 시간</span></div><div><b>${wpm}</b><span class="sub">단어/분</span></div><div><b>${a.spokenWords}</b><span class="sub">말한 단어</span></div></div>
      <div class="hint">말하기 속도는 분당 110~150단어가 자연스러워요. 빨간 단어는 빠지거나 다르게 인식된 부분이에요.</div></div>
    <div class="card script">${miss}</div>
    <div class="card"><div class="sub">인식된 내용</div><div>${esc(spoken)}</div></div>
    ${aiBlock('AI 첨삭 받기 (내가 말한 내용 기준)')}
    ${nextBtns()}`;
  bindAi(box, () => speechPrompt(s, spoken));
  bindNext();
}
function showRecResult(s, blob) {
  const box = $('#result'); if (!box) return;
  $('#live').textContent = '';
  const url = URL.createObjectURL(blob);
  box.innerHTML = `<div class="card"><div class="sub" style="margin-bottom:6px">내 녹음 듣기</div><audio controls src="${url}" style="width:100%"></audio>
    <div class="sub" style="margin:12px 0 6px">스스로 평가해 기록하기</div>
    <div class="btns"><button class="btn" data-r="45">😣 아쉬워요</button><button class="btn" data-r="70">😐 보통</button><button class="btn" data-r="95">😊 좋아요</button></div></div>
    <div class="card script">${renderWords(s.text, (i, t) => esc(t))}</div>${nextBtns()}`;
  $$('[data-r]', box).forEach(b => b.onclick = () => { addAttempt(s.id, { score: +b.dataset.r, sec: Math.round(R.sec || 0), mode: 'rec' }); toast('기록했어요'); b.parentNode.innerHTML = '<span class="sub">기록 완료 ✔</span>'; });
  bindNext();
}
function nextBtns() {
  return `<div class="btns"><button class="btn" id="again">↻ 다시 하기</button>${P.drill ? '<button class="btn pri" id="nextQ">다음 문제 ▶</button>' : ''}</div>`;
}
function bindNext() {
  const a = $('#again'); if (a) a.onclick = () => { P.examAuto = P.exam; viewScript(P.id, {}); };
  const n = $('#nextQ'); if (n) n.onclick = () => startDrill();
}

/* ================= AI 첨삭 ================= */
const AI_ENABLED = false; // 나중에 true 로 바꾸면 AI 첨삭 버튼과 설정 카드가 다시 나타남
const AI_SYS = '당신은 OPIc(영어 말하기 시험) 전문 코치입니다. 학습자의 목표는 IH(Intermediate High) 이상이고 AL을 지향합니다. 설명은 한국어로, 영어 예시는 영어로 쓰세요. 간결하고 구체적으로, 마크다운 표 없이 **굵게**와 번호 목록만 사용하세요.';
async function aiAsk(user) {
  const key = db.settings.apiKey; if (!key) { toast('설정에서 API 키를 먼저 입력해 주세요'); return null; }
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
    body: JSON.stringify({ model: db.settings.model || 'claude-sonnet-5-5', max_tokens: 1800, system: AI_SYS, messages: [{ role: 'user', content: user }] })
  });
  const j = await r.json();
  if (!r.ok) throw new Error((j.error && j.error.message) || r.status);
  return j.content.map(c => c.text || '').join('');
}
const aiFmt = t => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
function aiBlock(label) { if (!AI_ENABLED) return ''; return `<div class="card" data-ai><button class="btn big" data-aibtn>🤖 ${label}</button><div data-aiout style="white-space:pre-wrap;line-height:1.7;margin-top:10px" hidden></div></div>`; }
function bindAi(root, build) {
  const wrap = $('[data-ai]', root); if (!wrap) return;
  const btn = $('[data-aibtn]', wrap), out = $('[data-aiout]', wrap);
  btn.onclick = async () => {
    btn.disabled = true; btn.textContent = '🤖 분석 중…'; out.hidden = true;
    try {
      const t = await aiAsk(build());
      if (t) { out.innerHTML = aiFmt(t); out.hidden = false; }
    } catch (e) { out.textContent = '오류: ' + e.message + ' (API 키·네트워크를 확인해 주세요)'; out.hidden = false; }
    btn.disabled = false; btn.textContent = '🤖 다시 분석';
  };
}
const speechPrompt = (s, spoken) => `아래는 OPIc 답변 연습입니다.\n\n[문제] ${promptFor(s)}\n\n[내가 실제로 말한 내용 (음성인식 결과라 철자·구두점 오류가 있을 수 있음)]\n${spoken}\n\n[참고: 내 준비 스크립트]\n${s.text}\n\n다음 순서로 답해 주세요.\n1. **총평**: 예상 등급(IM/IH/AL)과 이유 2~3줄\n2. **문법·시제 교정**: 3~5개 (원문 → 수정, 이유 한 줄)\n3. **어휘·표현 업그레이드**: 3개 (밋밋한 표현 → 더 자연스러운 표현)\n4. **구성·구체성**: 도입-사례-마무리 흐름, 보강할 점\n5. **AL 수준으로 다듬은 버전**: 내가 말한 내용을 살려 자연스러운 구어체로, 비슷한 길이`;
const scriptPrompt = s => `아래는 OPIc 연습용 내 스크립트입니다.\n\n[유형/문제] ${promptFor(s)}\n\n[스크립트]\n${s.text}\n\n다음 순서로 답해 주세요.\n1. **총평**: 이 스크립트로 기대할 수 있는 등급과 이유 2~3줄\n2. **문법·표현 오류**: 있다면 원문 → 수정\n3. **더 좋게 만들기**: 구체적 디테일·감정·연결 표현을 추가할 곳 3가지\n4. **AL 수준 개선 버전**: 전체를 외워 말하기 좋은 자연스러운 구어체로, 길이는 비슷하게\n5. **꼭 외울 핵심 표현 5개**`;

/* ================= 표현 모음 ================= */
const E = { cat: 0, fav: false };
function viewExpr() {
  setTop('표현 모음');
  const favs = new Set(db.settings.favs || []);
  const flat = window.EXPR.flatMap((c, ci) => c.items.map(it => ({ ci, en: it[0], ko: it[1], ex: it[2] })));
  const shown = flat.filter(x => E.fav ? favs.has(x.en) : (E.cat === 0 || x.ci === E.cat - 1));
  view.innerHTML = `<div class="chips"><button class="chip ${E.fav ? 'on' : ''}" data-fav="1">★ 즐겨찾기 ${favs.size}</button>
      <button class="chip ${!E.fav && E.cat === 0 ? 'on' : ''}" data-cat="0">전체</button>
      ${window.EXPR.map((c, i) => `<button class="chip ${!E.fav && E.cat === i + 1 ? 'on' : ''}" data-cat="${i + 1}">${c.cat}</button>`).join('')}</div>
    ${shown.length ? shown.map(x => `<div class="card"><div class="row"><div class="grow"><b>${esc(x.en)}</b><div class="sub">${esc(x.ko)}</div>
        ${x.ex ? `<div style="margin-top:4px;font-style:italic">${esc(x.ex)}</div>` : ''}</div>
        <button class="icon-btn" data-say="${flat.indexOf(x)}" aria-label="듣기">🔊</button>
        <button class="icon-btn" data-star="${flat.indexOf(x)}" aria-label="즐겨찾기">${favs.has(x.en) ? '★' : '☆'}</button></div></div>`).join('')
      : '<div class="empty">즐겨찾기한 표현이 없어요.<br>☆를 눌러 모아 보세요.</div>'}`;
  $$('[data-cat]').forEach(b => b.onclick = () => { E.cat = +b.dataset.cat; E.fav = false; viewExpr(); });
  $('[data-fav]').onclick = () => { E.fav = true; viewExpr(); };
  $$('[data-say]').forEach(b => b.onclick = () => { const x = flat[+b.dataset.say]; speakList([(x.ex || x.en).replace(/…/g, '')], 0); });
  $$('[data-star]').forEach(b => b.onclick = () => {
    const x = flat[+b.dataset.star], f = db.settings.favs || (db.settings.favs = []), i = f.indexOf(x.en);
    i < 0 ? f.push(x.en) : f.splice(i, 1); save(); const y = view.scrollTop; viewExpr(); view.scrollTop = y;
  });
}

/* ================= 모의연습 ================= */
const D = { f: 'all', exam: false };
function pool() {
  return db.scripts.filter(s => D.f === 'all' || (D.f === 'rp' ? s.type.startsWith('rp') : s.type === D.f));
}
function startDrill() {
  const list = pool(); if (!list.length) return toast('해당 유형의 스크립트가 없어요');
  // 미연습·점수 낮은 스크립트를 더 자주 뽑는다
  const w = list.map(s => { const st = statOf(s.id); return st ? 0.25 + (100 - st.last) / 100 : 3; });
  let r = Math.random() * w.reduce((a, b) => a + b, 0), pick = list[0];
  for (let i = 0; i < list.length; i++) { r -= w[i]; if (r <= 0) { pick = list[i]; break; } }
  go(`#/script/${pick.id}?mode=speak&drill=1${D.exam ? '&exam=1' : ''}&t=${Date.now()}`);
}
function viewDrill() {
  setTop('모의연습');
  const n = pool().length;
  view.innerHTML = `
    <div class="card"><b>랜덤 출제 → 외워서 말하기</b>
      <p class="sub" style="margin:6px 0 10px">문제만 보고 스크립트 없이 말해 보세요. 미연습이거나 점수가 낮은 스크립트가 더 자주 나와요.</p>
      <div class="chips">${DRILL_FILTERS.map(([k, v]) => `<button class="chip ${D.f === k ? 'on' : ''}" data-f="${k}">${v}</button>`).join('')}</div>
      <label class="row" style="margin:4px 0 12px;cursor:pointer"><input type="checkbox" id="ex" ${D.exam ? 'checked' : ''}>
        <span>🎧 시험 모드 — 문제를 음성으로 들려주고 자동 녹음 (최대 2분)</span></label>
      <button class="btn pri big" id="go" ${n ? '' : 'disabled'}>시작하기 (${n}개 중 출제)</button></div>
    <div class="card"><b>IH 이상을 위한 체크포인트</b>
      <ul class="sub" style="padding-left:18px;margin:6px 0 0">
        <li>한 답변에서 <b>도입 → 구체적 사례 → 느낀 점/마무리</b> 구조 지키기</li>
        <li>과거 경험은 과거시제, 비교·변화는 <i>used to / these days / compared to</i></li>
        <li>막혀도 멈추지 말고 <i>Let me think… / What I mean is…</i> 로 이어가기</li>
        <li>롤플레이는 질문 3개 이상, 해결은 대안 2~3개 제시</li></ul></div>`;
  $$('[data-f]').forEach(b => b.onclick = () => { D.f = b.dataset.f; viewDrill(); });
  $('#ex').onchange = e => { D.exam = e.target.checked; };
  $('#go').onclick = startDrill;
}

/* ================= 기록 ================= */
function viewStats() {
  setTop('연습 기록');
  const tried = db.scripts.filter(s => statOf(s.id)), all = Object.values(db.stats).reduce((a, s) => a + s.tries, 0);
  const avg = tried.length ? Math.round(tried.reduce((a, s) => a + statOf(s.id).last, 0) / tried.length) : 0;
  const days = [...Array(7)].map((_, i) => { const d = new Date(Date.now() - (6 - i) * 864e5).toISOString().slice(0, 10); return [d, 0]; });
  Object.values(db.stats).forEach(st => st.history.forEach(h => { const x = days.find(d => d[0] === h.d); if (x) x[1]++; }));
  const mx = Math.max(1, ...days.map(d => d[1]));
  const weak = tried.sort((a, b) => statOf(a.id).last - statOf(b.id).last).slice(0, 5);
  const todo = db.scripts.filter(s => !statOf(s.id)).length;
  view.innerHTML = `
    <div class="card"><div class="kv"><div><b>${tried.length}/${db.scripts.length}</b><span class="sub">연습한 스크립트</span></div>
      <div><b>${all}</b><span class="sub">총 연습 횟수</span></div><div><b>${avg}%</b><span class="sub">평균(최근)</span></div></div>
      <div class="bar" style="margin-top:12px"><i style="width:${db.scripts.length ? tried.length / db.scripts.length * 100 : 0}%"></i></div></div>
    <div class="card"><b>최근 7일</b><div class="row" style="align-items:flex-end;height:90px;margin-top:10px;gap:6px">
      ${days.map(([d, n]) => `<div class="grow" style="text-align:center"><div style="background:var(--app-primary);height:${n / mx * 60}px;min-height:${n ? 4 : 0}px;border-radius:4px"></div><div class="sub" style="font-size:11px">${n || ''}<br>${d.slice(8)}</div></div>`).join('')}</div></div>
    <div class="card"><b>더 연습이 필요한 스크립트</b>${weak.length ? weak.map(s => `<div class="item" data-id="${s.id}" style="padding-left:0;padding-right:0"><span class="tag ${s.type}">${TYPES[s.type]}</span><div class="grow">${esc(s.title)}</div><span class="score ${scoreCls(statOf(s.id).last)}">${statOf(s.id).last}%</span></div>`).join('') : '<div class="sub" style="margin-top:6px">아직 기록이 없어요. 말하기 연습을 시작해 보세요!</div>'}
      ${todo ? `<div class="sub" style="margin-top:8px">미연습 ${todo}개</div>` : ''}</div>`;
  $$('.item', view).forEach(el => el.onclick = () => go('#/script/' + el.dataset.id + '?mode=speak'));
}

/* ================= GitHub 비공개 저장소 불러오기 ================= */
async function ghFetchScripts(repo, token) {
  const h = { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json' };
  let r;
  try { r = await fetch(`https://api.github.com/repos/${repo}/contents/data`, { headers: h }); }
  catch (e) { throw new Error('네트워크 오류예요. 인터넷 연결을 확인해 주세요'); }
  if (r.status === 401) throw new Error('토큰이 올바르지 않거나 만료됐어요');
  if (r.status === 404) throw new Error('저장소나 data 폴더를 찾을 수 없어요 (저장소 이름·토큰 권한 확인)');
  if (!r.ok) throw new Error('GitHub 오류 ' + r.status);
  const files = (await r.json()).filter(f => f.type === 'file' && /\.json$/i.test(f.name)).sort((a, b) => a.name.localeCompare(b.name));
  if (!files.length) throw new Error('data 폴더에 .json 파일이 없어요');
  const out = { groups: [], scripts: [] };
  for (const f of files) {
    const fr = await fetch(f.url, { headers: { ...h, Accept: 'application/vnd.github.raw+json' } });
    if (!fr.ok) throw new Error(`${f.name} 읽기 실패 (${fr.status})`);
    const d = await fr.json();
    if (!Array.isArray(d.groups) || !Array.isArray(d.scripts)) throw new Error(`${f.name} 형식이 올바르지 않아요`);
    out.groups.push(...d.groups); out.scripts.push(...d.scripts);
  }
  return out;
}
/** 같은 id는 받아온 내용으로 갱신, 없는 것은 추가, 폰에서 만든 것(다른 id)은 유지 */
function mergeScripts(d) {
  for (const g of d.groups) { const i = db.groups.findIndex(x => x.id === g.id); i < 0 ? db.groups.push(g) : (db.groups[i] = g); }
  for (const s of d.scripts) { const i = db.scripts.findIndex(x => x.id === s.id); i < 0 ? db.scripts.push(s) : (db.scripts[i] = s); }
}

/* ================= 설정 ================= */
function viewSettings() {
  setTop('설정');
  loadVoices();
  const en = voices.filter(v => /^en/i.test(v.lang));
  view.innerHTML = `
    <div class="card"><b>듣기 음성</b>
      <label class="f">영어 음성</label>
      <select id="vo"><option value="">자동 (en-US)</option>${en.map(v => `<option value="${esc(v.name)}" ${v.name === db.settings.voice ? 'selected' : ''}>${esc(v.name)} (${v.lang})</option>`).join('')}</select>
      <div class="hint">기기에 설치된 음성 목록이에요. 목록이 비어 있으면 자동 음성이 사용돼요.</div></div>
    ${AI_ENABLED ? `<div class="card"><b>🤖 AI 첨삭 (선택)</b>
      <label class="f">Anthropic API 키</label>
      <input type="password" id="ak" placeholder="sk-ant-..." value="${esc(db.settings.apiKey || '')}" autocomplete="off">
      <label class="f">모델</label><input type="text" id="am" value="${esc(db.settings.model || 'claude-sonnet-5-5')}">
      <div class="hint">AI 첨삭을 누르면 해당 스크립트/인식된 내용이 Anthropic API로 전송돼요. 키는 이 기기에만 저장되고 백업 파일에는 포함되지 않아요. 키가 없으면 이 기능만 꺼져 있어요.</div></div>` : ''}
    <div class="card"><b>☁️ GitHub 비공개 저장소에서 불러오기</b>
      <label class="f">저장소 (소유자/이름)</label>
      <input type="text" id="gr" value="${esc(db.settings.ghRepo || 'ej1201/easytimeopic-data')}" autocapitalize="off" autocorrect="off">
      <label class="f">읽기 전용 토큰</label>
      <input type="password" id="gt" placeholder="github_pat_..." value="${esc(db.settings.ghToken || '')}" autocomplete="off">
      <div class="btns"><button class="btn pri" id="gsync">⬇ 불러오기</button></div>
      <div class="hint">저장소의 <code>data/*.json</code>을 가져와요. 같은 스크립트는 GitHub 내용으로 갱신하고, 폰에서 추가한 스크립트와 연습 기록은 그대로 둬요. 토큰은 이 폰에만 저장되고 백업 파일에는 들어가지 않아요.${db.settings.ghSynced ? '<br>마지막 불러오기: ' + esc(new Date(db.settings.ghSynced).toLocaleString('ko-KR')) : ''}</div></div>
    <div class="card"><b>백업 / 복원</b>
      <div class="sub" style="margin:4px 0">스크립트와 기록은 이 기기의 브라우저에만 저장돼요. 정기적으로 백업하세요.</div>
      <div class="btns"><button class="btn" id="exp">⬇ 백업 파일 저장</button><button class="btn" id="imp">⬆ 백업 불러오기</button></div>
      <input type="file" id="file" accept="application/json,.json" hidden></div>
    <div class="card"><b>초기화</b>
      <div class="btns"><button class="btn" id="rstats">연습 기록만 지우기</button><button class="btn bad" id="rall">전체 초기화</button></div></div>
    <div class="card"><b>폰에 설치하기</b><div class="sub" style="margin-top:4px">HTTPS 주소로 접속 → Chrome 메뉴 “홈 화면에 추가”(iOS는 공유 → 홈 화면에 추가). 설치하면 오프라인에서도 열려요.</div></div>`;
  if (AI_ENABLED) $('#ak').onchange = e => { db.settings.apiKey = e.target.value.trim(); save(); toast('API 키를 저장했어요'); };
  if (AI_ENABLED) $('#am').onchange = e => { db.settings.model = e.target.value.trim(); save(); };
  $('#gsync').onclick = async e => {
    const repo = $('#gr').value.trim(), token = $('#gt').value.trim();
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo) || !token) return toast('저장소(소유자/이름)와 토큰을 입력해 주세요');
    db.settings.ghRepo = repo; db.settings.ghToken = token; save();
    const btn = e.currentTarget; btn.disabled = true; btn.textContent = '불러오는 중…';
    try {
      const d = await ghFetchScripts(repo, token);
      if (!confirm(`스크립트 ${d.scripts.length}개를 불러올까요?
(같은 스크립트는 GitHub 내용으로 갱신, 폰에서 추가한 것과 연습 기록은 유지)`)) return;
      mergeScripts(d); db.settings.ghSynced = Date.now(); save(); toast('불러왔어요'); go('#/list');
    } catch (err) { toast(err.message); }
    finally { btn.disabled = false; btn.textContent = '⬇ 불러오기'; }
  };
  $('#vo').onchange = e => { db.settings.voice = e.target.value; save(); };
  $('#exp').onclick = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify({ ...db, settings: { ...db.settings, apiKey: undefined, ghToken: undefined } }, null, 1)], { type: 'application/json' }));
    a.download = `opic-backup-${today()}.json`; a.click(); toast('백업 파일을 저장했어요');
  };
  $('#imp').onclick = () => $('#file').click();
  $('#file').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const d = JSON.parse(await f.text());
      if (!Array.isArray(d.groups) || !Array.isArray(d.scripts)) throw 0;
      if (!confirm(`스크립트 ${d.scripts.length}개를 불러와 현재 데이터를 덮어쓸까요?`)) return;
      const keep = db.settings.apiKey, keepGh = db.settings.ghToken; db = Object.assign({ stats: {} }, d); db.settings = Object.assign({ rate: 0.9, voice: '', favs: [] }, d.settings, { apiKey: keep, ghToken: keepGh }); save(); toast('불러왔어요'); go('#/list');
    } catch (err) { toast('올바른 백업 파일이 아니에요'); }
  };
  $('#rstats').onclick = () => { if (confirm('연습 기록을 모두 지울까요?')) { db.stats = {}; save(); toast('기록을 지웠어요'); } };
  $('#rall').onclick = () => { if (confirm('모든 스크립트와 기록을 삭제할까요? (백업이 없다면 되돌릴 수 없어요)')) { db = fresh(); save(); toast('초기화했어요'); go('#/list'); } };
}

/* ================= 시작 ================= */
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(() => { });
if (!location.hash) history.replaceState(null, '', '#/list');
route();
