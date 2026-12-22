/**
 * ホーム画面：今日のレップ数・連続日数と，カテゴリ別の練習モード一覧．
 */
import { MODES, CATEGORIES, RHYTHM_INFO, SCORE_INFO } from '../modes/index.js';
import { S, state, today } from '../store.js';
import { PATTERNS, lagText } from '../rhythm.js';
import { LEVELS } from '../notation.js';
import { pct, sumTable, streak, fretLabel, esc } from '../ui.js';
import { assistLabel, currentPreset, PRESETS, chordAssistLabel } from '../assist.js';

/**
 * 出題形式モードのカードを作る．
 * @param {object} m モード定義
 * @returns {string} HTML 文字列
 */
function quizCard(m) {
  const t = sumTable(state.stats[m.id] || {});
  return `<a class="card mode" href="#/${m.id}">
    <div class="ic">${m.ic}</div>
    <div class="tx"><b>${esc(m.name)}</b><small>${esc(m.desc)}</small></div>
    <div class="acc"><b>${t.a ? pct(t.c / t.a) : '—'}</b>${t.a}問</div>
  </a>`;
}

/**
 * リズム譜のカードを作る（直近のリズム譜の平均ズレと難しさを表示）．
 * @returns {string} HTML 文字列
 */
function scoreCard() {
  const last = state.rhythm.filter(r => r.pattern === 'score').slice(-1)[0];
  const right = last ? `<b>${Math.round(last.mean)}ms</b>${esc(LEVELS[last.level] || '')} ${last.drill ? `${last.bpmMin}〜${last.bpmMax}` : last.bpm}` : '<b>—</b>未実施';
  return `<a class="card mode" href="#/score">
    <div class="ic">${SCORE_INFO.ic}</div>
    <div class="tx"><b>${SCORE_INFO.name}</b><small>${esc(SCORE_INFO.desc)}</small></div>
    <div class="acc" title="${last ? esc(lagText(last.mean)) : ''}">${right}</div>
  </a>`;
}

/**
 * リズム練習のカードを作る（直近のセッションの平均ズレを表示）．
 * @returns {string} HTML 文字列
 */
function rhythmCard() {
  const last = state.rhythm.filter(r => r.pattern !== 'score').slice(-1)[0];
  const right = last
    ? `<b>${Math.round(last.mean)}ms</b>${last.hands ? '両手 ' : ''}${esc(PATTERNS[last.pattern] ? PATTERNS[last.pattern].short : 'ランダム')} ${last.drill ? `${last.bpmMin}〜${last.bpmMax}` : last.bpm}`
    : '<b>—</b>未実施';
  return `<a class="card mode" href="#/rhythm">
    <div class="ic">${RHYTHM_INFO.ic}</div>
    <div class="tx"><b>${RHYTHM_INFO.name}</b><small>${esc(RHYTHM_INFO.desc)}</small></div>
    <div class="acc" title="${last ? esc(lagText(last.mean)) : ''}">${right}</div>
  </a>`;
}

/**
 * 初心者サポートの状態を示すバナーを作る（設定画面へのリンクを兼ねる）．
 * @returns {string} HTML 文字列
 */
function assistBanner() {
  const label = [assistLabel(), chordAssistLabel() && 'コード：' + chordAssistLabel()].filter(Boolean).join('／');
  const pre = currentPreset();
  if (!label) {
    return `<a class="assist-bar off" href="#/settings">🔰 はじめての人は「初心者サポート」を ON にできます <span>設定 ›</span></a>`;
  }
  const name = pre ? `「${PRESETS[pre].name}」` : '';
  return `<a class="assist-bar" href="#/settings">🔰 初心者サポート${esc(name)}：${esc(label)} <span>変更 ›</span></a>`;
}

/**
 * ホーム画面を描画する．
 * @param {HTMLElement} el 描画先の要素
 * @returns {void}
 */
export function renderHome(el) {
  const td = state.days[today()] || { a: 0, c: 0 };
  let h = `<div class="stats3">
    <div class="stat"><b>${td.a}</b><small>今日のレップ</small></div>
    <div class="stat"><b>${td.a ? pct(td.c / td.a) : '—'}</b><small>今日の正答率</small></div>
    <div class="stat"><b>${streak()}<span class="fire">🔥</span></b><small>連続日数</small></div>
  </div>`;
  h += assistBanner();
  for (const cat of CATEGORIES) {
    h += `<h2>${esc(cat.name)}</h2><div class="stack">`;
    for (const id of cat.modes) h += id === 'rhythm' ? rhythmCard() : id === 'score' ? scoreCard() : quizCard(MODES[id]);
    h += '</div>';
  }
  const s = S();
  h += `<p class="muted">範囲：${fretLabel(s.min)}〜${s.max}F ／ 弦：${s.strings.join(',')} ／ 1回${s.perRound}問${s.smart ? ' ／ 苦手優先ON' : ''}<br>
  進捗はこの端末のブラウザに自動保存される（設定からバックアップ可能）．</p>`;
  el.innerHTML = h;
}
