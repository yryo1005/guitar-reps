/**
 * リズム練習：メトロノームに合わせたタップの判定と，端末遅延のキャリブレーション．
 * 時刻はすべて AudioContext の時刻（秒）で扱う．
 */
import { S, save, pushRhythm, pushRound, addDay } from './store.js';
import { getCtx, click, eventAudioTime } from './audio.js';
import { esc, seg } from './ui.js';

/** 課題パターン．offs は1拍の中でタップすべき位置（拍に対する割合）． */
export const PATTERNS = {
  q: { name: '4分（表拍）', short: '4分', offs: [0] },
  e8: { name: '8分すべて', short: '8分', offs: [0, 0.5] },
  off8: { name: '8分の裏拍だけ', short: '裏拍', offs: [0.5] },
  e16: { name: '16分の2つ目だけ', short: '16分e', offs: [0.25] },
  a16: { name: '16分の4つ目だけ', short: '16分a', offs: [0.75] },
  all16: { name: '16分すべて', short: '16分', offs: [0, 0.25, 0.5, 0.75] }
};

/** 判定のしきい値（ms）． */
export const PERFECT_MS = 30;
export const GOOD_MS = 70;
/** カウントインの拍数． */
const COUNT_IN = 4;
/** キャリブレーションで判定に使う拍数． */
const CALIB_BEATS = 16;

/** 進行中のセッション（無ければ null）． */
let sess = null;
let view = null;
let raf = 0;

/**
 * セッションが進行中かを返す．
 * @returns {boolean} 進行中なら true
 */
export function isRunning() {
  return !!sess;
}

/**
 * 進行中のセッションを返す（自動テストで目標時刻を参照するため）．
 * @returns {object|null} セッション
 */
export function currentSession() {
  return sess;
}

/**
 * セッションを止める（結果は保存しない）．
 * @returns {void}
 */
export function stopRhythm() {
  cancelAnimationFrame(raf);
  if (sess && sess.osc) sess.osc.forEach(stopSilently);
  sess = null;
}

/**
 * 予約済みの音を停止する（停止済みでも例外を出さない）．
 * @param {AudioScheduledSourceNode} o 音源ノード
 * @returns {void}
 */
function stopSilently(o) {
  try { o.stop(); } catch (e) { /* 既に停止済み */ }
}

/**
 * 平均と標準偏差を求める．
 * @param {number[]} xs 数値の配列
 * @returns {{mean:number, sd:number}} 平均と標準偏差（空配列なら 0）
 */
export function meanSd(xs) {
  if (!xs.length) return { mean: 0, sd: 0 };
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  const sd = Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / xs.length);
  return { mean, sd };
}

/**
 * 中央値を求める．
 * @param {number[]} xs 数値の配列（1件以上）
 * @returns {number} 中央値
 */
function median(xs) {
  const a = xs.slice().sort((x, y) => x - y);
  const m = a.length >> 1;
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}

/**
 * ズレ（ms）を判定する．
 * @param {number} d ズレ（ms．正＝遅い）
 * @returns {'perfect'|'good'|'miss'} 判定
 */
export function judgeDelta(d) {
  const a = Math.abs(d);
  if (a <= PERFECT_MS) return 'perfect';
  if (a <= GOOD_MS) return 'good';
  return 'miss';
}

/**
 * ズレを「走り／もたり」の文章にする．
 * @param {number} ms ズレ（ms）
 * @returns {string} '12ms もたり' など
 */
export function lagText(ms) {
  const r = Math.round(ms);
  if (Math.abs(r) < 5) return `${r >= 0 ? '+' : ''}${r}ms ジャスト`;
  return r > 0 ? `+${r}ms もたり` : `${r}ms 走り`;
}

/* ================= 画面：設定 ================= */

/**
 * リズム練習の準備画面を描画する．
 * @param {HTMLElement} el 描画先の要素
 * @returns {void}
 */
export function renderRhythmSetup(el) {
  view = el;
  const s = S();
  el.innerHTML = `
  <div class="prompt">リズム練習</div>
  <div class="card">
    <div class="set col"><label>課題</label>${seg('rset', 'pattern', Object.entries(PATTERNS).map(([k, p]) => [k, p.name]), s.pattern)}</div>
    <div class="set"><label>テンポ</label>
      <div class="row bpm">
        <button class="mini" data-act="bpm" data-v="-5">−</button>
        <b id="bpmVal">${s.bpm}</b><span class="muted">BPM</span>
        <button class="mini" data-act="bpm" data-v="5">＋</button>
      </div></div>
    <input type="range" id="bpmRange" min="40" max="200" step="1" value="${s.bpm}" aria-label="テンポ">
    <div class="set"><label>長さ</label>${seg('rset', 'bars', [[4, '4小節'], [8, '8小節'], [16, '16小節']], s.bars)}</div>
  </div>
  <button class="btn" data-act="rstart">スタート</button>
  <p class="muted">4拍のカウントインの後，課題の位置で画面のパッドをタップ（PC はスペースキーも可）．クリックは毎拍鳴ります．<br>
  遅延補正：${s.latency}ms　<a href="#/calibrate">キャリブレーション</a></p>`;
  el.querySelector('#bpmRange').oninput = e => setBpm(+e.target.value);
}

/**
 * テンポを変更して保存する．
 * @param {number} bpm 新しいテンポ
 * @returns {void}
 */
function setBpm(bpm) {
  S().bpm = Math.max(40, Math.min(200, Math.round(bpm)));
  save();
  const v = view.querySelector('#bpmVal');
  const r = view.querySelector('#bpmRange');
  if (v) v.textContent = S().bpm;
  if (r) r.value = S().bpm;
}

/**
 * リズム画面のクリックを処理する．
 * @param {MouseEvent} e クリックイベント
 * @returns {boolean} 処理した場合 true
 */
export function handleRhythmClick(e) {
  const el = e.target.closest('[data-act]');
  if (!el) return false;
  const a = el.dataset.act;
  if (a === 'rset') {
    const k = el.dataset.k;
    S()[k] = k === 'bars' ? +el.dataset.v : el.dataset.v;
    save();
    renderRhythmSetup(view);
  } else if (a === 'bpm') setBpm(S().bpm + +el.dataset.v);
  else if (a === 'rstart') startSession(view, false);
  else if (a === 'calstart') startSession(view, true);
  else if (a === 'rsetup') renderRhythmSetup(view);
  else if (a === 'calsave') saveCalibration(+el.dataset.v);
  else if (a === 'rstop') {
    e.preventDefault();
    const calib = sess && sess.calib;
    stopRhythm();
    if (calib) renderCalibrate(view);
    else renderRhythmSetup(view);
  } else return false;
  return true;
}

/* ================= セッションの進行 ================= */

/**
 * タップ練習またはキャリブレーションを開始する．
 * @param {HTMLElement} el 描画先の要素
 * @param {boolean} calib キャリブレーションなら true（100BPM の4分，遅延補正なし）
 * @returns {void}
 */
export function startSession(el, calib) {
  stopRhythm();
  view = el;
  const ac = getCtx();
  if (!ac) { el.innerHTML = '<p>この端末では音を再生できないため，リズム練習を利用できません．</p>'; return; }
  const bpm = calib ? 100 : S().bpm;
  const pat = calib ? 'q' : S().pattern;
  const beats = calib ? CALIB_BEATS : S().bars * 4;
  const spb = 60 / bpm;
  const t0 = ac.currentTime + 0.4;
  const offs = PATTERNS[pat].offs;
  const targets = [];
  for (let b = COUNT_IN; b < COUNT_IN + beats; b++) {
    for (const o of offs) targets.push({ t: t0 + (b + o) * spb, d: null });
  }
  const gap = spb * (offs.length > 1 ? offs[1] - offs[0] : 1);
  sess = {
    calib, bpm, pat, beats, spb, t0, targets, extra: 0, last: null,
    win: Math.min(0.18, gap * 0.5),
    end: t0 + (COUNT_IN + beats) * spb + 0.25,
    latency: calib ? 0 : S().latency / 1000
  };
  for (let b = 0; b < COUNT_IN + beats; b++) click(t0 + b * spb, b % 4 === 0, b < COUNT_IN ? 0.8 : 1);
  renderPlay();
  tick();
}

/**
 * パッドのタップ（またはキー入力）を処理する．最も近い未判定の目標に対応付ける．
 * @param {Event} e pointerdown / keydown イベント
 * @returns {void}
 */
export function onTap(e) {
  if (!sess) return;
  const t = eventAudioTime(e) - sess.latency;
  if (t < sess.targets[0].t - sess.win) return;     // カウントイン中は無視
  let best = null;
  for (const tg of sess.targets) {
    if (tg.d !== null) continue;
    if (!best || Math.abs(tg.t - t) < Math.abs(best.t - t)) best = tg;
  }
  const pad = view.querySelector('.pad');
  if (best && Math.abs(best.t - t) <= sess.win) {
    best.d = (t - best.t) * 1000;
    sess.last = best.d;
    flash(pad, judgeDelta(best.d));
  } else {
    sess.extra++;
    sess.last = null;
    flash(pad, 'extra');
  }
}

/**
 * パッドを判定の色で一瞬光らせる．
 * @param {HTMLElement|null} pad パッド要素
 * @param {string} cls 判定のクラス名
 * @returns {void}
 */
function flash(pad, cls) {
  if (!pad) return;
  pad.className = 'pad ' + cls;
  void pad.offsetWidth;
  pad.classList.add('flash');
}

/**
 * 毎フレーム呼ばれ，拍の表示と最後のズレを更新し，終了時刻で結果へ進む．
 * @returns {void}
 */
function tick() {
  if (!sess) return;
  const ac = getCtx();
  const now = ac.currentTime;
  if (now >= sess.end) { finishSession(); return; }
  const b = Math.floor((now - sess.t0) / sess.spb);
  const dots = view.querySelectorAll('.beats i');
  dots.forEach((d, i) => d.classList.toggle('on', b >= 0 && b % 4 === i));
  const lab = view.querySelector('.phase');
  if (lab) {
    if (b < COUNT_IN) lab.textContent = b < 0 ? '準備…' : `カウント ${COUNT_IN - b}`;
    else lab.textContent = `${Math.floor((b - COUNT_IN) / 4) + 1} / ${sess.beats / 4} 小節`;
  }
  const last = view.querySelector('.last');
  if (last) last.textContent = sess.last == null ? '' : lagText(sess.last);
  raf = requestAnimationFrame(tick);
}

/**
 * 演奏中の画面を描画する．
 * @returns {void}
 */
function renderPlay() {
  const title = sess.calib ? 'キャリブレーション（クリックに合わせて4分でタップ）' : `${PATTERNS[sess.pat].name}　${sess.bpm} BPM`;
  view.innerHTML = `
    <div class="qtop"><a class="quit" href="#/${sess.calib ? 'settings' : 'rhythm'}" data-act="rstop">✕ やめる</a>
      <span class="muted">${esc(title)}</span></div>
    <div class="beats"><i></i><i></i><i></i><i></i></div>
    <div class="phase">準備…</div>
    <button class="pad" aria-label="タップ">TAP<span class="last"></span></button>
    <p class="muted" style="text-align:center">${esc(patternGuide(sess.pat))}</p>`;
}

/**
 * パターンごとのタップの目安を返す．
 * @param {string} pat パターンのキー
 * @returns {string} 案内文
 */
function patternGuide(pat) {
  return {
    q: 'クリックと同時にタップ',
    e8: '「1 と 2 と」の全部でタップ',
    off8: '「と」だけ（クリックとクリックの真ん中）でタップ',
    e16: '「1 e と a」の e だけでタップ',
    a16: '「1 e と a」の a だけでタップ',
    all16: '1拍に4回，均等にタップ'
  }[pat];
}

/* ================= 結果 ================= */

/**
 * セッションを集計する．
 * @param {object} s セッション
 * @returns {{n:number, perfect:number, good:number, miss:number, extra:number, mean:number, sd:number, deltas:(number|null)[]}} 集計結果
 */
export function summarize(s) {
  const deltas = s.targets.map(t => t.d);
  const hit = deltas.filter(d => d !== null);
  const cnt = { perfect: 0, good: 0, miss: 0 };
  for (const d of deltas) cnt[d === null ? 'miss' : judgeDelta(d)]++;
  const { mean, sd } = meanSd(hit);
  return { n: deltas.length, ...cnt, extra: s.extra, mean, sd, deltas };
}

/**
 * セッションを終了し，結果を保存・表示する．
 * @returns {void}
 */
function finishSession() {
  const s = sess;
  stopRhythm();
  const r = summarize(s);
  if (s.calib) { renderCalibResult(r); return; }
  const rec = {
    bpm: s.bpm, pattern: s.pat, n: r.n, perfect: r.perfect, good: r.good, miss: r.miss,
    extra: r.extra, mean: Math.round(r.mean * 10) / 10, sd: Math.round(r.sd * 10) / 10
  };
  pushRhythm(rec);
  addDay(r.n, r.perfect + r.good);
  pushRound({ mode: 'rhythm', n: r.n, c: r.perfect + r.good, ms: 0 });
  renderRhythmResult(r, s);
}

/**
 * タップ練習の結果画面を描画する．
 * @param {object} r summarize() の結果
 * @param {object} s セッション
 * @returns {void}
 */
function renderRhythmResult(r, s) {
  const hitN = r.n - r.deltas.filter(d => d === null).length;
  const tendency = hitN < 2 ? '判定できるタップが少なすぎます'
    : Math.abs(r.mean) < 8 ? 'ほぼジャスト' : r.mean > 0 ? '全体にもたり気味（遅い）' : '全体に走り気味（早い）';
  view.innerHTML = `
  <div class="card" style="text-align:center">
    <div class="muted">${esc(PATTERNS[s.pat].name)}　${s.bpm} BPM の結果</div>
    <div class="big">${hitN ? lagText(r.mean) : '—'}</div>
    <div class="muted">平均ズレ（${esc(tendency)}）</div>
  </div>
  <div class="stats3">
    <div class="stat"><b>${hitN ? Math.round(r.sd) + 'ms' : '—'}</b><small>ばらつき（標準偏差）</small></div>
    <div class="stat"><b>${Math.round((r.perfect + r.good) / r.n * 100)}%</b><small>Perfect + Good</small></div>
    <div class="stat"><b>${r.extra}</b><small>余分なタップ</small></div>
  </div>
  <div class="card judge3">
    <div><b class="pf">${r.perfect}</b><small>Perfect<br>±${PERFECT_MS}ms</small></div>
    <div><b class="gd">${r.good}</b><small>Good<br>±${GOOD_MS}ms</small></div>
    <div><b class="ms">${r.miss}</b><small>Miss<br>それ以外・未入力</small></div>
  </div>
  <h2>1打ごとのズレ</h2>
  <div class="card">${deltaChart(r.deltas)}
    <div class="legend">中央線＝ジャスト，上＝もたり（遅い），下＝走り（早い）．× は未入力</div></div>
  <div class="stack"><button class="btn" data-act="rstart">もう一回</button>
    <button class="btn sub" data-act="rsetup">設定を変える</button></div>`;
}

/**
 * 1打ごとのズレを棒で表す SVG を作る（ホバーで値を表示）．
 * @param {(number|null)[]} deltas 目標ごとのズレ（ms，未入力は null）
 * @returns {string} SVG の文字列
 */
function deltaChart(deltas) {
  const W = 340, H = 140, mid = H / 2, lim = 120;
  const n = deltas.length;
  const bw = W / n;
  const y = d => mid - Math.max(-lim, Math.min(lim, d)) / lim * (mid - 8);   // 正（もたり）を上に描く
  let g = `<svg class="dchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="1打ごとのズレ">`;
  for (const v of [-GOOD_MS, -PERFECT_MS, PERFECT_MS, GOOD_MS]) {
    g += `<line class="gl" x1="0" x2="${W}" y1="${y(v)}" y2="${y(v)}"/>`;
  }
  g += `<line class="zero" x1="0" x2="${W}" y1="${mid}" y2="${mid}"/>`;
  g += `<text class="ax" x="2" y="11">もたり</text><text class="ax" x="2" y="${H - 3}">走り</text>`;
  deltas.forEach((d, i) => {
    const x = i * bw;
    const cx = x + bw / 2;
    if (d === null) {
      g += `<text class="nx" x="${cx}" y="${mid}">×</text><rect class="hov" x="${x}" y="0" width="${bw}" height="${H}"><title>${i + 1}打目：未入力</title></rect>`;
      return;
    }
    const top = Math.min(mid, y(d));
    const h = Math.max(2, Math.abs(y(d) - mid));
    g += `<rect class="b ${judgeDelta(d)}" x="${x + bw * 0.18}" y="${top}" width="${Math.max(1.5, bw * 0.64)}" height="${h}" rx="1.5"/>`;
    g += `<rect class="hov" x="${x}" y="0" width="${bw}" height="${H}"><title>${i + 1}打目：${lagText(d)}</title></rect>`;
  });
  return g + '</svg>';
}

/* ================= キャリブレーション ================= */

/**
 * キャリブレーションの説明画面を描画する．
 * @param {HTMLElement} el 描画先の要素
 * @returns {void}
 */
export function renderCalibrate(el) {
  view = el;
  el.innerHTML = `
  <div class="prompt">遅延キャリブレーション</div>
  <div class="card">
    <p style="margin-top:0">端末によって，音が出るまでの遅れやタップが届くまでの遅れが異なる．
    100 BPM のクリックに合わせて ${CALIB_BEATS} 回タップすると，その平均的な遅れ（中央値）を補正値として保存する．</p>
    <p class="muted">イヤホン（特に Bluetooth）を使う場合は，使う状態のまま測定する．</p>
    <p>現在の補正値：<b>${S().latency}ms</b></p>
  </div>
  <button class="btn" data-act="calstart">測定スタート</button>`;
}

/**
 * キャリブレーションの結果を表示する．
 * @param {object} r summarize() の結果
 * @returns {void}
 */
function renderCalibResult(r) {
  const hit = r.deltas.filter(d => d !== null);
  if (hit.length < CALIB_BEATS / 2) {
    view.innerHTML = `<div class="card"><p>判定できたタップが ${hit.length} 回しかありませんでした．もう一度測定する．</p></div>
      <button class="btn" data-act="calstart">再測定</button>`;
    return;
  }
  const med = Math.round(median(hit));
  const sd = Math.round(meanSd(hit).sd);
  const warn = sd > 35 ? '<p class="warn">ばらつきが大きいため，もう一度測ると精度が上がる．</p>' : '';
  view.innerHTML = `
  <div class="card" style="text-align:center">
    <div class="muted">測定結果（${hit.length}/${CALIB_BEATS} 打）</div>
    <div class="big">${med}ms</div>
    <div class="muted">ばらつき ${sd}ms</div>${warn}
  </div>
  <div class="stack"><button class="btn" data-act="calsave" data-v="${med}">この値を補正値にする</button>
    <button class="btn sub" data-act="calstart">再測定</button>
    <a class="btn sub" href="#/settings">保存せずに戻る</a></div>`;
}

/**
 * 補正値を保存して設定画面へ戻る．
 * @param {number} ms 補正値（ms）
 * @returns {void}
 */
function saveCalibration(ms) {
  S().latency = ms;
  save();
  location.hash = '#/settings';
}
