/**
 * 画面表示に関する共通ユーティリティ（表記・色・集計）．
 */
import { N_SHARP, N_FLAT, N_JA } from './music.js';
import { S, state, dkey } from './store.js';

/**
 * HTML 特殊文字をエスケープする．
 * @param {*} s 任意の値
 * @returns {string} エスケープ済み文字列
 */
export function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/**
 * 割合をパーセント表記にする．
 * @param {number|null} x 0〜1 の割合（null は未計測）
 * @returns {string} '87%' または '—'
 */
export function pct(x) {
  return x == null ? '—' : Math.round(x * 100) + '%';
}

/**
 * 正答率を色に変換する（0→赤，1→緑）．
 * @param {number} x 0〜1 の正答率
 * @returns {string} CSS の hsl() 色
 */
export function accColor(x) {
  const h = Math.round(Math.max(0, Math.min(1, x)) * 125);
  return `hsl(${h} 70% 52%)`;
}

/**
 * フレット番号の表示名．
 * @param {number} f フレット番号
 * @returns {string} '開放' または '5F'
 */
export function fretLabel(f) {
  return f === 0 ? '開放' : f + 'F';
}

/**
 * 設定に応じた音名（英語表記では異名同音を併記）．
 * @param {number} pc ピッチクラス
 * @returns {string} 'C♯/D♭' や 'ド♯'
 */
export function noteName(pc) {
  if (S().naming === 'ja') return N_JA[pc];
  return N_SHARP[pc] === N_FLAT[pc] ? N_SHARP[pc] : N_SHARP[pc] + '/' + N_FLAT[pc];
}

/**
 * 指板上のマークに入る短い音名．
 * @param {number} pc ピッチクラス
 * @returns {string} 'C♯' や 'ド♯'
 */
export function noteShort(pc) {
  return S().naming === 'ja' ? N_JA[pc] : N_SHARP[pc];
}

/**
 * 回答ボタン用の音名ラベル（HTML．英語表記では♭表記を小さく併記）．
 * @param {number} pc ピッチクラス
 * @returns {string} HTML 文字列
 */
export function noteButton(pc) {
  if (S().naming === 'ja') return N_JA[pc];
  return N_SHARP[pc] === N_FLAT[pc] ? N_SHARP[pc] : `${N_SHARP[pc]}<small>${N_FLAT[pc]}</small>`;
}

/**
 * 統計テーブル全体の合計を求める．
 * @param {Object<string,{a:number,c:number,t:number}>} t 項目キー → 統計
 * @returns {{a:number, c:number, t:number}} 回答数・正解数・合計時間
 */
export function sumTable(t) {
  let a = 0, c = 0, ms = 0;
  for (const k in t) { a += t[k].a; c += t[k].c; ms += t[k].t || 0; }
  return { a, c, t: ms };
}

/**
 * 統計から正答率を求める．
 * @param {{a:number,c:number}|null|undefined} st 統計
 * @returns {number|null} 0〜1 の正答率（未回答は null）
 */
export function acc(st) {
  return st && st.a ? st.c / st.a : null;
}

/**
 * 連続練習日数を求める（今日まだ練習していなければ昨日から数える）．
 * @returns {number} 連続日数
 */
export function streak() {
  const d = new Date();
  let n = 0;
  if (!state.days[dkey(d)]) d.setDate(d.getDate() - 1);
  while (state.days[dkey(d)] && state.days[dkey(d)].a > 0) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

/**
 * セグメントボタン（択一の切り替え）の HTML を作る．
 * @param {string} act data-act 属性の値
 * @param {string} name data-k 属性の値（設定名など）
 * @param {Array<[*, string]>} opts [値, 表示名] の配列
 * @param {*} cur 現在の値
 * @returns {string} HTML 文字列
 */
export function seg(act, name, opts, cur) {
  return `<div class="seg">${opts.map(([v, l]) =>
    `<button class="${String(v) === String(cur) ? 'on' : ''}" data-act="${act}" data-k="${name}" data-v="${v}">${l}</button>`).join('')}</div>`;
}

/**
 * 正答率の横棒グラフ（1行1項目）の HTML を作る．
 * @param {{label:string, st:{a:number,c:number}|null}[]} rows 表示する行
 * @returns {string} HTML 文字列
 */
export function bars(rows) {
  return rows.map(r => {
    const a = acc(r.st);
    return `<div class="barrow"><span>${esc(r.label)}</span>
      <div class="bar"><i style="width:${a == null ? 0 : a * 100}%;background:${a == null ? 'transparent' : accColor(a)}"></i></div>
      <span class="v">${pct(a)} (${r.st ? r.st.a : 0})</span></div>`;
  }).join('');
}
