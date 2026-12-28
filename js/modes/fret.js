/**
 * 指板モード：音名当て（note）と位置探し（find）．
 * 各モードは quiz.js の出題エンジンが呼び出すインターフェースを実装する．
 */
import { midi, pcOf } from '../music.js';
import { S, state } from '../store.js';
import { pluck } from '../audio.js';
import { wpick } from '../pick.js';
import { fretLabel, noteName, noteShort, noteButton } from '../ui.js';
import { allowedPc, askablePosition, askableOnString, answerPcs, landmarkMarks, samePitchMarks, explainText, explainPath, routeMarks, stepGuide, assistLabel } from '../assist.js';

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
 * 音名の回答ボタン（12音の択一）の HTML を作る．幹音のみの設定でも12音を同じ配置で並べ，
 * 幹音以外は暗くして押せないようにする（設定によってボタンの位置が変わらないようにするため）．
 * @param {number} answerPc 正解のピッチクラス
 * @param {object|null} fb フィードバック（回答後のみ）
 * @returns {string} HTML 文字列
 */
export function noteButtons(answerPc, fb) {
  const usable = answerPcs();
  let h = '<div class="grid4">';
  for (let pc = 0; pc < 12; pc++) {
    let cls = '';
    if (fb && pc === answerPc) cls = 'ok';
    else if (fb && pc === fb.val) cls = 'ng';
    else if (!usable.includes(pc)) cls = 'off';
    const off = fb || cls === 'off';
    h += `<button class="ans ${cls}" data-v="${pc}" ${off ? 'disabled' : ''}${cls === 'off' ? ' aria-disabled="true"' : ''}>${noteButton(pc)}</button>`;
  }
  return h + '</div>';
}

/** 音名当て：マークされた位置の音名を12択で答える． */
export const note = {

  /**
   * ヒント用に正解の回答値を返す．
   * @param {object} q 問題
   * @returns {*} 正解の回答値
   */
  answerOf(q) {
    return q.pc;
  },
  id: 'note', cat: 'fret', name: '音名当て', ic: '🎯', desc: 'マークされた位置の音名を答える',
  assist: assistLabel,

  /**
   * 問題を作る．
   * @param {string|null} lastKey 直前の出題キー
   * @returns {{key:string, s:number, f:number, pc:number}} 問題
   */
  gen(lastKey) {
    const all = positions();
    const strict = all.filter(p => askablePosition(p.s, p.f));
    const loose = all.filter(p => allowedPc(pcOf(p.s, p.f)));
    const cands = strict.length ? strict : (loose.length ? loose : all);   // 候補が無いときは条件を緩める
    const p = wpick(cands, p => p.s + '-' + p.f, state.stats.note, lastKey);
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
    const marks = landmarkMarks({ s: q.s, f: q.f });
    if (fb) marks.push(...routeMarks(fb.path), ...samePitchMarks(q.s, q.f));
    marks.push({ s: q.s, f: q.f, cls, label: fb ? noteShort(q.pc) : '?' });
    return {
      prompt: 'この位置の音名は？',
      board: { marks },
      under: stepGuide(fb && fb.path),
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
    return { ok: val === q.pc, val, msg: `${q.s}弦 ${fretLabel(q.f)} は ${noteName(q.pc)}`,
      extra: explainText(q.s, q.f), path: explainPath(q.s, q.f) };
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

/**
 * 指定の弦で，出題範囲の中にあるその音の最も低いフレットの位置を返す．
 * @param {number} s 弦（1〜6）
 * @param {number} pc ピッチクラス
 * @returns {{s:number, f:number}} 位置
 */
function firstFret(s, pc) {
  for (let f = S().min; f <= S().max; f++) if (pcOf(s, f) === pc) return { s, f };
  return nearestOnString(s, pc, S().min);
}

/** 位置探し：指定の弦で，その音の場所を指板上でタップする． */
export const find = {

  /**
   * ヒント用に正解の回答値を返す．
   * @param {object} q 問題
   * @returns {*} 正解の回答値
   */
  answerOf(q) {
    return firstFret(q.s, q.pc);
  },
  id: 'find', cat: 'fret', name: '位置探し', ic: '👆', desc: '「3弦でGは？」→ 指板をタップ',
  assist: assistLabel,

  /**
   * 問題を作る．
   * @param {string|null} lastKey 直前の出題キー
   * @returns {{key:string, s:number, pc:number}} 問題
   */
  gen(lastKey) {
    const all = [];
    for (const s of S().strings) {
      const set = new Set();
      for (let f = S().min; f <= S().max; f++) set.add(pcOf(s, f));
      for (const pc of set) all.push({ s, pc });
    }
    const strict = all.filter(it => askableOnString(it.s, it.pc));
    const loose = all.filter(it => allowedPc(it.pc));
    const items = strict.length ? strict : (loose.length ? loose : all);   // 候補が無いときは条件を緩める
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
    const marks = landmarkMarks(null, q.pc);
    if (fb) {
      marks.push(...routeMarks(fb.path), ...samePitchMarks(fb.ans.s, fb.ans.f).filter(m => m.s !== q.s));
      for (let f = S().min; f <= S().max; f++) {
        if (pcOf(q.s, f) === q.pc) marks.push({ s: q.s, f, cls: 'ok', label: noteShort(q.pc) });
      }
      if (!fb.ok) marks.push({ s: q.s, f: fb.val.f, cls: 'ng', label: noteShort(pcOf(q.s, fb.val.f)) });
    }
    return {
      prompt: `${q.s}弦で「${noteName(q.pc)}」は？`,
      board: { marks, hiString: q.s, tap: !fb, tapStrings: [q.s] },
      under: stepGuide(fb && fb.path),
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
    const ans = ok ? { s: q.s, f: v.f } : nearestOnString(q.s, q.pc, v.f);
    return { ok, val: v, ans, msg, extra: explainText(ans.s, ans.f), path: explainPath(ans.s, ans.f) };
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

/**
 * 弦上で指定の音がある位置のうち，基準のフレットに最も近いものを返す．
 * @param {number} s 弦番号
 * @param {number} pc ピッチクラス
 * @param {number} f0 基準のフレット
 * @returns {{s:number, f:number}} 位置
 */
function nearestOnString(s, pc, f0) {
  let best = null;
  for (let f = S().min; f <= S().max; f++) {
    if (pcOf(s, f) === pc && (best === null || Math.abs(f - f0) < Math.abs(best - f0))) best = f;
  }
  return { s, f: best };
}
