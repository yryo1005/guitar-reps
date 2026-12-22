/**
 * 音楽理論の計算：ダイアトニック・コード，度数の表記，コード進行，12音の円．
 * ダイアトニック・コード，度数分析，円でスケールの各モードから使う．
 */
import { CHORD_TYPES, N_SHARP, N_FLAT } from './music.js';
import { S } from './store.js';
import { spellTone } from './assist.js';

/** メジャー・スケールの各音のルートからの半音数． */
export const MAJOR = [0, 2, 4, 5, 7, 9, 11];
/** ダイアトニック・トライアドとセブンスの種類（I〜VII）． */
export const TRIADS = ['maj', 'm', 'm', 'maj', 'maj', 'm', 'dim'];
export const SEVENTHS = ['M7', 'm7', 'm7', 'M7', '7', 'm7', 'm7b5'];
/** ローマ数字． */
export const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
/** 出題するキー（メジャー）．調号の少ない9つ． */
export const KEYS = [0, 7, 2, 9, 4, 5, 10, 3, 8];
/** ♭系のキー（音名を♭で書く）． */
const FLAT_KEYS = [5, 10, 3, 8, 1, 6];

/** トライアドの覚え方（動画の「めままめ・めまでぃみ」）． */
export const TRIAD_MNEMONIC = 'めままめ・めまでぃみ（I・IIm・IIIm・IV｜V・VIm・VIIdim）';
/** セブンスの並び． */
export const SEVENTH_MNEMONIC = 'M7・m7・m7・M7｜7・m7・m7♭5（IM7・IIm7・IIIm7・IVM7｜V7・VIm7・VIIm7♭5）';

/**
 * ダイアトニック・コードの種類．
 * @param {number} deg 度数（0〜6）
 * @param {boolean} seventh セブンスなら true
 * @returns {string} CHORD_TYPES のキー
 */
export function diatonicType(deg, seventh) {
  return (seventh ? SEVENTHS : TRIADS)[deg];
}

/**
 * キーの中の度数のルート音名（度数に合った文字で書く）．
 * @param {number} key キーのピッチクラス
 * @param {number} deg 度数（0〜6）
 * @returns {string} 音名
 */
export function degreeRoot(key, deg) {
  return spellTone(key, MAJOR[deg], String(deg + 1));
}

/**
 * コード名を作る（ルートの音名＋種類の記号）．
 * @param {string} root ルートの音名
 * @param {string} type CHORD_TYPES のキー
 * @returns {string} コード名
 */
export function nameWith(root, type) {
  return root + CHORD_TYPES[type].sym;
}

/**
 * キーの中の度数のダイアトニック・コード名．
 * @param {number} key キーのピッチクラス
 * @param {number} deg 度数（0〜6）
 * @param {boolean} seventh セブンスなら true
 * @returns {string} コード名（例：キー G・3度・トライアド → 'Bm'）
 */
export function diatonicName(key, deg, seventh) {
  return nameWith(degreeRoot(key, deg), diatonicType(deg, seventh));
}

/**
 * 度数の表記（ローマ数字＋種類）．
 * @param {number} deg 度数（0〜6）
 * @param {boolean} seventh セブンスなら true
 * @returns {string} 'IIm' や 'V7'
 */
export function romanLabel(deg, seventh) {
  const t = diatonicType(deg, seventh);
  return ROMAN[deg] + (t === 'maj' ? '' : CHORD_TYPES[t].sym);
}

/**
 * キーの名前．
 * @param {number} key キーのピッチクラス
 * @returns {string} 'キー B♭' など
 */
export function keyName(key) {
  return 'キー ' + degreeRoot(key, 0);
}

/**
 * セブンス・コードの7度の見つけ方（動画の「ルートの下のスケール音が半音下なら M7，全音下なら ♭7」）．
 * @param {number} key キーのピッチクラス
 * @param {number} deg 度数（0〜6）
 * @returns {string} 例：'Am7：ルートの下のスケール音 G は全音下 → ♭7．マイナー・トライアド＋♭7'
 */
export function seventhRule(key, deg) {
  const below = (deg + 6) % 7;
  const gap = (MAJOR[deg] - MAJOR[below] + 12) % 12;
  const tri = CHORD_TYPES[TRIADS[deg]].ja;
  const sev = gap === 1 ? 'M7（メジャー・セブンス）' : '♭7';
  return `${diatonicName(key, deg, true)}：ルートの下のスケール音 ${degreeRoot(key, below)} は${gap === 1 ? '半音' : '全音'}下 → ${sev}．${tri}・トライアド＋${gap === 1 ? 'M7' : '♭7'}`;
}

/**
 * キーのダイアトニック・コードの一覧の文．
 * @param {number} key キーのピッチクラス
 * @param {boolean} seventh セブンスなら true
 * @returns {string} 'キー G：G・Am・Bm・C｜D・Em・F♯dim' など
 */
export function diatonicList(key, seventh) {
  const names = [0, 1, 2, 3, 4, 5, 6].map(d => diatonicName(key, d, seventh));
  return `${keyName(key)}：${names.slice(0, 4).join('・')}｜${names.slice(4).join('・')}`;
}

/**
 * コードを鳴らすための MIDI ノート番号（ルートを C3〜B3 に置いた基本形）．
 * @param {number} key キーのピッチクラス
 * @param {number} deg 度数（0〜6）
 * @param {boolean} seventh セブンスなら true
 * @returns {number[]} MIDI ノート番号（低い順）
 */
export function chordMidis(key, deg, seventh) {
  const root = 48 + (key + MAJOR[deg]) % 12;
  return CHORD_TYPES[diatonicType(deg, seventh)].tones.map(([semi]) => root + semi);
}

/** 度数分析で出題するコード進行（deg は 0 始まりの度数）． */
export const PROGRESSIONS = [
  { name: 'スリーコード', degs: [0, 3, 4, 0], seventh: false },
  { name: '小室進行', degs: [5, 3, 4, 0], seventh: false },
  { name: '50年代進行', degs: [0, 5, 3, 4], seventh: false },
  { name: 'カノン進行', degs: [0, 4, 5, 2, 3, 0, 3, 4], seventh: false },
  { name: 'ツーファイブワン', degs: [1, 4, 0], seventh: true },
  { name: '枯葉（前半）', degs: [1, 4, 0, 3], seventh: true },
  { name: '王道進行', degs: [3, 4, 2, 5], seventh: true },
  { name: 'イチロクニーゴー', degs: [0, 5, 1, 4], seventh: true },
  { name: '逆循環', degs: [1, 4, 2, 5], seventh: true }
];

/* ================= 12音の円 ================= */

/** 円で出題するスケール（steps はルートからの半音数）． */
export const CIRCLE_SCALES = {
  major: { name: 'メジャー・スケール', steps: [0, 2, 4, 5, 7, 9, 11] },
  minor: { name: 'ナチュラル・マイナー・スケール', steps: [0, 2, 3, 5, 7, 8, 10] },
  majPenta: { name: 'メジャー・ペンタトニック', steps: [0, 2, 4, 7, 9] },
  minPenta: { name: 'マイナー・ペンタトニック', steps: [0, 3, 5, 7, 10] }
};

/**
 * 円に書く音名（♭系のキーでは♭で書く．ドレミ表記の設定ではドレミ）．
 * @param {number} pc ピッチクラス
 * @param {boolean} flat ♭で書くなら true
 * @returns {string} 音名
 */
export function circleLabel(pc, flat) {
  if (S().naming === 'ja') return ['ド', 'ド♯', 'レ', 'レ♯', 'ミ', 'ファ', 'ファ♯', 'ソ', 'ソ♯', 'ラ', 'ラ♯', 'シ'][pc];
  return (flat ? N_FLAT : N_SHARP)[pc];
}

/**
 * ♭系のスケールか（メジャーの主音，またはマイナーの平行調の主音が♭系）．
 * @param {number} root ルートのピッチクラス
 * @param {string} type CIRCLE_SCALES のキー
 * @returns {boolean} ♭で書くなら true
 */
export function usesFlats(root, type) {
  const major = type === 'minor' || type === 'minPenta' ? (root + 3) % 12 : root;
  return FLAT_KEYS.includes(major);
}

/**
 * 円の上の位置（C を真上にして時計回り）．
 * @param {number} pc ピッチクラス
 * @param {number} r 半径
 * @param {number} c 中心座標
 * @returns {{x:number, y:number}} 座標
 */
export function circlePos(pc, r, c) {
  const a = (pc / 12) * Math.PI * 2 - Math.PI / 2;
  return { x: c + r * Math.cos(a), y: c + r * Math.sin(a) };
}

/**
 * 音を5度ずつの順に並べる（一筆書きの順）．
 * @param {number[]} pcs ピッチクラスの配列
 * @returns {number[]} 5度順に並べた配列
 */
export function fifthsOrder(pcs) {
  const set = new Set(pcs);
  let start = pcs.find(p => !set.has((p + 5) % 12));
  if (start === undefined) start = pcs[0];
  const out = [];
  for (let p = start, i = 0; i < 12 && set.has(p); i++, p = (p + 7) % 12) out.push(p);
  return out;
}
