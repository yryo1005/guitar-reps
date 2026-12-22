/**
 * リズム譜：ランダムな譜面の生成と，1本線のリズム譜の SVG 描画．
 * 位置と長さは 16分音符を 1 とする単位（1小節＝16）で扱う．
 */

/** 難しさの表示名． */
export const LEVELS = { 1: '初級', 2: '中級', 3: '上級' };

/**
 * リズムの型．len は長さ（16分単位），items は型の中の音符・休符（pos は型の先頭からの位置），
 * lv はこの型が出る最低の難しさ，w は選ばれやすさ．
 * @type {Object<string, {len:number, lv:number, w:number, items:{pos:number, dur:number, rest?:boolean, dot?:boolean}[]}>}
 */
export const CELLS = {
  q: { len: 4, lv: 1, w: 5, items: [{ pos: 0, dur: 4 }] },
  qr: { len: 4, lv: 1, w: 2, items: [{ pos: 0, dur: 4, rest: true }] },
  ee: { len: 4, lv: 1, w: 5, items: [{ pos: 0, dur: 2 }, { pos: 2, dur: 2 }] },
  h: { len: 8, lv: 1, w: 1.5, items: [{ pos: 0, dur: 8 }] },
  re: { len: 4, lv: 2, w: 2.5, items: [{ pos: 0, dur: 2, rest: true }, { pos: 2, dur: 2 }] },
  er: { len: 4, lv: 2, w: 1.5, items: [{ pos: 0, dur: 2 }, { pos: 2, dur: 2, rest: true }] },
  dqe: { len: 8, lv: 2, w: 2, items: [{ pos: 0, dur: 6, dot: true }, { pos: 6, dur: 2 }] },
  syn: { len: 8, lv: 2, w: 2, items: [{ pos: 0, dur: 2 }, { pos: 2, dur: 4 }, { pos: 6, dur: 2 }] },
  ssss: { len: 4, lv: 3, w: 2, items: [{ pos: 0, dur: 1 }, { pos: 1, dur: 1 }, { pos: 2, dur: 1 }, { pos: 3, dur: 1 }] },
  ess: { len: 4, lv: 3, w: 2, items: [{ pos: 0, dur: 2 }, { pos: 2, dur: 1 }, { pos: 3, dur: 1 }] },
  sse: { len: 4, lv: 3, w: 2, items: [{ pos: 0, dur: 1 }, { pos: 1, dur: 1 }, { pos: 2, dur: 2 }] },
  des: { len: 4, lv: 3, w: 1.5, items: [{ pos: 0, dur: 3, dot: true }, { pos: 3, dur: 1 }] },
  ses: { len: 4, lv: 3, w: 1, items: [{ pos: 0, dur: 1 }, { pos: 1, dur: 2 }, { pos: 3, dur: 1 }] }
};

/**
 * 小節の位置 pos から置ける型を，重み付きでランダムに選ぶ．
 * 2拍の型は小節の1拍目か3拍目からだけ置く．
 * @param {number} pos 小節内の位置（16分単位，4の倍数）
 * @param {number} level 難しさ（1〜3）
 * @param {function(): number} rnd 乱数関数
 * @returns {object} 選んだ型
 */
function pickCell(pos, level, rnd) {
  const cands = Object.values(CELLS).filter(c => c.lv <= level && pos + c.len <= 16 && (c.len === 4 || pos % 8 === 0));
  let r = rnd() * cands.reduce((a, c) => a + c.w, 0);
  for (const c of cands) { r -= c.w; if (r < 0) return c; }
  return cands[cands.length - 1];
}

/**
 * 1小節のリズムをランダムに作る（音符が2つ以上になるまで作り直す）．
 * @param {number} level 難しさ（1〜3）
 * @param {function(): number} rnd 乱数関数
 * @returns {{pos:number, dur:number, rest?:boolean, dot?:boolean}[]} 小節内の音符・休符（pos は小節の先頭から）
 */
export function generateBar(level, rnd = Math.random) {
  for (;;) {
    const items = [];
    for (let pos = 0; pos < 16;) {
      const c = pickCell(pos, level, rnd);
      for (const it of c.items) items.push({ ...it, pos: pos + it.pos });
      pos += c.len;
    }
    if (items.filter(it => !it.rest).length >= 2) return items;
  }
}

/**
 * 複数小節の譜面を作る．
 * @param {number} nBars 小節数
 * @param {number} level 難しさ（1〜3）
 * @param {function(): number} rnd 乱数関数
 * @returns {object[][]} 小節の配列（各小節は generateBar() の戻り値）
 */
export function generateScore(nBars, level, rnd = Math.random) {
  return Array.from({ length: nBars }, () => generateBar(level, rnd));
}

/* ================= 描画 ================= */

/** 譜面の幅，1段の高さ，線の位置（段の上端から），符幹の長さ． */
export const SCORE_W = 340;
const ROW_H = 64;
const LINE_Y = 36;
const STEM = 27;
const LEFT = 8;
const UNIT = (SCORE_W - LEFT - 26) / 16;

/**
 * 小節内の位置（16分単位）の x 座標．
 * @param {number} pos 位置（0〜16．小数も可）
 * @returns {number} x 座標
 */
export function posX(pos) {
  return LEFT + 12 + pos * UNIT;
}

/**
 * 連桁でつなぐ音符のまとまりを求める（1拍の中に収まる，4分より短い音符どうし）．
 * @param {object[]} items 小節内の音符・休符
 * @returns {number[][]} まとまりごとの items の添字（1つだけのまとまりは旗で描く）
 */
function beamGroups(items) {
  const groups = [];
  for (let b = 0; b < 4; b++) {
    const g = [];
    items.forEach((it, i) => {
      if (!it.rest && it.dur < 4 && it.pos >= b * 4 && it.pos + it.dur <= b * 4 + 4) g.push(i);
    });
    if (g.length) groups.push(g);
  }
  return groups;
}

/**
 * 休符の記号を描く．
 * @param {object} it 休符
 * @param {number} y 線の y 座標
 * @returns {string} SVG 要素の文字列
 */
function restSvg(it, y) {
  const x = posX(it.pos) + 2;
  if (it.dur >= 4) {
    return `<path class="rs" d="M${x - 2} ${y - 13} l5 6 l-4 5 l5 6 c-5 -2 -7 1 -3 6"/>`;
  }
  return `<circle class="rsd" cx="${x - 2}" cy="${y - 5}" r="2.2"/><path class="rs" d="M${x - 2} ${y - 3.5} q3 1 5 -3 l-4 13"/>`;
}

/**
 * 符頭・符幹・付点（色付けの対象）を描く．
 * @param {object} it 音符
 * @param {number} y 線の y 座標
 * @param {string} key 音符の識別子（data-n）
 * @param {string} cls 判定のクラス名
 * @returns {string} SVG 要素の文字列
 */
function noteSvg(it, y, key, cls) {
  const x = posX(it.pos);
  const open = it.dur >= 8;
  let g = `<g class="nt ${cls}" data-n="${key}">`;
  g += `<ellipse class="hd${open ? ' open' : ''}" cx="${x}" cy="${y}" rx="5.4" ry="3.9" transform="rotate(-20 ${x} ${y})"/>`;
  g += `<line class="st" x1="${x + 4.8}" y1="${y - 1}" x2="${x + 4.8}" y2="${y - STEM}"/>`;
  if (it.dot) g += `<circle class="dt" cx="${x + 10}" cy="${y - 1}" r="1.8"/>`;
  return g + '</g>';
}

/**
 * 連桁（または旗）を描く．
 * @param {object[]} items 小節内の音符・休符
 * @param {number[]} grp まとまり（items の添字）
 * @param {number} y 線の y 座標
 * @returns {string} SVG 要素の文字列
 */
function beamSvg(items, grp, y) {
  const top = y - STEM;
  const sx = i => posX(items[i].pos) + 4.8;
  if (grp.length === 1) {
    const it = items[grp[0]];
    const x = sx(grp[0]);
    let g = `<path class="fl" d="M${x} ${top} c1 5 8 7 6 15"/>`;
    if (it.dur === 1) g += `<path class="fl" d="M${x} ${top + 5} c1 5 8 7 6 15"/>`;
    return g;
  }
  let g = `<rect class="bm" x="${sx(grp[0])}" y="${top}" width="${sx(grp[grp.length - 1]) - sx(grp[0])}" height="4"/>`;
  grp.forEach((i, k) => {
    if (items[i].dur !== 1) return;
    const next = grp[k + 1];
    if (next !== undefined && items[next].dur === 1) {
      g += `<rect class="bm" x="${sx(i)}" y="${top + 6}" width="${sx(next) - sx(i)}" height="4"/>`;
    } else if (!(k > 0 && items[grp[k - 1]].dur === 1)) {
      const left = k === grp.length - 1;
      g += `<rect class="bm" x="${left ? sx(i) - 7 : sx(i)}" y="${top + 6}" width="7" height="4"/>`;
    }
  });
  return g;
}

/**
 * 1小節を1段として描く．
 * @param {object[]} items 小節内の音符・休符
 * @param {number} top 段の上端の y 座標
 * @param {function(number): string} keyOf items の添字 → 音符の識別子
 * @param {function(number): string} clsOf items の添字 → 判定のクラス名
 * @param {string} [label] 段の左上に書く見出し
 * @returns {string} SVG 要素の文字列
 */
function barSvg(items, top, keyOf, clsOf, label = '') {
  const y = top + LINE_Y;
  let g = `<line class="ln" x1="${LEFT}" x2="${SCORE_W - 4}" y1="${y}" y2="${y}"/>`;
  g += `<line class="bl" x1="${LEFT}" x2="${LEFT}" y1="${y - 12}" y2="${y + 12}"/><line class="bl" x1="${SCORE_W - 4}" x2="${SCORE_W - 4}" y1="${y - 12}" y2="${y + 12}"/>`;
  for (let b = 0; b < 4; b++) g += `<text class="bn" x="${posX(b * 4)}" y="${y + 22}">${b + 1}</text>`;
  if (label) g += `<text class="lb" x="${LEFT}" y="${top + 8}">${label}</text>`;
  for (const grp of beamGroups(items)) g += beamSvg(items, grp, y);
  items.forEach((it, i) => { g += it.rest ? restSvg(it, y) : noteSvg(it, y, keyOf(i), clsOf(i)); });
  return g;
}

/**
 * 複数の小節を1段1小節で縦に並べた譜面の SVG を作る．
 * @param {object[][]} bars 小節の配列
 * @param {object} [o] 描画の指定
 * @param {function(number, number): string} [o.keyOf] (小節, 添字) → 音符の識別子
 * @param {function(number, number): string} [o.clsOf] (小節, 添字) → 判定のクラス名
 * @param {function(number): string} [o.labelOf] 小節 → 段の見出し
 * @param {boolean} [o.cursor] 現在位置の縦線を入れるなら true
 * @returns {string} SVG の文字列
 */
export function scoreSvg(bars, o = {}) {
  const keyOf = o.keyOf || ((b, i) => `${b}-${i}`);
  const clsOf = o.clsOf || (() => '');
  const labelOf = o.labelOf || (() => '');
  let g = `<svg class="score" viewBox="0 0 ${SCORE_W} ${bars.length * ROW_H}" role="img" aria-label="リズム譜">`;
  bars.forEach((items, b) => {
    g += barSvg(items, b * ROW_H, i => keyOf(b, i), i => clsOf(b, i), labelOf(b));
  });
  if (o.cursor) g += `<line class="cur" x1="0" x2="0" y1="0" y2="0" style="display:none"/>`;
  return g + '</svg>';
}

/**
 * 段 row の位置 pos にカーソルを置くための座標．
 * @param {number} row 段の番号
 * @param {number} pos 小節内の位置（16分単位，小数可）
 * @returns {{x:number, y1:number, y2:number}} 縦線の座標
 */
export function cursorAt(row, pos) {
  const y = row * ROW_H + LINE_Y;
  return { x: posX(pos) - 3, y1: y - STEM - 4, y2: y + 12 };
}
