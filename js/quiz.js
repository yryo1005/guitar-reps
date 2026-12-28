/**
 * 出題エンジン：1ラウンド（10〜50問）の進行，回答の記録，結果画面．
 * 各モード（modes/*.js）の gen / view / judge / miss を呼び出して動く．
 */
import { MODES, TIME_GOAL } from './modes/index.js';
import { S, state, recordAnswer, pushRound, setForceExplain } from './store.js';
import { fretboard } from './fretboard.js';
import { esc, pct, accColor } from './ui.js';
import { openPositionsOverlay } from './positions.js';

/** 正解・不正解のときに次の問題へ進むまでの待ち時間（ms）． */
const WAIT_OK = 750;
const WAIT_NG = 1900;
/** 不正解で解説があるときの待ち時間（ms）．「次へ」や解説のタッチで先に進める．正解のときは解説を出さない． */
const WAIT_NG_EXPLAIN = 4000;
/** 解説1文字あたりの待ち時間（ms）． */
const WAIT_PER_CHAR_NG = 80;
/** 解説を表示しているときの待ち時間の上限（ms）． */
const WAIT_EXPLAIN_MAX = 20000;

/** 目標時間が定められていないモードの目標時間（秒）． */
const DEFAULT_GOAL = 4;
/** 評価の境目（スコアの下限）． */
const RANKS = [['S', 90], ['A', 75], ['B', 60], ['C', 0]];

/**
 * 1問の得点を求める．不正解は 0 点．正解は目標時間以内なら 100 点，目標時間の3倍以上なら 50 点とし，その間は直線で減らす．
 * @param {boolean} ok 正解なら true
 * @param {number} ms 回答時間（ms）
 * @param {number} goal 目標時間（秒）
 * @returns {number} 得点（0〜100）
 */
export function questionPoints(ok, ms, goal) {
  if (!ok) return 0;
  const r = (ms / 1000 - goal) / (2 * goal);
  return Math.round(100 - 50 * Math.min(1, Math.max(0, r)));
}

/**
 * スコアの評価を返す．
 * @param {number} score スコア（0〜100）
 * @returns {string} 'S'，'A'，'B'，'C'
 */
export function rankOf(score) {
  return RANKS.find(([, lo]) => score >= lo)[0];
}

/**
 * モードの目標時間（秒）．
 * @param {string} id モード ID
 * @returns {number} 目標時間
 */
export function timeGoal(id) {
  return TIME_GOAL[id] || DEFAULT_GOAL;
}

/** 進行中のラウンド（無ければ null）． */
let quiz = null;
/** 予約した「次の問題へ」のタイマー． */
let timer = null;
/** 描画先の要素． */
let view = null;

/**
 * ラウンドが進行中かを返す．
 * @returns {boolean} 進行中なら true
 */
export function isActive() {
  return !!quiz;
}

/**
 * ラウンドを開始する．
 * @param {string} modeId モード ID
 * @param {HTMLElement} el 描画先の要素
 * @returns {void}
 */
export function startQuiz(modeId, el) {
  stopQuiz();
  view = el;
  const def = MODES[modeId];
  const assist = def.assist ? def.assist() : '';
  quiz = { mode: modeId, def, assist, n: 0, total: S().perRound, correct: 0, ms: 0, pts: 0, misses: [], lastKey: null };
  nextQ();
}

/**
 * ラウンドを中断する（ここまでの回答は記録済み）．
 * @returns {void}
 */
export function stopQuiz() {
  clearTimeout(timer);
  setForceExplain(false);
  quiz = null;
}

/**
 * 次の問題を出す．規定数に達したら結果画面へ進む．
 * @returns {void}
 */
function nextQ() {
  if (!quiz) return;
  setForceExplain(false);
  if (quiz.n >= quiz.total) { finish(); return; }
  quiz.q = quiz.def.gen(quiz.lastKey);
  quiz.lastKey = quiz.q.key;
  quiz.fb = null;
  quiz.sel = new Set();
  quiz.t0 = performance.now();
  render();
  if (quiz.def.onShow) quiz.def.onShow(quiz.q);
}

/**
 * 回答を判定・記録し，フィードバックを表示して次の問題を予約する．
 * @param {*} val モードごとの回答値（ボタンの値，タップ位置，選択した配列）
 * @returns {void}
 */
function answer(val, hint) {
  if (!quiz || quiz.fb) return;
  const q = quiz.q;
  const ms = performance.now() - quiz.t0;
  const fb = quiz.def.judge(q, val);
  const ok = fb.ok && !hint;
  if (ok) { fb.extra = ''; fb.fig = ''; }          // 正解したときは解説を省いてすぐ次へ進む
  recordAnswer(quiz.mode, q.key, ok, ms);
  quiz.n++;
  quiz.ms += ms;
  fb.ms = ms;
  fb.hint = !!hint;
  fb.pts = questionPoints(ok, ms, timeGoal(quiz.mode));
  quiz.pts += fb.pts;
  if (ok) quiz.correct++;
  else quiz.misses.push(quiz.def.miss(q));
  quiz.fb = fb;
  render();
  if (hint) return;                                // ヒントは「次へ」を押すまで表示したままにする
  const wait = fb.extra ? explainWait(fb) : (fb.ok ? WAIT_OK : WAIT_NG);
  timer = setTimeout(nextQ, wait);
}

/**
 * ヒントを表示する．正解と解説（解説の設定によらない）を示し，その問題は不正解として記録する．
 * 画面の正解の表示には，正解の回答値で判定した結果を使う．
 * @returns {void}
 */
function showHint() {
  if (!quiz || quiz.fb || !quiz.def.answerOf) return;
  setForceExplain(true);
  answer(quiz.def.answerOf(quiz.q), true);
}

/**
 * 1問以上答えたラウンドの途中で「やめる」や ⚙ を押したとき，中断の確認を出す（取り消したら移動しない）．
 * @param {MouseEvent} e クリックイベント
 * @returns {void}
 */
function confirmLeave(e) {
  if (quiz.n > 0 && !confirm('練習を中断しますか？（ここまでの回答は記録済みです）')) e.preventDefault();
}

/**
 * 解説を表示しているときの待ち時間を，解説の長さに応じて決める（「次へ」でいつでも進める）．
 * @param {{extra:string}} fb フィードバック
 * @returns {number} 待ち時間（ms）
 */
function explainWait(fb) {
  return Math.min(WAIT_EXPLAIN_MAX, Math.max(WAIT_NG_EXPLAIN, fb.extra.length * WAIT_PER_CHAR_NG));
}

/**
 * 1問の中で何度も入力するモード（スケール，度数分析など）の途中の入力を処理する．
 * モードの step() が true を返したら，その問題を判定する．
 * @param {{s:number, f:number}|string} pos タップした位置，または押したボタンの値
 * @returns {void}
 */
function stepAnswer(pos) {
  if (!quiz || quiz.fb) return;
  const done = quiz.def.step(quiz.q, pos);
  if (done) answer(pos);
  else render();
}

/**
 * 待ち時間を待たずに次の問題へ進む．
 * @returns {void}
 */
function skipWait() {
  if (!quiz || !quiz.fb) return;
  clearTimeout(timer);
  nextQ();
}

/**
 * ラウンドを終了し，履歴に追加して結果画面を表示する．
 * @returns {void}
 */
function finish() {
  const r = { mode: quiz.mode, n: quiz.n, c: quiz.correct, ms: Math.round(quiz.ms), sc: quiz.n ? Math.round(quiz.pts / quiz.n) : 0 };
  if (quiz.assist) r.assist = quiz.assist;
  pushRound(r);
  const done = quiz;
  quiz = null;
  renderResult(done);
}

/**
 * 出題画面のクリックを処理する．
 * @param {MouseEvent} e クリックイベント
 * @returns {boolean} 処理した場合 true
 */
export function handleClick(e) {
  if (!quiz) return false;
  if (e.target.closest('.quit')) { confirmLeave(e); return true; }
  const hit = e.target.closest('.hit');
  if (hit) {
    const pos = { s: +hit.dataset.s, f: +hit.dataset.f };
    if (quiz.def.step) stepAnswer(pos);
    else answer(pos);
    return true;
  }
  const btn = e.target.closest('.ans');
  if (btn && quiz.fb) return true;                 // 回答後の選択は無視する（SVG のボタンは disabled にできないため）
  if (btn && !btn.disabled && !btn.classList.contains('off')) {
    if (quiz.def.step) stepAnswer(btn.dataset.v);
    else if (quiz.def.multi) toggleSel(+btn.dataset.v);
    else answer(btn.dataset.v);
    return true;
  }
  const snd = e.target.closest('[data-snd]');
  if (snd && quiz.fb && quiz.def.sound) {          // 解説の聞き比べ：鳴らし，自動で次へ進むのを止める
    clearTimeout(timer);
    quiz.def.sound(quiz.q, snd.dataset.snd);
    return true;
  }
  if (quiz.fb && e.target.closest('.explain')) { skipWait(); return true; }   // 解説のどこを押しても次へ
  const act = e.target.closest('[data-act]');
  if (!act) return false;
  const a = act.dataset.act;
  if (a === 'submit' && quiz.sel.size) { answer([...quiz.sel]); return true; }
  if (a === 'replay' && quiz.def.play) { quiz.def.play(quiz.q); return true; }
  if (a === 'next') { skipWait(); return true; }
  if (a === 'column' && quiz.def.column) { openPositionsOverlay(quiz.def.column(quiz.q)); return true; }
  if (a === 'hint') { showHint(); return true; }
  return false;
}

/**
 * 複数選択モードで選択状態を切り替える．
 * @param {number} v ボタンの値
 * @returns {void}
 */
function toggleSel(v) {
  if (quiz.sel.has(v)) quiz.sel.delete(v);
  else quiz.sel.add(v);
  render();
}

/**
 * 出題画面を描画する．
 * @returns {void}
 */
function render() {
  const { q, fb } = quiz;
  const v = quiz.def.view(q, fb, quiz.sel);
  let msg = esc(v.hint || '');
  if (fb && fb.hint) msg = `💡 ヒント（不正解として記録）<br>${esc(quiz.def.miss(q))}`;
  else if (fb) msg = (fb.ok ? `正解！<span class="pts">${fb.pts}点・${(fb.ms / 1000).toFixed(1)}秒</span> ` : '× ') + esc(fb.msg);
  view.innerHTML = `
    <div class="qtop">
      <a class="quit" href="#/">✕ やめる</a>
      <div class="prog"><i style="width:${quiz.n / quiz.total * 100}%"></i></div>
      <span class="muted">${quiz.n}/${quiz.total}　✓${quiz.correct}</span>
      ${quiz.def.answerOf ? `<button class="hintbtn" data-act="hint" ${fb ? 'disabled' : ''} title="正解と解説を見る（不正解として記録）">💡ヒント</button>` : ''}
      <a class="quit gear" href="#/settings?m=${quiz.mode}" aria-label="このモードの設定">⚙</a>
    </div>
    <div class="prompt">${esc(v.prompt)}</div>
    ${v.board ? `<div class="fbwrap">${fretboard(v.board)}</div>` : ''}
    ${v.under || ''}
    <div class="fbmsg ${fb ? (fb.hint ? 'hintmsg' : fb.ok ? 'ok' : 'ng') : ''}" role="status">${msg}</div>
    ${fb && fb.extra ? `<div class="explain">${fb.pre || ''}${esc(fb.extra).replace(/\n/g, '<br>')}${fb.fig || ''}<button class="next" data-act="next">次へ ▶</button></div>` : ''}
    ${fb && fb.hint && !fb.extra ? '<button class="next" data-act="next">次へ ▶</button>' : ''}
    ${v.body || ''}
    ${quiz.def.column ? '<button class="colbtn" data-act="column">🗺 スケールのポジション表</button>' : ''}`;
}

/**
 * 前回との差の表示（▲▼）を作る．
 * @param {number} d 差
 * @param {string} unit 単位
 * @returns {string} HTML 文字列
 */
function diffTag(d, unit) {
  if (d > 0) return `<span class="up">▲${d}${unit}</span>`;
  if (d < 0) return `<span class="down">▼${-d}${unit}</span>`;
  return `±0${unit}`;
}

/**
 * 結果画面を描画する（正答率，平均回答時間，直近5回の平均との比較，間違えた問題）．
 * @param {object} r 終了したラウンド
 * @returns {void}
 */
function renderResult(r) {
  const a = r.n ? r.correct / r.n : 0;
  const avg = r.n ? (r.ms / r.n / 1000).toFixed(1) : '—';
  const sc = r.n ? Math.round(r.pts / r.n) : 0;
  const rank = rankOf(sc);
  const prev = state.rounds.filter(x => x.mode === r.mode).slice(-6, -1);
  const pn = prev.reduce((s, x) => s + x.n, 0);
  const prevAcc = pn ? prev.reduce((s, x) => s + x.c, 0) / pn : null;
  const prevSc = prev.filter(x => typeof x.sc === 'number');
  let cmp = '';
  if (prevAcc != null) {
    cmp = `<div class="muted" style="margin-top:6px">直近${prev.length}回の平均：正答率 ${pct(prevAcc)} ${diffTag(Math.round((a - prevAcc) * 100), 'pt')}`;
    if (prevSc.length) {
      const ps = prevSc.reduce((s, x) => s + x.sc, 0) / prevSc.length;
      cmp += `　スコア ${Math.round(ps)} ${diffTag(Math.round(sc - ps), '点')}`;
    }
    cmp += '</div>';
  }
  let h = `<div class="card" style="text-align:center">
    <div class="muted">${esc(r.def.name)} の結果</div>
    ${r.assist ? `<div class="assist-tag">🔰 サポートあり：${esc(r.assist)}</div>` : ''}
    <div class="scoreline"><span class="rank rank${rank}">${rank}</span><span class="big" style="color:${accColor(sc / 100)}">${sc}<small>点</small></span></div>
    <div class="res2"><div><b style="color:${accColor(a)}">${pct(a)}</b><small>正答率（${r.correct}/${r.n}）</small></div>
      <div><b>${avg}<small>秒</small></b><small>平均回答時間（目標 ${timeGoal(r.mode)}秒）</small></div></div>
    <div class="muted" style="font-size:12px">スコア：正解は目標時間以内で100点，目標の3倍で50点．不正解は0点．S 90・A 75・B 60 以上</div>${cmp}
  </div>`;
  if (r.misses.length) {
    h += `<h2>間違えた問題</h2><div class="card"><ul class="list">${r.misses.map(m => `<li>${esc(m)}</li>`).join('')}</ul></div>`;
  }
  h += `<div class="stack"><button class="btn" data-act="again" data-mode="${r.mode}">もう一回</button>
        <a class="btn sub" href="#/settings?m=${r.mode}">このモードの設定</a>
        <a class="btn sub" href="#/">ホームへ</a></div>`;
  view.innerHTML = h;
}
