/**
 * 共通の指板描画コンポーネント（SVG 文字列を生成する）．
 */
import { OPEN, N_SHARP, N_JA } from './music.js';
import { S } from './store.js';
import { esc } from './ui.js';

const W = 44;       // 1フレットの幅
const H = 30;       // 弦の間隔
const PAD_T = 18;
/** 左余白（通常時と，開放弦の音名を表示するとき）． */
const PAD_L = 8;
const PAD_L_LABELS = 24;

/**
 * 指板の SVG を生成する．
 * @param {object} [opts] 描画オプション
 * @param {{s:number,f:number,cls?:string,label?:string|null,fill?:string,small?:boolean}[]} [opts.marks] 表示するマーク
 * @param {number} [opts.hiString] 強調する弦
 * @param {boolean} [opts.tap] タップ判定用の領域を置くなら true
 * @param {number[]} [opts.tapStrings] タップできる弦（省略時は設定の弦）
 * @param {number[]} [opts.muted] ミュート（×）表示する弦
 * @param {boolean} [opts.allStrings] 設定で除外した弦も暗くしないなら true
 * @param {boolean} [opts.mark2] 2弦をオレンジで描くなら true（指板の一部を切り抜いた図で，どの弦かを一目で分かるようにする）
 * @param {number} [opts.min] 表示する最小フレット（省略時は設定の範囲）
 * @param {number} [opts.max] 表示する最大フレット（省略時は設定の範囲）
 * @returns {string} SVG の文字列
 */
export function fretboard(opts = {}) {
  const min = opts.min != null ? opts.min : S().min;
  const max = opts.max != null ? opts.max : S().max;
  const pl = S().openLabels ? PAD_L_LABELS : PAD_L;
  const frets = [];
  for (let f = min; f <= max; f++) frets.push(f);
  const width = pl + PAD_L + frets.length * W;
  const height = PAD_T + 5 * H + 34;
  const sy = s => PAD_T + (s - 1) * H;
  const cx = f => pl + (f - min) * W + W / 2;

  let g = `<svg class="fb" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="指板">`;
  const bx = pl + (min === 0 ? W : 0);
  g += `<rect class="wood" x="${bx}" y="${PAD_T - 8}" width="${width - PAD_L - bx}" height="${5 * H + 16}" rx="4"/>`;
  g += inlays(frets, cx);
  if (min > 0) g += `<line class="wire" x1="${pl}" y1="${PAD_T - 8}" x2="${pl}" y2="${PAD_T + 5 * H + 8}"/>`;
  frets.forEach((f, i) => {
    const x = pl + (i + 1) * W;
    g += `<line class="${f === 0 ? 'nut' : 'wire'}" x1="${x}" y1="${PAD_T - 8}" x2="${x}" y2="${PAD_T + 5 * H + 8}"/>`;
  });
  for (let s = 1; s <= 6; s++) {
    const on = opts.allStrings || S().strings.includes(s);
    const cls = opts.hiString === s ? 'hi' : (on ? (opts.mark2 && s === 2 ? 'b2' : '') : 'dim');
    g += `<line class="str ${cls}" x1="${pl}" y1="${sy(s)}" x2="${width - PAD_L}" y2="${sy(s)}" stroke-width="${(1 + (s - 1) * 0.4).toFixed(1)}"/>`;
  }
  if (S().openLabels) g += openLabels(sy);
  for (const f of frets) g += `<text class="fnum" x="${cx(f)}" y="${height - 8}">${f === 0 ? '開放' : f}</text>`;
  for (const s of (opts.muted || [])) g += `<text class="mute" x="${pl + 7}" y="${sy(s)}">×</text>`;
  for (const m of (opts.marks || [])) g += mark(m, cx(m.f), sy(m.s));
  if (opts.tap) g += hitAreas(opts.tapStrings || S().strings, frets, sy, cx);
  return g + '</svg>';
}

/**
 * 指板の左端に開放弦の音名を描く．
 * @param {function(number): number} sy 弦 → y 座標
 * @returns {string} SVG 要素の文字列
 */
function openLabels(sy) {
  let g = '';
  for (let s = 1; s <= 6; s++) {
    const pc = OPEN[s] % 12;
    g += `<text class="openlab" x="${PAD_L_LABELS / 2}" y="${sy(s)}">${S().naming === 'ja' ? N_JA[pc] : N_SHARP[pc]}</text>`;
  }
  return g;
}

/**
 * ポジションマーク（インレイ）を描く．
 * @param {number[]} frets 表示するフレット番号の配列
 * @param {function(number): number} cx フレット → x 座標
 * @returns {string} SVG 要素の文字列
 */
function inlays(frets, cx) {
  let g = '';
  for (const f of frets) {
    if ([3, 5, 7, 9, 15].includes(f)) g += `<circle class="inlay" cx="${cx(f)}" cy="${PAD_T + 2.5 * H}" r="5"/>`;
    if (f === 12) g += `<circle class="inlay" cx="${cx(f)}" cy="${PAD_T + 1.5 * H}" r="5"/><circle class="inlay" cx="${cx(f)}" cy="${PAD_T + 3.5 * H}" r="5"/>`;
  }
  return g;
}

/**
 * 1つのマーク（丸とラベル）を描く．
 * @param {{cls?:string,label?:string|null,fill?:string,small?:boolean}} m マーク（small は目印用の小さい丸）
 * @param {number} x 中心の x 座標
 * @param {number} y 中心の y 座標
 * @returns {string} SVG 要素の文字列
 */
function mark(m, x, y) {
  const style = m.fill ? ` style="fill:${m.fill}"` : '';
  let g = `<g class="mk ${m.cls || 'target'}"><circle cx="${x}" cy="${y}" r="${m.small ? 10 : 13}"${style}/>`;
  if (m.label != null) g += `<text x="${x}" y="${y}">${esc(m.label)}</text>`;
  return g + '</g>';
}

/**
 * タップ判定用の透明な矩形を並べる．
 * @param {number[]} strings タップできる弦
 * @param {number[]} frets 表示するフレット番号
 * @param {function(number): number} sy 弦 → y 座標
 * @param {function(number): number} cx フレット → x 座標（中心）
 * @returns {string} SVG 要素の文字列
 */
function hitAreas(strings, frets, sy, cx) {
  let g = '';
  for (const s of strings) {
    for (const f of frets) {
      g += `<rect class="hit" data-s="${s}" data-f="${f}" x="${cx(f) - W / 2}" y="${sy(s) - H / 2}" width="${W}" height="${H}"/>`;
    }
  }
  return g;
}
