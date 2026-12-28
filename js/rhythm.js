/**
 * リズム練習：メトロノームに合わせたタップの判定と，端末遅延のキャリブレーション．
 * 片手と両手（左手4分＋右手の課題），固定テンポと問題ごとにテンポが変わるドリルに対応する．
 * 時刻はすべて AudioContext の時刻（秒）で扱う．進行表の計算は rhythm_plan.js にある．
 */
import { S, save, pushRhythm, pushRound, addDay } from './store.js';
import { getCtx, unlockAudio, whenRunning, click, endChime, eventAudioTime } from './audio.js';
import { esc, seg } from './ui.js';
import { PATTERNS, COUNT_IN, DRILL_BARS, BPM_LIMIT, REL_WIN, buildPlan, segmentAt } from './rhythm_plan.js';
import { LEVELS, scoreSvg, cursorAt, SCORE_W, ROW_H } from './notation.js';

export { PATTERNS };

/** 判定のしきい値（ms）． */
export const PERFECT_MS = 30;
export const GOOD_MS = 70;
/** キャリブレーションで判定に使う拍数． */
const CALIB_BEATS = 16;
/** 手の表示名． */
const HAND_NAME = { L: '左手', R: '右手' };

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
  startToken++;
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

/**
 * 保存済みの記録やセッションの内容を短い文にする（ホーム・進捗に表示）．
 * @param {object} r リズムの記録（pattern, bpm, hands?, drill?, bpmMin?, bpmMax?）
 * @returns {string} '両手・裏拍・60〜120 BPM' など
 */
export function sessionLabel(r) {
  let pat = r.pattern === 'mix' ? 'ランダム' : (PATTERNS[r.pattern] ? PATTERNS[r.pattern].short : r.pattern);
  if (r.pattern === 'score') pat = `リズム譜（${LEVELS[r.level] || LEVELS[1]}）`;
  const bpm = r.drill ? `${r.bpmMin}〜${r.bpmMax}` : r.bpm;
  return `${r.hands ? '両手・' : ''}${pat}・${bpm} BPM`;
}

/* ================= 画面：設定 ================= */

/**
 * リズム練習を開くときに課題を切り替える．ホームの「リズム譜」から開いたら課題をリズム譜にし，
 * 「リズム」から開いたら直前に使っていた拍の課題に戻す．
 * @param {boolean} score リズム譜として開くなら true
 * @returns {void}
 */
export function openRhythm(score) {
  const s = S();
  if (score && s.pattern !== 'score') { s.beatPattern = s.pattern; s.pattern = 'score'; save(); }
  if (!score && s.pattern === 'score') { s.pattern = s.beatPattern || 'q'; save(); }
}

/**
 * BPM を増減するボタン付きの表示を作る．
 * @param {string} key 設定のキー（bpm, bpmMin, bpmMax）
 * @param {string} label 見出し
 * @returns {string} HTML 文字列
 */
function bpmControl(key, label) {
  return `<div class="set"><label>${label}</label>
      <div class="row bpm">
        <button class="mini" data-act="bpm" data-k="${key}" data-v="-5">−</button>
        <b data-bpm="${key}">${S()[key]}</b><span class="muted">BPM</span>
        <button class="mini" data-act="bpm" data-k="${key}" data-v="5">＋</button>
      </div></div>`;
}

/**
 * テンポの設定欄（固定なら BPM と長さ，ドリルなら BPM の範囲と問題数）を作る．
 * @returns {string} HTML 文字列
 */
function tempoFields() {
  const s = S();
  if (s.rTempo !== 'drill') {
    return bpmControl('bpm', 'テンポ') +
      `<input type="range" id="bpmRange" min="${BPM_LIMIT[0]}" max="${BPM_LIMIT[1]}" step="1" value="${s.bpm}" aria-label="テンポ">
      <div class="set"><label>長さ</label>${seg('rset', 'bars', [[4, '4小節'], [8, '8小節'], [16, '16小節']], s.bars)}</div>`;
  }
  return bpmControl('bpmMin', 'BPM 最低') + bpmControl('bpmMax', 'BPM 最高') +
    `<div class="set"><label>問題数</label>${seg('rset', 'drillN', [[4, '4問'], [8, '8問'], [12, '12問']], s.drillN)}</div>
    ${s.pattern === 'score' ? '' : `<div class="set"><label>${s.rHands ? '右手の' : ''}課題</label>${seg('rset', 'rRandom', [[false, '固定'], [true, '問題ごとにランダム']], s.rRandom)}</div>`}`;
}

/**
 * 準備画面の下に出す説明文を作る．
 * @returns {string} HTML 文字列
 */
function setupNote() {
  const s = S();
  const how = s.rHands
    ? '左のパッドを左手で4分音符，右のパッドを右手で課題のリズムでタップ（PC は F キーが左手，J キーが右手）．'
    : '課題の位置で画面のパッドをタップ（PC はスペースキーも可）．';
  const drill = s.rTempo === 'drill' ? `1問は${DRILL_BARS}小節．問題ごとに BPM が変わり，毎回4拍のカウントインが入る．` : '4拍のカウントインの後に始まる．';
  const clickNote = s.rClick === 'countin' ? 'クリックはカウントインだけ鳴り，その後は自分で拍を保つ．' : 'クリックは毎拍鳴る．';
  return `<p class="muted">${drill}${how}${clickNote}<br>
  遅延補正：${s.latency}ms　<a href="#/calibrate">キャリブレーション</a></p>`;
}

/**
 * リズム練習の準備画面を描画する．
 * @param {HTMLElement} el 描画先の要素
 * @returns {void}
 */
export function renderRhythmSetup(el) {
  view = el;
  const s = S();
  el.innerHTML = `
  <div class="prompt">${s.pattern === 'score' ? 'リズム譜' : 'リズム練習'}</div>
  <div class="card">
    <div class="set"><label>叩く手</label>${seg('rset', 'rHands', [[false, '片手'], [true, '両手']], s.rHands)}</div>
    <div class="set col"><label>${s.rHands ? '右手の課題（左手は4分）' : '課題'}</label>${seg('rset', 'pattern', Object.entries(PATTERNS).map(([k, p]) => [k, p.name]), s.pattern)}</div>
    ${s.pattern === 'score' ? `<div class="set"><label>譜面の難しさ</label>${seg('rset', 'rLevel', Object.entries(LEVELS), s.rLevel)}</div>
    <p class="muted" style="margin:0 0 6px">中級からタイ（弧でつながった音符）が出る（上級は小節線をまたぐタイも）．タイは最初の音符で押し，つながった最後の音符の終わりまで押し続けて離す．</p>` : ''}
    <div class="set"><label>テンポ</label>${seg('rset', 'rTempo', [['fixed', '固定'], ['drill', '問題ごとに変える']], s.rTempo)}</div>
    ${tempoFields()}
    <div class="set"><label>クリック</label>${seg('rset', 'rClick', [['always', 'ずっと鳴らす'], ['countin', 'カウントインだけ']], s.rClick)}</div>
  </div>
  <button class="btn" data-act="rstart">スタート</button>
  ${setupNote()}`;
  const range = el.querySelector('#bpmRange');
  if (range) range.oninput = e => setBpm('bpm', +e.target.value);
}

/**
 * テンポ（固定の BPM，またはドリルの最低・最高）を変更して保存する．
 * 最低が最高を超えないように，もう一方も合わせて動かす．
 * @param {string} key 'bpm' | 'bpmMin' | 'bpmMax'
 * @param {number} bpm 新しい値
 * @returns {void}
 */
function setBpm(key, bpm) {
  const s = S();
  s[key] = Math.max(BPM_LIMIT[0], Math.min(BPM_LIMIT[1], Math.round(bpm)));
  if (key === 'bpmMin' && s.bpmMax < s.bpmMin) s.bpmMax = s.bpmMin;
  if (key === 'bpmMax' && s.bpmMin > s.bpmMax) s.bpmMin = s.bpmMax;
  save();
  for (const k of ['bpm', 'bpmMin', 'bpmMax']) {
    const b = view.querySelector(`[data-bpm="${k}"]`);
    if (b) b.textContent = s[k];
  }
  const r = view.querySelector('#bpmRange');
  if (r) r.value = s.bpm;
}

/** 音の時計が動き出すのを待つ時間の上限（ms）． */
const AUDIO_WAIT_MS = 1500;
/** 練習中に音の時計がこの時間（ms）進まなければ，止まったとみなす． */
const STALL_MS = 1500;
/** 開始を待っている間に画面を移ったかを見分ける番号（stopRhythm() で進める）． */
let startToken = 0;

/** 準備画面の設定のうち，数値・真偽値として保存するキー． */
const NUM_KEYS = ['bars', 'drillN', 'rLevel'];
const BOOL_KEYS = ['rHands', 'rRandom'];

/**
 * 準備画面のボタンの値を設定の型に変換する．
 * @param {string} k 設定のキー
 * @param {string} v ボタンの data-v
 * @returns {number|boolean|string} 変換した値
 */
function parseSetting(k, v) {
  if (NUM_KEYS.includes(k)) return +v;
  if (BOOL_KEYS.includes(k)) return v === 'true';
  return v;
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
    S()[el.dataset.k] = parseSetting(el.dataset.k, el.dataset.v);
    save();
    renderRhythmSetup(view);
  } else if (a === 'bpm') setBpm(el.dataset.k || 'bpm', S()[el.dataset.k || 'bpm'] + +el.dataset.v);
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
 * 進行表の作成に使う設定を返す（キャリブレーションは 100BPM の4分，片手，クリックあり）．
 * @param {boolean} calib キャリブレーションなら true
 * @param {number} t0 開始時刻（秒）
 * @returns {object} buildPlan() に渡す設定
 */
function planOptions(calib, t0) {
  const s = S();
  if (calib) {
    return { t0, hands: false, tempo: 'fixed', bpm: 100, bars: CALIB_BEATS / 4, pattern: 'q', rClick: 'always' };
  }
  return {
    t0, hands: !!s.rHands, tempo: s.rTempo, bpm: s.bpm, bars: s.bars,
    bpmMin: s.bpmMin, bpmMax: s.bpmMax, drillN: s.drillN, pattern: s.pattern, rRandom: !!s.rRandom, rClick: s.rClick,
    rLevel: s.rLevel
  };
}

/**
 * タップ練習またはキャリブレーションを開始する．
 * @param {HTMLElement} el 描画先の要素
 * @param {boolean} calib キャリブレーションなら true（遅延補正なし）
 * @returns {void}
 */
export function startSession(el, calib) {
  stopRhythm();
  view = el;
  const ac = unlockAudio();
  if (!ac) { el.innerHTML = '<p>この端末では音を再生できないため，リズム練習を利用できません．</p>'; return; }
  if (ac.state === 'running') { beginSession(ac, calib); return; }
  // 音の時計が止まったまま始めると「準備…」から進まないため，動き出すのを待ってから始める
  const token = startToken;
  el.innerHTML = '<p class="muted rwait">音を準備しています…</p>';
  whenRunning(ac, AUDIO_WAIT_MS).then(ok => {
    if (token !== startToken) return;                 // 待っている間に画面を移った
    if (ok) beginSession(ac, calib);
    else showAudioBlocked(calib);
  });
}

/**
 * 音を再生できなかったときの案内を出す．
 * @param {boolean} calib キャリブレーションなら true
 * @returns {void}
 */
function showAudioBlocked(calib) {
  view.innerHTML = `
    <div class="card rblocked">
      <b>音を再生できませんでした</b>
      <p>もう一度「スタート」を押してください．iPhone では，他のアプリで音を再生した後や，着信・画面ロックの直後に音が止まることがあります．</p>
      <button class="btn" data-act="${calib ? 'calstart' : 'rstart'}">スタート</button>
    </div>`;
}

/**
 * 音の時計が動いている状態で，予定を作って練習を始める．
 * @param {AudioContext} ac AudioContext
 * @param {boolean} calib キャリブレーションなら true（遅延補正なし）
 * @returns {void}
 */
function beginSession(ac, calib) {
  const o = planOptions(calib, ac.currentTime + 0.4);
  const plan = buildPlan(o);
  sess = {
    calib, opts: o, hands: o.hands, drill: o.tempo === 'drill', clickAll: o.rClick !== 'countin',
    segs: plan.segs, targets: plan.targets, end: plan.end,
    bpm: plan.segs[0].bpm, pat: o.rRandom && o.pattern !== 'score' ? 'mix' : o.pattern,
    extra: { L: 0, R: 0 }, last: { L: null, R: null }, shownSeg: -1,
    hasScore: plan.segs.some(sg => sg.score), tmap: new Map(plan.targets.filter(t => t.key).map(t => [t.key, t])),
    page: null, missPtr: 0,
    releases: plan.releases, relmap: relMap(plan.releases), hold: { L: null, R: null }, relPtr: 0,
    latency: calib ? 0 : S().latency / 1000
  };
  for (const c of plan.clicks) { if (c.fin) endChime(c.t); else click(c.t, c.accent, c.vol); }
  renderPlay();
  tick();
}

/**
 * パッドのタップ（またはキー入力）を処理する．同じ手の最も近い未判定の目標に対応付ける．
 * @param {Event} e pointerdown / keydown イベント
 * @param {string} [hand] 'L' か 'R'（片手の練習では常に 'R' として扱う）
 * @returns {void}
 */
export function onTap(e, hand = 'R') {
  if (!sess) return;
  const h = sess.hands ? hand : 'R';
  const t = eventAudioTime(e) - sess.latency;
  let best = null;
  for (const tg of sess.targets) {
    if (tg.d !== null || tg.hand !== h) continue;
    if (!best || Math.abs(tg.t - t) < Math.abs(best.t - t)) best = tg;
  }
  const pad = view.querySelector(sess.hands ? `.pad[data-hand="${h}"]` : '.pad');
  if (best && Math.abs(best.t - t) <= best.win) {
    best.d = (t - best.t) * 1000;
    sess.last[h] = best.d;
    flash(pad, judgeDelta(best.d));
    if (best.key) markNote(best.key, judgeDelta(best.d));
    if (best.rel) startHold(h, best.rel, pad);
    return;
  }
  if (!inPlay(t)) return;                         // カウントインや問題の間のタップは無視
  sess.extra[h]++;
  sess.last[h] = null;
  flash(pad, 'extra');
}

/** タイの離すタイミングを「OK」とするズレの上限（ms）． */
export const REL_OK_MS = 120;

/**
 * 譜面の音符の識別子から，その音符を含むタイの離す目標を引く表を作る．
 * @param {object[]} releases 離す目標の配列
 * @returns {Map<string, object>} 音符の識別子 → 離す目標
 */
function relMap(releases) {
  const m = new Map();
  for (const r of releases) for (const k of r.keys) m.set(k, r);
  return m;
}

/**
 * 離すタイミングのズレの判定．
 * @param {number|null} d ズレ（ms）．null は離さなかった（離し遅れ）
 * @returns {'perfect'|'miss'} 判定
 */
export function judgeRelease(d) {
  return d !== null && Math.abs(d) <= REL_OK_MS ? 'perfect' : 'miss';
}

/**
 * タイの最初の音符を叩いたとき，長押しの状態にする．
 * @param {string} h 手
 * @param {object} rel 離す目標
 * @param {HTMLElement|null} pad パッド要素
 * @returns {void}
 */
function startHold(h, rel, pad) {
  sess.hold[h] = rel;
  if (pad) pad.classList.add('hold');
}

/**
 * パッドを離した（またはキーを離した）ときの処理．長押し中のタイがあれば，離すタイミングを判定する．
 * @param {Event} e pointerup / keyup イベント
 * @param {string} [hand] 'L' か 'R'
 * @returns {void}
 */
export function onRelease(e, hand = 'R') {
  if (!sess) return;
  const h = sess.hands ? hand : 'R';
  const rel = sess.hold[h];
  if (!rel) return;
  sess.hold[h] = null;
  const pad = view.querySelector(sess.hands ? `.pad[data-hand="${h}"]` : '.pad');
  if (pad) pad.classList.remove('hold');
  if (rel.done) return;
  const t = eventAudioTime(e) - sess.latency;
  rel.d = (t - rel.t) * 1000;
  rel.done = true;
  const cls = judgeRelease(rel.d);
  for (const k of rel.keys) markNote(k, cls);
  flash(pad, cls === 'perfect' ? 'perfect' : 'miss');
}

/**
 * 離す時刻を REL_WIN 秒過ぎた離す目標を確定する（押し続けていれば離し遅れ，最初の音符を叩いていなければ未入力）．
 * @param {number} now 現在時刻（秒）
 * @returns {void}
 */
function expireReleases(now) {
  const rs = sess.releases;
  while (sess.relPtr < rs.length && now > rs[sess.relPtr].t + REL_WIN) {
    const rel = rs[sess.relPtr++];
    if (rel.done) continue;
    rel.done = true;
    for (const k of rel.keys) markNote(k, 'miss');
    for (const h of ['L', 'R']) {
      if (sess.hold[h] !== rel) continue;
      sess.hold[h] = null;
      const pad = view.querySelector(sess.hands ? `.pad[data-hand="${h}"]` : '.pad');
      if (pad) pad.classList.remove('hold');
    }
  }
}

/**
 * 時刻が，いずれかの問題の演奏区間（カウントインの後）に入っているか．
 * @param {number} t 時刻（秒）
 * @returns {boolean} 演奏区間なら true
 */
function inPlay(t) {
  return sess.segs.some(sg => t >= sg.playStart - 0.18 && t <= sg.end);
}

/**
 * パッドを判定の色で一瞬光らせる．
 * @param {HTMLElement|null} pad パッド要素
 * @param {string} cls 判定のクラス名
 * @returns {void}
 */
function flash(pad, cls) {
  if (!pad) return;
  pad.classList.remove('perfect', 'good', 'miss', 'extra', 'flash');
  pad.classList.add(cls);
  void pad.offsetWidth;
  pad.classList.add('flash');
}

/**
 * 現在の問題の状態を表す文を作る．
 * @param {object} sg 問題
 * @param {number} b 問題の開始からの拍（負なら開始前）
 * @returns {string} 'カウント 3' や '2 / 8 小節' など
 */
function phaseText(sg, b) {
  if (b < 0) return sess.drill ? `次は ${sg.bpm} BPM` : '準備…';
  if (b < COUNT_IN) return `カウント ${COUNT_IN - b}`;
  if (b >= COUNT_IN + sg.beats) return '終了';
  return `${Math.floor((b - COUNT_IN) / 4) + 1} / ${sg.beats / 4} 小節`;
}

/**
 * 問題が切り替わったときに，見出しと課題の案内を書き換える．
 * @param {number} si 問題の番号
 * @returns {void}
 */
function showSegment(si) {
  sess.shownSeg = si;
  const sg = sess.segs[si];
  const title = view.querySelector('.rtitle');
  if (title) title.textContent = playTitle(si);
  const guide = view.querySelector('.rguide');
  if (guide) guide.textContent = patternGuide(sg.pat);
  const r = view.querySelector('.pad[data-hand="R"] small');
  if (r) r.textContent = PATTERNS[sg.pat].short;
}

/**
 * 毎フレーム呼ばれ，拍の表示と最後のズレを更新し，終了時刻で結果へ進む．
 * @returns {void}
 */
function tick() {
  if (!sess) return;
  const now = getCtx().currentTime;
  if (stalled(now)) return;
  if (now >= sess.end) { finishSession(); return; }
  const si = segmentAt(sess.segs, now);
  if (si !== sess.shownSeg) showSegment(si);
  const sg = sess.segs[si];
  const b = Math.floor((now - sg.start) / sg.spb);
  const showBeat = b >= 0 && (b < COUNT_IN || sess.clickAll);
  view.querySelectorAll('.beats i').forEach((d, i) => d.classList.toggle('on', showBeat && b % 4 === i));
  const lab = view.querySelector('.phase');
  if (lab) lab.textContent = phaseText(sg, b);
  if (sess.hasScore) { updateScore(si, now); expireReleases(now); }
  for (const h of ['L', 'R']) {
    const last = view.querySelector(sess.hands ? `.pad[data-hand="${h}"] .last` : '.pad .last');
    if (last && (sess.hands || h === 'R')) last.textContent = sess.last[h] == null ? '' : lagText(sess.last[h]);
  }
  raf = requestAnimationFrame(tick);
}

/* ================= リズム譜の表示 ================= */

/**
 * 音の時計が止まっていないかを確かめる．一定時間進まなければ練習を止めて，やり直しの案内を出す．
 * @param {number} now AudioContext の現在時刻（秒）
 * @returns {boolean} 止まっていて練習を止めたら true
 */
function stalled(now) {
  const wall = performance.now();
  if (sess.clock == null || now !== sess.clock) { sess.clock = now; sess.clockAt = wall; return false; }
  if (wall - sess.clockAt < STALL_MS) return false;
  const calib = sess.calib;
  stopRhythm();
  showAudioBlocked(calib);
  return true;
}

/** 1ページに表示する小節数． */
const PAGE_BARS = 2;

/**
 * 譜面の音符を判定の色にする．
 * @param {string} key 音符の識別子
 * @param {string} cls 判定のクラス名
 * @returns {void}
 */
function markNote(key, cls) {
  const g = view.querySelector(`.scorebox [data-n="${key}"]`);
  if (g) g.classList.add(cls);
}

/**
 * 目標の現在の判定のクラス名（未判定で窓を過ぎていれば miss）．
 * @param {object|undefined} tg 目標
 * @param {number} now 現在時刻（秒）
 * @returns {string} クラス名
 */
function noteClass(tg, now) {
  if (!tg) return '';
  if (tg.d !== null) return judgeDelta(tg.d);
  return now > tg.t + tg.win ? 'miss' : '';
}

/**
 * 譜面の音符の判定のクラス名．叩く音符は叩いたタイミング，タイで続く音符は離したタイミングで決まる．
 * @param {object} s セッション
 * @param {string} key 音符の識別子
 * @param {number} now 現在時刻（秒．Infinity なら終了後として未判定を miss にする）
 * @returns {string} クラス名
 */
function keyClass(s, key, now) {
  const tg = s.tmap.get(key);
  if (tg) return noteClass(tg, now);
  const rel = s.relmap.get(key);
  if (!rel) return '';
  if (rel.done) return judgeRelease(rel.d);
  return now > rel.t + REL_WIN ? 'miss' : '';
}

/** 演奏中に見せる段数（今の2小節と，次の2小節）． */
const WIN_ROWS = PAGE_BARS * 2;

/**
 * 問題 si の譜面全体を描画する．4段分の窓から見せ，ページが進むと上へスライドさせる．
 * @param {number} si 問題の番号
 * @param {number} now 現在時刻（秒）
 * @returns {void}
 */
function renderScoreSeg(si, now) {
  const box = view.querySelector('.scorebox');
  const sg = sess.segs[si];
  sess.scoreSeg = si;
  sess.page = -1;
  if (!box) return;
  if (!sg.score) { box.innerHTML = ''; return; }
  const keyOf = (b, i) => `${si}-${b}-${i}`;
  const svg = scoreSvg(sg.score, { keyOf, clsOf: (b, i) => keyClass(sess, keyOf(b, i), now), cursor: true });
  box.innerHTML = `<div class="scorewin" style="aspect-ratio:${SCORE_W} / ${WIN_ROWS * ROW_H}"><div class="scoreslide">${svg}</div></div>`;
}

/**
 * 表示するページ（窓の先頭の段 ÷ 2）を，スライドの動きを付けて切り替える．
 * @param {number} si 問題の番号
 * @param {number} pg ページ番号
 * @returns {void}
 */
function slideTo(si, pg) {
  sess.page = pg;
  const sl = view.querySelector('.scorebox .scoreslide');
  const n = sess.segs[si].score.length;
  if (sl) sl.style.transform = `translateY(${-(pg * PAGE_BARS / n) * 100}%)`;
}

/**
 * ページの音符をすべて弾き終えたか（叩いた，または判定の窓を過ぎた．タイは離した，または窓を過ぎた）．
 * @param {object} s セッション
 * @param {number} si 問題の番号
 * @param {number} pg ページ番号
 * @param {number} now 現在時刻（秒）
 * @returns {boolean} 弾き終えていれば true
 */
function pageDone(s, si, pg, now) {
  const pre = [];
  for (let b = pg * PAGE_BARS; b < (pg + 1) * PAGE_BARS; b++) pre.push(`${si}-${b}-`);
  const onPage = k => pre.some(p => k.startsWith(p));
  for (const [k, tg] of s.tmap) if (onPage(k) && tg.d === null && now <= tg.t + tg.win) return false;
  for (const [k, rel] of s.relmap) if (onPage(k) && !rel.done && now <= rel.t + REL_WIN) return false;
  return true;
}

/**
 * 表示するページを決める．次の2小節は窓の下半分に見えているので，ページの最後の音符を弾き終えるまでは
 * 今のページを窓の上半分に残し，弾き終えてから次のページへスライドする（次のページの小節に入る前には動かさない）．
 * @param {object} s セッション
 * @param {number} si 問題の番号
 * @param {number} now 現在時刻（秒）
 * @returns {number} ページ番号
 */
export function scorePageAt(s, si, now) {
  const sg = s.segs[si];
  const pb = (now - sg.playStart) / sg.spb;
  const nBars = sg.score ? sg.score.length : 0;
  const bar = pb < 0 ? -1 : Math.floor(pb / 4);
  const last = Math.max(Math.ceil(nBars / PAGE_BARS) - 1, 0);
  let pg = bar < 0 ? 0 : Math.min(Math.floor(bar / PAGE_BARS), last);
  while (pg > 0 && !pageDone(s, si, pg - 1, now)) pg--;
  return pg;
}

/**
 * 演奏中の譜面（スライド，カーソル，叩かずに過ぎた音符の色）を更新する．
 * @param {number} si 現在の問題の番号
 * @param {number} now 現在時刻（秒）
 * @returns {void}
 */
function updateScore(si, now) {
  const sg = sess.segs[si];
  if (sess.scoreSeg !== si) renderScoreSeg(si, now);
  if (!sg.score) return;
  const pb = (now - sg.playStart) / sg.spb;
  const nBars = sg.score.length;
  const bar = pb < 0 ? -1 : Math.floor(pb / 4);
  const pg = scorePageAt(sess, si, now);
  if (sess.page !== pg) slideTo(si, pg);
  const cur = view.querySelector('.scorebox .cur');
  if (cur) {
    const after = bar >= nBars;
    const row = after ? nBars - 1 : bar;
    const show = bar >= 0 && (!after || si === sess.segs.length - 1 || now < sg.end + 0.3);
    const c = cursorAt(Math.max(row, 0), after ? 16 : show ? (pb - bar * 4) * 4 : 0);
    cur.setAttribute('x1', c.x); cur.setAttribute('x2', c.x);
    cur.setAttribute('y1', c.y1); cur.setAttribute('y2', c.y2);
    cur.style.display = show ? '' : 'none';
  }
  const ts = sess.targets;
  while (sess.missPtr < ts.length && now > ts[sess.missPtr].t + ts[sess.missPtr].win) {
    const tg = ts[sess.missPtr++];
    if (tg.key && tg.d === null) markNote(tg.key, 'miss');
  }
}

/**
 * 演奏中の見出しを作る．
 * @param {number} si 問題の番号
 * @returns {string} 見出し
 */
function playTitle(si) {
  if (sess.calib) return 'キャリブレーション（クリックに合わせて4分でタップ）';
  const sg = sess.segs[si];
  const q = sess.drill ? `問題 ${si + 1}/${sess.segs.length}　` : '';
  const name = sg.pat === 'score' ? `リズム譜（${LEVELS[sess.opts.rLevel] || LEVELS[1]}）` : PATTERNS[sg.pat].name;
  return `${q}${sess.hands ? '右手：' : ''}${name}　${sg.bpm} BPM`;
}

/**
 * 演奏中の画面を描画する．
 * @returns {void}
 */
function renderPlay() {
  const pads = sess.hands
    ? `<div class="pads2">
        <button class="pad${sess.hasScore ? ' short' : ''}" data-hand="L" aria-label="左手">左手<small>4分</small><span class="last"></span></button>
        <button class="pad${sess.hasScore ? ' short' : ''}" data-hand="R" aria-label="右手">右手<small>${PATTERNS[sess.segs[0].pat].short}</small><span class="last"></span></button>
      </div>`
    : `<button class="pad${sess.hasScore ? ' short' : ''}" aria-label="タップ">TAP<span class="last"></span></button>`;
  view.innerHTML = `
    <div class="qtop"><a class="quit" href="#/${sess.calib ? 'settings' : (sess.hasScore ? 'score' : 'rhythm')}" data-act="rstop">✕ やめる</a>
      <span class="muted rtitle">${esc(playTitle(0))}</span></div>
    <div class="beats"><i></i><i></i><i></i><i></i></div>
    <div class="phase">準備…</div>
    ${sess.hasScore ? '<div class="scorebox"></div>' : ''}
    ${pads}
    <p class="muted rguide" style="text-align:center">${esc(patternGuide(sess.segs[0].pat))}</p>`;
  sess.shownSeg = 0;
  if (sess.hasScore) { renderScoreSeg(0, 0); slideTo(0, 0); }
}

/**
 * パターンごとのタップの目安を返す．
 * @param {string} pat パターンのキー
 * @returns {string} 案内文
 */
function patternGuide(pat) {
  const g = {
    q: 'クリックと同時にタップ',
    e8: '「1 と 2 と」の全部でタップ',
    off8: '「と」だけ（クリックとクリックの真ん中）でタップ',
    e16: '「1 e と a」の e だけでタップ',
    a16: '「1 e と a」の a だけでタップ',
    all16: '1拍に4回，均等にタップ',
    score: '譜面の音符の位置でタップ（休符では叩かない）．タイ（弧）は押し続けて，つながった音符の終わりで離す'
  }[pat];
  return sess && sess.hands ? `左手は拍の頭，右手は${g.replace('でタップ', '')}` : g;
}

/* ================= 結果 ================= */

/**
 * 目標の集合を集計する．
 * @param {object[]} targets 目標の配列（d が null なら未入力）
 * @param {number} extra 余分なタップの数
 * @returns {{n:number, perfect:number, good:number, miss:number, extra:number, mean:number, sd:number, deltas:(number|null)[]}} 集計結果
 */
function tally(targets, extra) {
  const deltas = targets.map(t => t.d);
  const hit = deltas.filter(d => d !== null);
  const cnt = { perfect: 0, good: 0, miss: 0 };
  for (const d of deltas) cnt[d === null ? 'miss' : judgeDelta(d)]++;
  const { mean, sd } = meanSd(hit);
  return { n: deltas.length, ...cnt, extra, mean, sd, deltas };
}

/**
 * セッションを集計する（全体，手ごと，問題ごと）．
 * @param {object} s セッション
 * @returns {object} tally() の結果に，hands（手ごと）と segs（問題ごと）を加えたもの
 */
export function summarize(s) {
  const all = tally(s.targets, s.extra.L + s.extra.R);
  all.hands = {
    L: tally(s.targets.filter(t => t.hand === 'L'), s.extra.L),
    R: tally(s.targets.filter(t => t.hand === 'R'), s.extra.R)
  };
  all.segs = s.segs.map((sg, i) => ({ bpm: sg.bpm, pat: sg.pat, ...tally(s.targets.filter(t => t.seg === i), 0) }));
  const rels = s.releases || [];
  all.ties = { n: rels.length, ok: rels.filter(r => judgeRelease(r.d) === 'perfect').length };
  return all;
}

/**
 * 集計結果を保存用の小さなオブジェクトにする．
 * @param {object} r tally() の結果
 * @returns {{n:number, perfect:number, good:number, miss:number, mean:number, sd:number}} 保存用の集計
 */
function compact(r) {
  const round1 = v => Math.round(v * 10) / 10;
  return { n: r.n, perfect: r.perfect, good: r.good, miss: r.miss, mean: round1(r.mean), sd: round1(r.sd) };
}

/**
 * セッションの記録（保存する形）を作る．
 * @param {object} s セッション
 * @param {object} r summarize() の結果
 * @returns {object} リズムの記録
 */
function makeRecord(s, r) {
  const bpms = s.segs.map(sg => sg.bpm);
  const rec = { bpm: Math.round(bpms.reduce((a, b) => a + b, 0) / bpms.length), pattern: s.pat, ...compact(r), extra: r.extra };
  if (s.hands) rec.hands = { L: { ...compact(r.hands.L), extra: r.hands.L.extra }, R: { ...compact(r.hands.R), extra: r.hands.R.extra } };
  if (s.drill) {
    Object.assign(rec, { drill: true, bpmMin: s.opts.bpmMin, bpmMax: s.opts.bpmMax });
    rec.segs = r.segs.map(sg => ({ bpm: sg.bpm, pat: sg.pat, ...compact(sg) }));
  }
  if (!s.clickAll) rec.click = 'countin';
  if (s.hasScore) rec.level = s.opts.rLevel;
  if (r.ties && r.ties.n) rec.ties = r.ties;
  return rec;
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
  const rec = makeRecord(s, r);
  pushRhythm(rec);
  addDay(r.n, r.perfect + r.good);
  pushRound({ mode: s.hasScore ? 'score' : 'rhythm', n: r.n, c: r.perfect + r.good, ms: 0 });
  renderRhythmResult(r, s, rec);
}

/**
 * 平均ズレの傾向を文にする．
 * @param {object} r tally() の結果
 * @returns {string} 傾向の文
 */
function tendencyText(r) {
  if (hitCount(r) < 2) return '判定できるタップが少なすぎます';
  if (Math.abs(r.mean) < 8) return 'ほぼジャスト';
  return r.mean > 0 ? '全体にもたり気味（遅い）' : '全体に走り気味（早い）';
}

/**
 * 判定できたタップの数（未入力を除く）．
 * @param {object} r tally() の結果
 * @returns {number} タップ数
 */
function hitCount(r) {
  return r.deltas.filter(d => d !== null).length;
}

/**
 * 手ごとの結果の表を作る．
 * @param {object} r summarize() の結果
 * @returns {string} HTML 文字列
 */
function handsTable(r) {
  const row = h => {
    const x = r.hands[h];
    const lag = hitCount(x) ? lagText(x.mean) : '—';
    return `<tr><td>${HAND_NAME[h]}</td><td>${esc(lag)}</td><td>${hitCount(x) ? Math.round(x.sd) + 'ms' : '—'}</td><td>${Math.round((x.perfect + x.good) / x.n * 100)}%</td><td>${x.extra}</td></tr>`;
  };
  const L = r.hands.L, R = r.hands.R;
  let note = '';
  if (hitCount(L) >= 2 && hitCount(R) >= 2) {
    const diff = Math.round(R.mean - L.mean);
    note = Math.abs(diff) < 8 ? '左右の手のタイミングはそろっている．'
      : `右手は左手より ${Math.abs(diff)}ms ${diff > 0 ? '遅い' : '早い'}傾向がある．`;
  }
  return `<h2>手ごとの結果</h2><div class="card">
    <table class="tbl"><thead><tr><th>手</th><th>平均ズレ</th><th>ばらつき</th><th>P+G</th><th>余分</th></tr></thead>
    <tbody>${row('L')}${row('R')}</tbody></table>${note ? `<div class="legend">${note}</div>` : ''}</div>`;
}

/**
 * ドリルの問題ごとの結果の表を作る．
 * @param {object} r summarize() の結果
 * @param {boolean} hands 両手なら true（課題の列見出しを「右手」にする）
 * @returns {string} HTML 文字列
 */
function drillTable(r, hands) {
  const rows = r.segs.map((sg, i) => `<tr><td>${i + 1}</td><td>${sg.bpm}</td><td>${esc(PATTERNS[sg.pat].short)}</td>
    <td style="color:${(sg.perfect + sg.good) / sg.n >= 0.8 ? 'var(--ok)' : 'var(--text)'}">${Math.round((sg.perfect + sg.good) / sg.n * 100)}%</td>
    <td>${hitCount(sg) ? esc(lagText(sg.mean)) : '—'}</td></tr>`).join('');
  const rate = sg => (sg.perfect + sg.good) / sg.n;
  const sorted = r.segs.slice().sort((a, b) => rate(a) - rate(b));
  const worst = sorted[0];
  const note = rate(worst) < rate(sorted[sorted.length - 1])
    ? `いちばん苦手だった問題：${worst.bpm} BPM・${esc(PATTERNS[worst.pat].short)}` : 'どの問題も同じ出来だった．';
  return `<h2>問題ごとの結果</h2><div class="card">
    <table class="tbl"><thead><tr><th>#</th><th>BPM</th><th>${hands ? '右手' : '課題'}</th><th>P+G</th><th>平均ズレ</th></tr></thead>
    <tbody>${rows}</tbody></table>
    <div class="legend">${note}</div></div>`;
}

/**
 * 1打ごとのズレのグラフ（両手なら手ごとに2つ）を作る．
 * @param {object} r summarize() の結果
 * @param {boolean} hands 両手なら true
 * @returns {string} HTML 文字列
 */
function deltaCharts(r, hands) {
  const legend = '<div class="legend">中央線＝ジャスト，上＝もたり（遅い），下＝走り（早い）．× は未入力</div>';
  if (!hands) return `<h2>1打ごとのズレ</h2><div class="card">${deltaChart(r.deltas)}${legend}</div>`;
  return `<h2>1打ごとのズレ</h2><div class="card">
    <div class="muted">左手（4分）</div>${deltaChart(r.hands.L.deltas)}
    <div class="muted">右手</div>${deltaChart(r.hands.R.deltas)}${legend}</div>`;
}

/**
 * リズム譜の結果（判定で色付けした譜面全体）を作る．
 * @param {object} s セッション
 * @returns {string} HTML 文字列
 */
function scoreResult(s, r) {
  let h = '';
  s.segs.forEach((sg, si) => {
    if (!sg.score) return;
    const keyOf = (b, i) => `${si}-${b}-${i}`;
    const clsOf = (b, i) => keyClass(s, keyOf(b, i), Infinity) || 'miss';
    const labelOf = b => (s.drill ? (b === 0 ? `問題 ${si + 1}・${sg.bpm} BPM` : '') : `${b + 1}小節`);
    h += scoreSvg(sg.score, { keyOf, clsOf, labelOf });
  });
  const ties = r.ties && r.ties.n
    ? `<div class="tieres">タイの長押し：<b>${r.ties.ok} / ${r.ties.n}</b>（離すタイミングが ±${REL_OK_MS}ms 以内．タイで続く音符の色で表示）</div>` : '';
  return `<h2>譜面の結果</h2><div class="card scorebox result">${h}${ties}
    <div class="legend"><span class="pf">●</span> Perfect　<span class="gd">●</span> Good　<span class="ms">●</span> Miss（ずれ・叩かなかった音符）</div></div>`;
}

/**
 * タップ練習の結果画面を描画する．
 * @param {object} r summarize() の結果
 * @param {object} s セッション
 * @param {object} rec 保存した記録
 * @returns {void}
 */
function renderRhythmResult(r, s, rec) {
  const hitN = hitCount(r);
  view.innerHTML = `
  <div class="card" style="text-align:center">
    <div class="muted">${esc(sessionLabel(rec))} の結果${s.clickAll ? '' : '（クリックはカウントインだけ）'}</div>
    <div class="big">${hitN ? lagText(r.mean) : '—'}</div>
    <div class="muted">平均ズレ（${esc(tendencyText(r))}）</div>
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
  ${s.hands ? handsTable(r) : ''}
  ${s.drill ? drillTable(r, s.hands) : ''}
  ${s.hasScore ? scoreResult(s, r) : ''}
  ${deltaCharts(r, s.hands)}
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
