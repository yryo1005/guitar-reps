/**
 * 指板モード：音名当て（note）と位置探し（find）．
 * 各モードは quiz.js の出題エンジンが呼び出すインターフェースを実装する．
 */
import { midi, pcOf } from '../music.js';
import { S, state } from '../store.js';
import { pluck } from '../audio.js';
import { wpick } from '../pick.js';
import { fretLabel, noteName, noteShort, noteButton } from '../ui.js';

/**
 * 設定範囲内の全ポジションを列挙する．
 * @returns {{s:number, f:number}[]} 弦とフレットの組の配列
 */
export function positions() {
  const out = [];
  for (const s of S().strings) for (let f = S().min; f <= S().max; f++) out.push({ s, f });
  return out;
}

/**
 * 12音の回答ボタン（択一）の HTML を作る．
 * @param {number} answerPc 正解のピッチクラス
 * @param {object|null} fb フィードバック（回答後のみ）
 * @returns {string} HTML 文字列
 */
export function noteButtons(answerPc, fb) {
  let h = '<div class="grid4">';
  for (let pc = 0; pc < 12; pc++) {
    let cls = '';
    if (fb && pc === answerPc) cls = 'ok';
    else if (fb && pc === fb.val) cls = 'ng';
    h += `<button class="ans ${cls}" data-v="${pc}" ${fb ? 'disabled' : ''}>${noteButton(pc)}</button>`;
  }
  return h + '</div>';
}

/** 音名当て：マークされた位置の音名を12択で答える． */
export const note = {
  id: 'note', cat: 'fret', name: '音名当て', ic: '🎯', desc: 'マークされた位置の音名を12択で答える',

  /**
   * 問題を作る．
   * @param {string|null} lastKey 直前の出題キー
   * @returns {{key:string, s:number, f:number, pc:number}} 問題
   */
  gen(lastKey) {
    const p = wpick(positions(), p => p.s + '-' + p.f, state.stats.note, lastKey);
    return { key: p.s + '-' + p.f, s: p.s, f: p.f, pc: pcOf(p.s, p.f) };
  },

  /**
   * 画面の内容を作る．
   * @param {object} q 問題
   * @param {object|null} fb フィードバック
   * @returns {{prompt:string, board:object, body:string}} 画面の構成要素
   */
  view(q, fb) {
    const cls = fb ? (fb.ok ? 'ok' : 'ng') : 'target';
    return {
      prompt: 'この位置の音名は？',
      board: { marks: [{ s: q.s, f: q.f, cls, label: fb ? noteShort(q.pc) : '?' }] },
      body: noteButtons(q.pc, fb)
    };
  },

  /**
   * 回答を判定する．
   * @param {object} q 問題
   * @param {string} v 押されたボタンの値（ピッチクラス）
   * @returns {{ok:boolean, val:number, msg:string}} 判定結果
   */
  judge(q, v) {
    pluck(midi(q.s, q.f));
    const val = +v;
    return { ok: val === q.pc, val, msg: `${q.s}弦 ${fretLabel(q.f)} は ${noteName(q.pc)}` };
  },

  /**
   * 間違えた問題の一覧用ラベル．
   * @param {object} q 問題
   * @returns {string} ラベル
   */
  miss(q) {
    return `${q.s}弦 ${fretLabel(q.f)} → ${noteName(q.pc)}`;
  }
};

/** 位置探し：指定の弦で，その音の場所を指板上でタップする． */
export const find = {
  id: 'find', cat: 'fret', name: '位置探し', ic: '👆', desc: '「3弦でGは？」→ 指板をタップ',

  /**
   * 問題を作る．
   * @param {string|null} lastKey 直前の出題キー
   * @returns {{key:string, s:number, pc:number}} 問題
   */
  gen(lastKey) {
    const items = [];
    for (const s of S().strings) {
      const set = new Set();
      for (let f = S().min; f <= S().max; f++) set.add(pcOf(s, f));
      for (const pc of set) items.push({ s, pc });
    }
    const it = wpick(items, it => it.s + '-' + it.pc, state.stats.find, lastKey);
    return { key: it.s + '-' + it.pc, s: it.s, pc: it.pc };
  },

  /**
   * 画面の内容を作る．
   * @param {object} q 問題
   * @param {object|null} fb フィードバック
   * @returns {{prompt:string, board:object, hint:string}} 画面の構成要素
   */
  view(q, fb) {
    const marks = [];
    if (fb) {
      for (let f = S().min; f <= S().max; f++) {
        if (pcOf(q.s, f) === q.pc) marks.push({ s: q.s, f, cls: 'ok', label: noteShort(q.pc) });
      }
      if (!fb.ok) marks.push({ s: q.s, f: fb.val.f, cls: 'ng', label: noteShort(pcOf(q.s, fb.val.f)) });
    }
    return {
      prompt: `${q.s}弦で「${noteName(q.pc)}」は？`,
      board: { marks, hiString: q.s, tap: !fb, tapStrings: [q.s] },
      hint: '光っている弦をタップ'
    };
  },

  /**
   * 回答を判定する．
   * @param {object} q 問題
   * @param {{s:number, f:number}} v タップした位置
   * @returns {{ok:boolean, val:object, msg:string}} 判定結果
   */
  judge(q, v) {
    pluck(midi(q.s, v.f));
    const ok = pcOf(q.s, v.f) === q.pc;
    const msg = ok ? `${q.s}弦 ${fretLabel(v.f)} = ${noteName(q.pc)}` : `${q.s}弦の ${noteName(q.pc)} は緑の位置`;
    return { ok, val: v, msg };
  },

  /**
   * 間違えた問題の一覧用ラベル．
   * @param {object} q 問題
   * @returns {string} ラベル
   */
  miss(q) {
    return `${q.s}弦の ${noteName(q.pc)}`;
  }
};
