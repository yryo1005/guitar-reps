/**
 * リズム譜：ランダムな譜面の生成と，1本線のリズム譜の SVG 描画．
 * 位置と長さは 16分音符を 1 とする単位（1小節＝16）で扱う．
 */

/** 難しさの表示名． */
export const LEVELS = { 1: '初級', 2: '中級', 3: '上級' };

/**
 * リズムの型．len は長さ（16分単位），items は型の中の音符・休符（pos は型の先頭からの位置），
 * lv はこの型が出る最低の難しさ，w は選ばれやすさ．
 * tie は次の音符とタイでつながる音符，cont はタイで前の音符から続く音符（叩かずに押し続ける）．
 * tup は3連符（3），tq は4分音符の3連符（連桁でつながず括弧で示す）．
 * @type {Object<string, {len:number, lv:number, w:number, items:{pos:number, dur:number, rest?:boolean, dot?:boolean, tie?:boolean, cont?:boolean}[]}>}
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
  ssss: { len: 4, lv: 2, w: 1.5, items: [{ pos: 0, dur: 1 }, { pos: 1, dur: 1 }, { pos: 2, dur: 1 }, { pos: 3, dur: 1 }] },
  ess: { len: 4, lv: 2, w: 1.5, items: [{ pos: 0, dur: 2 }, { pos: 2, dur: 1 }, { pos: 3, dur: 1 }] },
  t8: { len: 4, lv: 2, w: 1.5, items: [0, 1, 2].map(k => ({ pos: k * 4 / 3, dur: 4 / 3, tup: 3 })) },
  tq: { len: 8, lv: 3, w: 1, items: [0, 1, 2].map(k => ({ pos: k * 8 / 3, dur: 8 / 3, tup: 3, tq: true })) },
  rsss: { len: 4, lv: 3, w: 1, items: [{ pos: 0, dur: 1, rest: true }, { pos: 1, dur: 1 }, { pos: 2, dur: 1 }, { pos: 3, dur: 1 }] },
  esr: { len: 4, lv: 3, w: 1, items: [{ pos: 0, dur: 2 }, { pos: 2, dur: 1 }, { pos: 3, dur: 1, rest: true }] },
  rses: { len: 4, lv: 3, w: 1, items: [{ pos: 0, dur: 1, rest: true }, { pos: 1, dur: 2 }, { pos: 3, dur: 1 }] },
  sse: { len: 4, lv: 3, w: 2, items: [{ pos: 0, dur: 1 }, { pos: 1, dur: 1 }, { pos: 2, dur: 2 }] },
  des: { len: 4, lv: 3, w: 1.5, items: [{ pos: 0, dur: 3, dot: true }, { pos: 3, dur: 1 }] },
  ses: { len: 4, lv: 3, w: 1, items: [{ pos: 0, dur: 1 }, { pos: 1, dur: 2 }, { pos: 3, dur: 1 }] },
  qte: { len: 8, lv: 2, w: 1.5, items: [{ pos: 0, dur: 4, tie: true }, { pos: 4, dur: 2, cont: true }, { pos: 6, dur: 2 }] },
  ete: { len: 8, lv: 2, w: 1.5, items: [{ pos: 0, dur: 2 }, { pos: 2, dur: 2, tie: true }, { pos: 4, dur: 2, cont: true }, { pos: 6, dur: 2 }] },
  qts: { len: 8, lv: 3, w: 1, items: [{ pos: 0, dur: 4, tie: true }, { pos: 4, dur: 1, cont: true }, { pos: 5, dur: 1 }, { pos: 6, dur: 2 }] },
  ets: { len: 8, lv: 3, w: 1, items: [{ pos: 0, dur: 2 }, { pos: 2, dur: 2, tie: true }, { pos: 4, dur: 1, cont: true }, { pos: 5, dur: 1 }, { pos: 6, dur: 2 }] }
};

/** 上級で，小節線をまたぐタイを付ける確率（付けられる小節の組ごと）． */
const BAR_TIE_P = 0.35;
/** 中級以上で，連桁でつなぐまとまりを旗で書く確率（まとまりごと）． */
const FLAG_P = 0.3;
/** 位置の比較の許容誤差（3連符の位置は小数になるため）． */
const EPS = 1e-6;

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
    if (tapCount(items) >= 2) return items;
  }
}

/**
 * 小節の中で叩く音符（休符とタイで続く音符を除く）の数．
 * @param {object[]} items 小節内の音符・休符
 * @returns {number} 叩く音符の数
 */
function tapCount(items) {
  return items.filter(it => !it.rest && !it.cont).length;
}

/**
 * 小節線をまたぐタイを付ける．前の小節の最後が小節の終わりまで伸びる音符で，
 * 次の小節の最初が1拍目の音符のとき，確率 p でつなぐ（次の小節に叩く音符が2つ以上残る場合だけ）．
 * @param {object[][]} bars 小節の配列（書き換える）
 * @param {number} p つなぐ確率
 * @param {function(): number} rnd 乱数関数
 * @returns {void}
 */
function addBarTies(bars, p, rnd) {
  for (let b = 0; b + 1 < bars.length; b++) {
    const last = bars[b][bars[b].length - 1];
    const first = bars[b + 1][0];
    if (last.rest || Math.abs(last.pos + last.dur - 16) > EPS || first.rest || first.cont || first.pos !== 0) continue;
    if (tapCount(bars[b + 1]) < 3 || rnd() >= p) continue;
    last.tie = true;
    first.cont = true;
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
  const bars = Array.from({ length: nBars }, () => generateBar(level, rnd));
  if (level >= 3) addBarTies(bars, BAR_TIE_P, rnd);
  if (level >= 2) randomFlags(bars, FLAG_P, rnd);
  return bars;
}

/**
 * 連桁でつなぐまとまりを，確率 p で連桁を使わずに旗で書くようにする（3連符は除く）．
 * 旗で書く音符には flag を付ける．
 * @param {object[][]} bars 小節の配列（書き換える）
 * @param {number} p 旗で書く確率
 * @param {function(): number} rnd 乱数関数
 * @returns {void}
 */
function randomFlags(bars, p, rnd) {
  for (const items of bars) {
    for (const grp of beamGroups(items)) {
      if (grp.length < 2 || grp.some(i => items[i].tup) || rnd() >= p) continue;
      for (const i of grp) items[i].flag = true;
    }
  }
}

/* ================= 描画 ================= */

/** 譜面の幅，1段の高さ，線の位置（段の上端から），符幹の長さ． */
export const SCORE_W = 340;
export const ROW_H = 72;
const LINE_Y = 44;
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
      if (it.rest || it.tq || it.dur >= 4 || it.pos < b * 4 - EPS || it.pos + it.dur > b * 4 + 4 + EPS) return;
      if (it.flag) groups.push([i]);
      else g.push(i);
    });
    if (g.length) groups.push(g);
  }
  return groups;
}

/**
 * 3連符の「3」を描く．8分の3連符は連桁の上に数字を，4分の3連符は括弧と数字を描く．
 * @param {object[]} items 小節内の音符・休符
 * @param {number} y 線の y 座標
 * @returns {string} SVG 要素の文字列
 */
function tupletSvg(items, y) {
  let g = '';
  const top = y - STEM;
  items.forEach((it, i) => {
    const span = it.tq ? 8 : 4;
    if (!it.tup || Math.abs(it.pos / span - Math.round(it.pos / span)) > EPS) return;   // 3連符のまとまりの先頭だけ
    const grp = [i, i + 1, i + 2].filter(k => items[k] && items[k].tup && !!items[k].tq === !!it.tq);
    const x0 = posX(items[grp[0]].pos) + 4.8;
    const x1 = posX(items[grp[grp.length - 1]].pos) + 4.8;
    const mx = (x0 + x1) / 2;
    if (it.tq) g += `<path class="tb" d="M${x0} ${top - 2} V${top - 6} H${mx - 6} M${mx + 6} ${top - 6} H${x1} V${top - 2}"/>`;
    g += `<text class="tn" x="${mx}" y="${top - (it.tq ? 3 : 4)}">3</text>`;
  });
  return g;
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
  let g = `<circle class="rsd" cx="${x - 2}" cy="${y - 5}" r="2.2"/><path class="rs" d="M${x - 2} ${y - 3.5} q3 1 5 -3 l-4 13"/>`;
  if (it.dur === 1) g += `<circle class="rsd" cx="${x - 4}" cy="${y + 1}" r="2.2"/><path class="rs" d="M${x - 4} ${y + 2.5} q3 1 5 -3"/>`;
  return g;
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
 * タイの弧を描く（符頭の下に，下向きに膨らむ弧）．小節線をまたぐタイは段の端まで（または端から）描く．
 * @param {object[]} items 小節内の音符・休符
 * @param {number} y 線の y 座標
 * @returns {string} SVG 要素の文字列
 */
function tieSvg(items, y) {
  const arc = (x0, x1) => `<path class="tie" d="M${x0} ${y + 6} Q${(x0 + x1) / 2} ${y + 14} ${x1} ${y + 6}"/>`;
  let g = '';
  items.forEach((it, i) => {
    if (it.cont && (i === 0 || !items[i - 1].tie)) g += arc(LEFT + 2, posX(it.pos) - 4);
    if (!it.tie) return;
    const next = items[i + 1];
    g += next ? arc(posX(it.pos) + 4, posX(next.pos) - 4) : arc(posX(it.pos) + 4, SCORE_W - 6);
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
  g += tieSvg(items, y);
  g += tupletSvg(items, y);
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
