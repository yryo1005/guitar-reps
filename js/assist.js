/**
 * 初心者サポート：幹音のみの出題，目印の音，回答後の解説（同じ音の位置と目印からの度数），プリセット．
 * 音名当て（note）と位置探し（find）から使う．
 */
import { IV, OPEN, midi, pcOf, ivBetween } from './music.js';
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
  first: { name: 'はじめて', v: { min: 0, max: 5, naturalOnly: true, landmark: 'c', openLabels: true } },
  used: { name: '慣れてきた', v: { min: 0, max: 12, naturalOnly: true, landmark: 'none', openLabels: false } },
  all: { name: '全部', v: { min: 0, max: 12, naturalOnly: false, landmark: 'none', openLabels: false } }
};

/**
 * 現在の設定に一致するプリセットを返す．
 * @returns {string|null} プリセットのキー（一致しなければ null）
 */
export function currentPreset() {
  const s = S();
  for (const k in PRESETS) {
    if (Object.entries(PRESETS[k].v).every(([key, v]) => s[key] === v)) return k;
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

/**
 * 回答後の解説文を作る（同じ音の近い位置と，近くの目印から見た度数）．
 * @param {number} s 正解の弦
 * @param {number} f 正解のフレット
 * @returns {string} 解説文（解説 OFF や該当なしなら空文字）
 */
export function explainText(s, f) {
  if (!S().explain) return '';
  const pc = pcOf(s, f);
  const m = midi(s, f);
  const lines = [];
  const same = samePitchPositions(s, f).slice(0, 2);
  if (same.length) {
    lines.push('同じ音：' + same.map(p => `${p.s}弦${fretLabel(p.f)}（${octaveText(m, midi(p.s, p.f))}）`).join('，'));
  }
  const lm = positionsOf(landmarkPcs()).filter(p => p.pc !== pc).sort((a, b) => dist(a, { s, f }) - dist(b, { s, f }))[0];
  if (lm) {
    const iv = ivBetween(midi(lm.s, lm.f), m);
    lines.push(`近くの ${noteShort(lm.pc)}（${lm.s}弦${fretLabel(lm.f)}）から数えて ${IV[iv].ja}（${IV[iv].k}・半音${iv}つ上）`);
  }
  return lines.join('\n');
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
  return parts.join('・');
}
