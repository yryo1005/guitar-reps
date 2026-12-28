/**
 * 教本の図と表を作る共通の部品．
 */
import { fretboard } from '../fretboard.js';
import { SHAPES, FORM_ROOT_STRING, DEG, midi, ivBetween } from '../music.js';
import { circlePos, fifthsOrder } from '../theory.js';
import { scoreSvg, CELLS } from '../notation.js';
import { esc } from '../ui.js';

/** C から1オクターブ上までの音名（半音ごと）． */
export const C_NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B', 'C'];
/** 半音数ごとの度数記号（0 は R，12 は 8）． */
export const DEG_MARKS = ['R', 'm2', 'M2', 'm3', 'M3', 'P4', '♭5', 'P5', 'm6', 'M6', 'm7', 'M7', '8'];
/** C メジャー・スケールの音の半音数（上の C を含む）． */
export const MAJOR = [0, 2, 4, 5, 7, 9, 11, 12];
/** 幹音（C D E F G A B）の半音数． */
export const NATURALS = [0, 2, 4, 5, 7, 9, 11];

/**
 * 指板の図を作る．
 * @param {{s:number,f:number,cls:string,label:string}[]} marks 表示するマーク
 * @param {number} min 最小フレット
 * @param {number} max 最大フレット
 * @param {string} [cap] 図の下の説明
 * @param {number[]} [muted] ミュートする弦
 * @returns {string} HTML 文字列
 */
export function board(marks, min, max, cap, muted) {
  return `<div class="fbwrap bkfb">${fretboard({ marks, min, max, allStrings: true, muted, mark2: true })}</div>` +
    (cap ? `<div class="figcap">${esc(cap)}</div>` : '');
}

/**
 * 表を作る．
 * @param {string[]} head 見出しの行
 * @param {string[][]} rows 行（セルは HTML を含んでよい）
 * @param {string} [cap] 表の下の説明
 * @returns {string} HTML 文字列
 */
export function table(head, rows, cap) {
  return `<table class="bktable"><tr>${head.map(h => `<th>${esc(h)}</th>`).join('')}</tr>` +
    rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('') + '</table>' +
    (cap ? `<div class="figcap">${esc(cap)}</div>` : '');
}

/**
 * コードフォームを指板に描き，各音に度数を付ける（R は青，3度は緑，7度は黄，その他は白）．
 * @param {string} type コードの種類（SHAPES のキー）
 * @param {string} form 型（'E'，'A'，'D'）
 * @param {number} base ルートのフレット
 * @param {string} [cap] 図の下の説明
 * @returns {string} HTML 文字列
 */
export function formFig(type, form, base, cap) {
  const shape = SHAPES[type][form];
  const rs = FORM_ROOT_STRING[form];
  const root = midi(rs, base);
  const marks = [];
  for (const s of Object.keys(shape)) {
    const f = base + shape[s];
    const deg = DEG[ivBetween(root, midi(+s, f))];
    const cls = deg === 'R' ? 'root' : deg.includes('3') ? 'ok' : deg.includes('7') ? 'target' : 'tone';
    marks.push({ s: +s, f, cls, label: deg });
  }
  const muted = [1, 2, 3, 4, 5, 6].filter(s => !(s in shape));
  const lo = Math.max(0, base + Math.min(...Object.values(shape)) - 1);
  return board(marks, lo, lo + 5, cap, muted);
}

/**
 * 12音の円の図を作る（C を真上にして時計回りに半音ずつ並べる）．
 * @param {number[]} pcs 印を付ける音（ピッチクラス）
 * @param {object} [o] 描画の指定
 * @param {number} [o.root] ルート（青い縁）
 * @param {boolean} [o.star] 5度順に線で結ぶなら true
 * @param {boolean} [o.poly] 半音順（円の上の順）に線で結ぶなら true
 * @param {string[]} [o.names] 12音の表記（省略時は C_NAMES）
 * @param {string} [o.cap] 図の下の説明
 * @returns {string} HTML 文字列
 */
export function circleFig(pcs, o = {}) {
  const size = 320, c = size / 2, r = 122;
  const names = o.names || C_NAMES;
  const set = new Set(pcs);
  const pt = p => { const q = circlePos(p, r, c); return `${q.x.toFixed(1)},${q.y.toFixed(1)}`; };
  let g = `<svg class="circle bkcircle" viewBox="0 0 ${size} ${size}" role="img" aria-label="12音の円">`;
  g += `<circle class="ring" cx="${c}" cy="${c}" r="${r}"/>`;
  if (o.poly) g += `<polygon class="shape" points="${[...pcs].sort((a, b) => a - b).map(pt).join(' ')}"/>`;
  if (o.star) g += `<polyline class="star" points="${fifthsOrder(pcs).map(pt).join(' ')}"/>`;
  for (let pc = 0; pc < 12; pc++) {
    const q = circlePos(pc, r, c);
    const cls = (set.has(pc) ? 'sel' : '') + (pc === o.root ? ' root' : '');
    g += `<g class="cn ${cls}"><circle cx="${q.x.toFixed(1)}" cy="${q.y.toFixed(1)}" r="22"/>`;
    g += `<text x="${q.x.toFixed(1)}" y="${q.y.toFixed(1)}">${esc(names[pc])}</text></g>`;
  }
  g += '</svg>';
  return `<div class="figwrap">${g}${o.cap ? `<div class="figcap">${esc(o.cap)}</div>` : ''}</div>`;
}

/**
 * リズムの型（notation.js の CELLS）を並べて1小節を作る．
 * @param {string[]} names 型の名前の並び（長さの合計が16分音符16個になること）
 * @param {object} [o] 指定
 * @param {boolean} [o.flag] 連桁の代わりに旗で書くなら true
 * @returns {object[]} 小節内の音符・休符
 */
export function barOf(names, o = {}) {
  const items = [];
  let pos = 0;
  for (const n of names) {
    for (const it of CELLS[n].items) items.push({ ...it, pos: pos + it.pos, ...(o.flag ? { flag: true } : {}) });
    pos += CELLS[n].len;
  }
  return items;
}

/**
 * リズム譜の図を作る．
 * @param {object[][]} bars 小節の配列（barOf() の戻り値）
 * @param {string[]} [labels] 段の見出し
 * @param {string} [cap] 図の下の説明
 * @returns {string} HTML 文字列
 */
export function scoreFig(bars, labels = [], cap) {
  return `<div class="figwrap bkscore">${scoreSvg(bars, { labelOf: b => esc(labels[b] || '') })}</div>` +
    (cap ? `<div class="figcap">${esc(cap)}</div>` : '');
}
