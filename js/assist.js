/**
 * 初心者サポート：幹音のみの出題，目印の音，回答後の解説（同じ音の位置と目印からの度数），プリセット．
 * 音名当て（note）と位置探し（find）から使う．
 */
import { IV, OPEN, CHORD_TYPES, CHORD_FEEL, CHORD_ROOT, midi, pcOf, ivBetween } from './music.js';
import { S } from './store.js';
import { fretLabel, noteShort } from './ui.js';

/** 幹音（♯・♭の付かない音）のピッチクラス． */
export const NATURAL = [0, 2, 4, 5, 7, 9, 11];

/** 目印の選択肢 → 目印にするピッチクラス． */
export const LANDMARKS = {
  none: { name: 'なし', pcs: [] },
  c: { name: 'C', pcs: [0] },
  ceg: { name: 'C・E・G', pcs: [0, 4, 7] },
  natural: { name: '幹音', pcs: NATURAL }
};

/** 初心者サポートのプリセット（設定に上書きする値）． */
export const PRESETS = {
  first: { name: 'はじめて', v: { min: 0, max: 7, strings: [5, 6], naturalOnly: true, landmark: 'c', openLabels: true, stepGuide: true, chordTypes: 'basic', chordHint: true, scaleNames: true } },
  used: { name: '慣れてきた', v: { min: 0, max: 12, strings: [1, 2, 3, 4, 5, 6], naturalOnly: true, landmark: 'none', openLabels: false, stepGuide: false, chordTypes: 'seventh', chordHint: false, scaleNames: false } },
  all: { name: '全部', v: { min: 0, max: 12, strings: [1, 2, 3, 4, 5, 6], naturalOnly: false, landmark: 'none', openLabels: false, stepGuide: false, chordTypes: 'all', chordHint: false, scaleNames: false } }
};

/**
 * 設定に一致するプリセットを返す．keys を指定したときは，その項目だけを比べる．
 * @param {object} [s] 比べる設定（省略時は S()）
 * @param {string[]|null} [keys] 比べる項目名（省略時はプリセットのすべての項目）
 * @returns {string|null} プリセットのキー（一致しなければ null）
 */
export function currentPreset(s = S(), keys = null) {
  for (const k in PRESETS) {
    const entries = Object.entries(PRESETS[k].v).filter(([key]) => !keys || keys.includes(key));
    if (entries.every(([key, v]) => JSON.stringify(s[key]) === JSON.stringify(v))) return k;
  }
  return null;
}

/**
 * 出題してよい音か（幹音のみの設定を反映）．
 * @param {number} pc ピッチクラス
 * @returns {boolean} 出題可能なら true
 */
export function allowedPc(pc) {
  return !S().naturalOnly || NATURAL.includes(pc);
}

/**
 * 幹音のみの設定なら，ピッチクラスが幹音の要素だけに絞る（絞ると空になる場合は絞らない）．
 * @template T
 * @param {T[]} list 候補
 * @param {function(T): number} [pcOf] 要素 → ピッチクラス（省略時は要素そのもの）
 * @returns {T[]} 絞った候補
 */
export function naturalOnly(list, pcOf = x => x) {
  if (!S().naturalOnly) return list;
  const out = list.filter(x => NATURAL.includes(((pcOf(x) % 12) + 12) % 12));
  return out.length ? out : list;
}

/**
 * 音名当てで出題してよい位置か．幹音のみの設定に加え，ヒントで答えが見えている位置
 * （目印と同じ音名，開放弦の音名を表示しているときの開放弦）を除く．
 * @param {number} s 弦番号
 * @param {number} f フレット番号
 * @returns {boolean} 出題可能なら true
 */
export function askablePosition(s, f) {
  const pc = pcOf(s, f);
  if (!allowedPc(pc) || landmarkPcs().includes(pc)) return false;
  return !(S().openLabels && f === 0);
}

/**
 * 位置探しで出題してよい「弦と音名」の組か．幹音のみの設定に加え，目印と同じ音名と，
 * 開放弦の音名を表示しているときのその弦の開放弦の音名を除く．
 * @param {number} s 弦番号
 * @param {number} pc ピッチクラス
 * @returns {boolean} 出題可能なら true
 */
export function askableOnString(s, pc) {
  if (!allowedPc(pc) || landmarkPcs().includes(pc)) return false;
  return !(S().openLabels && pc === OPEN[s] % 12);
}

/**
 * 回答ボタンに並べる音（幹音のみなら7音，そうでなければ12音）．
 * @returns {number[]} ピッチクラスの配列
 */
export function answerPcs() {
  return S().naturalOnly ? NATURAL : [...Array(12).keys()];
}

/**
 * 目印にするピッチクラス．
 * @returns {number[]} ピッチクラスの配列
 */
function landmarkPcs() {
  return (LANDMARKS[S().landmark] || LANDMARKS.none).pcs;
}

/**
 * 設定範囲内で，指定のピッチクラスを持つ位置をすべて列挙する．
 * @param {number[]} pcs 対象のピッチクラス
 * @returns {{s:number, f:number, pc:number}[]} 位置の配列
 */
function positionsOf(pcs) {
  const out = [];
  for (const s of S().strings) {
    for (let f = S().min; f <= S().max; f++) {
      const pc = pcOf(s, f);
      if (pcs.includes(pc)) out.push({ s, f, pc });
    }
  }
  return out;
}

/**
 * 目印のマークを作る．
 * @param {{s:number, f:number}|null} skipPos 目印を置かない位置（出題中の位置）
 * @param {number|null} skipPc 目印にしない音（位置探しで答えが見えないようにする）
 * @returns {object[]} 指板のマークの配列
 */
export function landmarkMarks(skipPos = null, skipPc = null) {
  return positionsOf(landmarkPcs())
    .filter(p => p.pc !== skipPc && !(skipPos && p.s === skipPos.s && p.f === skipPos.f))
    .map(p => ({ s: p.s, f: p.f, cls: 'land', small: true, label: noteShort(p.pc) }));
}

/**
 * 2つの位置の近さ（フレット差と弦差の重み付き和）．
 * @param {{s:number,f:number}} a 位置
 * @param {{s:number,f:number}} b 位置
 * @returns {number} 距離（小さいほど近い）
 */
function dist(a, b) {
  return Math.abs(a.f - b.f) + Math.abs(a.s - b.s) * 0.8;
}

/**
 * 同じ音名の別の位置を，近い順に返す．
 * @param {number} s 基準の弦
 * @param {number} f 基準のフレット
 * @returns {{s:number, f:number, pc:number}[]} 位置の配列
 */
function samePitchPositions(s, f) {
  const pc = pcOf(s, f);
  return positionsOf([pc]).filter(p => !(p.s === s && p.f === f)).sort((a, b) => dist(a, { s, f }) - dist(b, { s, f }));
}

/**
 * 回答後に表示する「同じ音の位置」のマーク．
 * @param {number} s 正解の弦
 * @param {number} f 正解のフレット
 * @returns {object[]} 指板のマークの配列
 */
export function samePitchMarks(s, f) {
  if (!S().explain) return [];
  return samePitchPositions(s, f).map(p => ({ s: p.s, f: p.f, cls: 'oct', label: noteShort(p.pc) }));
}

/**
 * 2つの位置の高さの関係を文章にする．
 * @param {number} m0 基準の MIDI ノート番号
 * @param {number} m1 対象の MIDI ノート番号
 * @returns {string} '1オクターブ上' や '同じ高さ'
 */
function octaveText(m0, m1) {
  const d = (m1 - m0) / 12;
  if (d === 0) return '同じ高さ';
  const n = Math.abs(d) === 1 ? '1' : String(Math.abs(d));
  return `${n}オクターブ${d > 0 ? '上' : '下'}`;
}

/** 同じ弦の上で道のりの出発点を探すフレットの上限（表示範囲外の候補にも使う）． */
const MAX_FRET = 15;

/**
 * 道のりの出発点の候補（正解と同じ弦の上の目印と，開放弦の音名を表示しているときの開放弦）を列挙する．
 * @param {number} s 正解の弦
 * @param {number} f 正解のフレット
 * @returns {{f:number, pc:number, kind:string, inRange:boolean}[]} 候補の配列（kind は 'land' か 'open'）
 */
function routeStarts(s, f) {
  const pc = pcOf(s, f);
  const lpcs = landmarkPcs();
  const out = [];
  for (let g = 0; g <= MAX_FRET; g++) {
    const gpc = pcOf(s, g);
    if (gpc === pc || g === f) continue;
    const inRange = g >= S().min && g <= S().max;
    if (lpcs.includes(gpc)) out.push({ f: g, pc: gpc, kind: 'land', inRange });
    else if (g === 0 && S().openLabels && NATURAL.includes(gpc)) out.push({ f: 0, pc: gpc, kind: 'open', inRange: true });
  }
  return out;
}

/**
 * 正解と同じ弦の上で，出発点から正解まで幹音をたどる道のりを求める．
 * 表示範囲内の出発点を優先し，その中で正解に近いものを選ぶ．
 * @param {number} s 正解の弦
 * @param {number} f 正解のフレット
 * @returns {{s:number, from:object, frets:number[], dir:number, pcs:number[], steps:number[], naturals:number}|null}
 *   出発点と，道のりの各音のフレット（出発点を含む）と stepPath() 相当の値（候補が無ければ null）
 */
export function routeOnString(s, f) {
  const cands = routeStarts(s, f);
  if (!cands.length) return null;
  cands.sort((a, b) => (b.inRange - a.inRange) || (Math.abs(a.f - f) - Math.abs(b.f - f)) || (a.f - b.f));
  const from = cands[0];
  const path = stepPath(from.pc, pcOf(s, f), f > from.f ? 1 : -1);
  const frets = [from.f];
  path.steps.forEach(d => frets.push(frets[frets.length - 1] + d * path.dir));
  return { s, from, frets, ...path };
}

/**
 * 目印の音から正解の音まで，幹音を1つずつたどった道のりを求める．
 * 向きを指定しなければ上と下のうち近いほうへたどり，正解が♯・♭の音なら最後に半音（1フレット）進む．
 * @param {number} fromPc 出発する音（目印．幹音）
 * @param {number} toPc 正解の音
 * @param {number} [forceDir] 進む向き（+1 上／-1 下．省略時は近いほう）
 * @returns {{dir:number, pcs:number[], steps:number[], naturals:number}} 進む向き（+1 上／-1 下），
 *   たどる音（出発点を含む），各区間のフレット数，たどった幹音の区間数
 */
export function stepPath(fromPc, toPc, forceDir = 0) {
  const up = ivBetween(fromPc, toPc);
  const dir = forceDir || (up <= 12 - up ? 1 : -1);
  let remain = dir > 0 ? up : 12 - up;
  const pcs = [fromPc];
  const steps = [];
  let cur = fromPc;
  for (;;) {
    const i = NATURAL.indexOf(cur);
    const next = NATURAL[(i + dir + NATURAL.length) % NATURAL.length];
    const d = dir > 0 ? ivBetween(cur, next) : ivBetween(next, cur);
    if (d > remain) break;
    pcs.push(next);
    steps.push(d);
    remain -= d;
    cur = next;
  }
  const naturals = steps.length;
  if (remain > 0) { pcs.push(toPc); steps.push(remain); }
  return { dir, pcs, steps, naturals };
}

/**
 * 回答後の道のり（距離ガイドの色付けと指板の印に使う）．
 * @param {number} s 正解の弦
 * @param {number} f 正解のフレット
 * @returns {object|null} routeOnString() の戻り値（解説 OFF・出発点なしなら null）
 */
export function explainPath(s, f) {
  if (!S().explain) return null;
  return routeOnString(s, f);
}

/**
 * 道のりの出発点と途中の音に付ける指板の印（表示範囲外の位置は除く）．
 * @param {object|null} route routeOnString() の戻り値
 * @returns {object[]} 指板のマークの配列（正解の位置は含まない）
 */
export function routeMarks(route) {
  if (!route) return [];
  const out = [];
  route.frets.slice(0, -1).forEach((f, i) => {
    if (f < S().min || f > S().max) return;
    const start = i === 0;
    out.push({ s: route.s, f, cls: start ? 'route start' : 'route', small: true, label: noteShort(route.pcs[i]) });
  });
  return out;
}

/**
 * 道のりの解説文（1行）を作る．
 * @param {object} route routeOnString() の戻り値
 * @returns {string} 例：'同じ弦の C（3F）から完全4度上：C→D→E→F（2＋2＋1＝5フレット上）'
 */
function routeText(route) {
  const total = route.steps.reduce((a, b) => a + b, 0);
  const updown = route.dir > 0 ? '上' : '下';
  const word = IV[total % 12].ja + updown;
  const names = route.pcs.map(noteShort).join('→');
  const sum = route.steps.length > 1 ? `${route.steps.join('＋')}＝${total}` : String(total);
  const where = route.from.kind === 'open' ? '開放弦' : fretLabel(route.from.f) + (route.from.inRange ? '' : '，表示範囲外');
  return `同じ弦の ${noteShort(route.from.pc)}（${where}）から${word}：${names}（${sum}フレット${updown}）`;
}

/**
 * 回答後の解説文を作る（同じ音の近い位置と，同じ弦の上の出発点からの度数と道のり）．
 * @param {number} s 正解の弦
 * @param {number} f 正解のフレット
 * @returns {string} 解説文（解説 OFF や該当なしなら空文字）
 */
export function explainText(s, f) {
  if (!S().explain) return '';
  const m = midi(s, f);
  const lines = [];
  const same = samePitchPositions(s, f).slice(0, 2);
  if (same.length) {
    lines.push('同じ音：' + same.map(p => `${p.s}弦${fretLabel(p.f)}（${octaveText(m, midi(p.s, p.f))}）`).join('，'));
  }
  const route = routeOnString(s, f);
  if (route) lines.push(routeText(route));
  return lines.join('\n');
}

/** 距離ガイドに並べる幹音（B→C の半音が途中に現れるよう，C から12音）． */
const GUIDE = [0, 2, 4, 5, 7, 9, 11, 0, 2, 4, 5, 7];

/**
 * 道のりを距離ガイド上の範囲（音のインデックス）に対応付ける．
 * @param {object|null} path stepPath() の戻り値
 * @returns {{lo:number, hi:number}|null} 色付けする音の範囲（対応できなければ null）
 */
function guideRange(path) {
  if (!path || !path.naturals) return null;
  const k = path.naturals;
  const start = path.pcs[0];
  if (path.dir > 0) {
    const i = GUIDE.findIndex((pc, j) => pc === start && j + k < GUIDE.length);
    return i < 0 ? null : { lo: i, hi: i + k };
  }
  for (let i = GUIDE.length - 1; i >= k; i--) if (GUIDE[i] === start) return { lo: i - k, hi: i };
  return null;
}

/**
 * 音の距離ガイド（幹音を横に並べ，隣どうしの間に弧と「全音・半音」とフレット数を書いた図）を作る．
 * @param {object|null} [path] 色付けする道のり（stepPath() の戻り値）
 * @returns {string} HTML 文字列（ガイド OFF なら空文字）
 */
export function stepGuide(path = null) {
  if (!S().stepGuide) return '';
  const W = 360, H = 66, pad = 14;
  const gap = (W - pad * 2) / (GUIDE.length - 1);
  const x = i => pad + i * gap;
  const hl = guideRange(path);
  const on = i => hl && i >= hl.lo && i <= hl.hi;
  let g = `<svg class="steps" viewBox="0 0 ${W} ${H}" role="img" aria-label="音の距離ガイド">`;
  GUIDE.forEach((pc, i) => {
    g += `<text class="sn${on(i) ? ' on' : ''}" x="${x(i)}" y="14">${noteShort(pc)}</text>`;
    if (i === GUIDE.length - 1) return;
    const d = ivBetween(pc, GUIDE[i + 1]);
    const x0 = x(i) + 4, x1 = x(i + 1) - 4, mx = (x0 + x1) / 2;
    const cls = (d === 1 ? 'half' : 'whole') + (on(i) && on(i + 1) ? ' on' : '');
    g += `<path class="arc ${cls}" d="M${x0} 22 Q${mx} 36 ${x1} 22"/>`;
    g += `<text class="sl ${cls}" x="${mx}" y="46">${d === 1 ? '半音' : '全音'}</text>`;
    g += `<text class="sf ${cls}" x="${mx}" y="59">${d}F</text>`;
  });
  return `<div class="stepwrap">${g}</svg></div>`;
}

/**
 * 現在有効な初心者サポートの内容を短い文にする（ラウンド履歴・ホームに表示）．
 * @returns {string} '幹音のみ・目印C' など（サポートなしなら空文字）
 */
export function assistLabel() {
  const s = S();
  const parts = [];
  if (s.naturalOnly) parts.push('幹音のみ');
  if (s.landmark && s.landmark !== 'none') parts.push('目印' + LANDMARKS[s.landmark].name);
  if (s.strings.length < 6) parts.push([...s.strings].sort((a, b) => b - a).join('・') + '弦');
  return parts.join('・');
}

/* ================= コードのサポート ================= */

/** 出題するコードの種類の選択肢（types が null ならすべて）． */
export const CHORD_SETS = {
  basic: { name: 'メジャー・マイナー', types: ['maj', 'm'] },
  seventh: { name: 'セブンスまで', types: ['maj', 'm', '7', 'M7', 'm7'] },
  all: { name: 'すべて', types: null }
};

/**
 * コードの種類の一覧を，設定「コードの種類」で絞り込む（1つも残らなければ元の一覧を返す）．
 * @param {string[]} types コードの種類（CHORD_TYPES のキー）の配列
 * @returns {string[]} 絞り込んだ配列
 */
export function allowedChordTypes(types) {
  const set = (CHORD_SETS[S().chordTypes] || CHORD_SETS.all).types;
  if (!set) return types;
  const out = types.filter(t => set.includes(t));
  return out.length ? out : types;
}

/**
 * コードのヒントを表示するか．
 * @returns {boolean} 表示するなら true
 */
export function chordHintOn() {
  return !!S().chordHint;
}

/**
 * コードの種類の作り方（度数とルートからの半音数）を文にする．
 * @param {string} type コードの種類
 * @param {boolean} [withDegrees] 度数も書くなら true（度数で答える問題では false にして答えを隠す）
 * @returns {string} 例：'マイナー＝R・♭3・5（ルートから 0・3・7 フレット）'
 */
export function chordFormula(type, withDegrees = true) {
  const t = CHORD_TYPES[type];
  const semis = t.tones.map(x => x[0]).join('・');
  if (!withDegrees) return `${t.ja}：ルートから ${semis} フレット上の音`;
  return `${t.ja}＝${t.tones.map(x => x[1]).join('・')}（ルートから ${semis} フレット）`;
}

/** 音名の文字（英語・ドレミ）と，その幹音のピッチクラス． */
const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const LETTERS_JA = ['ド', 'レ', 'ミ', 'ファ', 'ソ', 'ラ', 'シ'];
const ACC = { '-2': '♭♭', '-1': '♭', 0: '', 1: '♯', 2: '♯♯' };

/**
 * コードの構成音を，度数に合った文字で書く（例：Cm の短3度は D♯ ではなく E♭）．
 * @param {number} pc ルートのピッチクラス
 * @param {number} semi ルートからの半音数
 * @param {string} deg 度数の表記（'R'，'♭3'，'5' など）
 * @returns {string} 音名（設定がドレミならドレミ）
 */
export function spellTone(pc, semi, deg) {
  const num = deg === 'R' ? 1 : +deg.replace(/[♭♯]/g, '');
  const li = (LETTERS.indexOf(CHORD_ROOT[pc][0]) + num - 1) % 7;
  let acc = ((pc + semi) % 12 - NATURAL[li] + 12) % 12;
  if (acc > 6) acc -= 12;
  const name = S().naming === 'ja' ? LETTERS_JA[li] : LETTERS[li];
  return name + (ACC[acc] || '');
}

/**
 * コードの構成音を音名と度数で示す文を作る（回答後の解説）．
 * @param {number} pc ルートのピッチクラス
 * @param {string} type コードの種類
 * @param {string} name コード名
 * @returns {string} 例：'Cm の構成音：C・E♭・G（R・♭3・5）'（解説 OFF なら空文字）
 */
export function chordTonesText(pc, type, name) {
  if (!S().explain) return '';
  const t = CHORD_TYPES[type];
  const notes = t.tones.map(([semi, deg]) => spellTone(pc, semi, deg)).join('・');
  const feel = CHORD_FEEL[type] ? `\n聞こえ方：${CHORD_FEEL[type]}` : '';
  return `${name} の構成音：${notes}（${t.tones.map(x => x[1]).join('・')}）\n${chordFormula(type)}${feel}`;
}

/**
 * コードのモードで有効なサポートを短い文にする（ラウンド履歴に表示）．
 * @returns {string} 'メジャー・マイナーのみ・ヒント' など（サポートなしなら空文字）
 */
export function chordAssistLabel() {
  const s = S();
  const parts = [];
  if (s.chordTypes && s.chordTypes !== 'all') parts.push(CHORD_SETS[s.chordTypes].name + 'のみ');
  if (s.chordHint) parts.push('ヒント');
  return parts.join('・');
}
