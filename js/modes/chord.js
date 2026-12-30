/**
 * コードモード：コード名当て（chord），構成音当て（chord-tones），フォーム内の度数（chord-degree）．
 */
import {
  CHORD_TYPES, CHORD_FEEL, FORM_TYPES, DEG, DEG_ALT, chordName, chordPcs, voicingsInRange, midi
} from '../music.js';
import { S, state } from '../store.js';
import { strum, pluck } from '../audio.js';
import { wpick, rand, shuffle } from '../pick.js';
import { noteName, noteButton } from '../ui.js';
import { allowedChordTypes, chordHintOn, chordFormula, chordTonesText, chordAssistLabel, naturalOnly } from '../assist.js';
import { chordFigure } from '../figures.js';

/** フォーム内の度数モードで並べる度数ボタン（半音数）． */
const FORM_DEGS = [0, 3, 4, 6, 7, 10, 11];

/**
 * フォーム内の度数モードの回答ボタン（設定「コードの種類」に出てくる度数だけ）．
 * @returns {number[]} 半音数の配列
 */
function degreeButtons() {
  const used = new Set(allowedChordTypes(FORM_TYPES).flatMap(t => CHORD_TYPES[t].tones.map(x => x[0])));
  return FORM_DEGS.filter(semi => used.has(semi));
}

/**
 * 設定範囲に収まり，設定「コードの種類」に含まれるボイシングを返す（無ければ0〜12Fで探す）．
 * @returns {object[]} ボイシングの配列
 */
function availableVoicings() {
  let v = voicingsInRange(S().min, S().max);
  if (!v.length) v = voicingsInRange(0, 12);
  const types = allowedChordTypes([...new Set(v.map(x => x.type))]);
  return naturalOnly(v.filter(x => types.includes(x.type)), x => x.rootPc);     // 幹音のみならルートを幹音に限る
}

/**
 * ヒント表示時に，フォームのルートの音に「R」を付ける装飾を返す．
 * @param {object} n ボイシングの音
 * @returns {object} マークの上書き
 */
function rootHint(n) {
  return chordHintOn() && n.semi === 0 ? { cls: 'root', label: 'R' } : {};
}

/**
 * ボイシングを低音弦から順の MIDI ノート番号にする．
 * @param {object} v ボイシング
 * @returns {number[]} MIDI ノート番号の配列
 */
function voicingMidis(v) {
  return v.notes.slice().sort((a, b) => b.s - a.s).map(n => midi(n.s, n.f));
}

/**
 * ボイシングを指板のマークに変換する．
 * @param {object} v ボイシング
 * @param {function(object): object} [decorate] 音ごとにマークを上書きする関数
 * @returns {object[]} マークの配列
 */
function voicingMarks(v, decorate = () => ({})) {
  return v.notes.map(n => Object.assign({ s: n.s, f: n.f, cls: 'tone', label: null }, decorate(n)));
}

/**
 * コード名当ての選択肢（8つ）を作る．同じルートの別の種類と，同じ種類の別のルートを混ぜる．
 * @param {number} pc 正解のルート
 * @param {string} type 正解の種類
 * @returns {string[]} 'pc|type' 形式の選択肢（シャッフル済み）
 */
function nameChoices(pc, type) {
  const ans = pc + '|' + type;
  const sameRoot = shuffle(allowedChordTypes(FORM_TYPES).filter(t => t !== type)).slice(0, 4).map(t => pc + '|' + t);
  const others = shuffle([...Array(12).keys()].filter(p => p !== pc)).map(p => p + '|' + type);
  return shuffle([ans, ...sameRoot, ...others.slice(0, 7 - sameRoot.length)]);
}

/**
 * 'pc|type' 形式の値をコード名にする．
 * @param {string} v 'pc|type'
 * @returns {string} コード名
 */
function nameOf(v) {
  const [pc, type] = v.split('|');
  return chordName(+pc, type);
}

/** コード名当て：指板に表示されたフォームのコード名を答える． */
export const chord = {

  /**
   * ヒント用に正解の回答値を返す．
   * @param {object} q 問題
   * @returns {*} 正解の回答値
   */
  answerOf(q) {
    return q.ans;
  },
  id: 'chord', cat: 'chord', name: 'コード名当て', ic: '🎸', desc: '表示されたフォームのコード名を答える',
  assist: chordAssistLabel,

  /**
   * 問題を作る．種類ごとの成績で重み付けし，その種類のボイシングから選ぶ．
   * @param {string|null} lastKey 直前の出題キー
   * @returns {{key:string, v:object, ans:string, choices:string[]}} 問題
   */
  gen(lastKey) {
    const vs = availableVoicings();
    const types = [...new Set(vs.map(v => v.type))];
    const type = wpick(types, t => t, state.stats.chord, lastKey);
    const v = rand(vs.filter(x => x.type === type));
    return { key: type, v, ans: v.rootPc + '|' + type, choices: nameChoices(v.rootPc, type) };
  },

  /**
   * 画面の内容を作る．
   * @param {object} q 問題
   * @param {object|null} fb フィードバック
   * @returns {{prompt:string, board:object, body:string}} 画面の構成要素
   */
  view(q, fb) {
    const marks = voicingMarks(q.v, n => (fb ? { label: n.deg, cls: n.semi === 0 ? 'root' : 'tone' } : rootHint(n)));
    const body = '<div class="grid4">' + q.choices.map(c => {
      let cls = '';
      if (fb && c === q.ans) cls = 'ok';
      else if (fb && c === fb.val) cls = 'ng';
      return `<button class="ans ${cls}" data-v="${c}" ${fb ? 'disabled' : ''}>${nameOf(c)}</button>`;
    }).join('') + '</div>';
    const hint = chordHintOn() ? 'R がルート（コード名の音）．3度が半音低い（♭3）とマイナー' : '';
    return { prompt: 'このフォームのコード名は？', board: { marks, muted: q.v.muted, allStrings: true }, body, hint };
  },

  /**
   * 回答を判定する．
   * @param {object} q 問題
   * @param {string} v 選んだ 'pc|type'
   * @returns {{ok:boolean, val:string, msg:string}} 判定結果
   */
  judge(q, v) {
    strum(voicingMidis(q.v));
    return { ok: v === q.ans, val: v, msg: `${nameOf(q.ans)}（${CHORD_TYPES[q.v.type].ja}，${q.v.form}型）`,
      extra: chordTonesText(q.v.rootPc, q.v.type, nameOf(q.ans)), fig: S().explain ? chordFigure(q.v.type) : '' };
  },

  /**
   * 間違えた問題の一覧用ラベル．
   * @param {object} q 問題
   * @returns {string} ラベル
   */
  miss(q) {
    return `${nameOf(q.ans)}（${q.v.form}型 ${q.v.r}F）`;
  }
};

/** 構成音当て：「Cm7 の構成音は？」→ 音名または度数を複数選ぶ． */
export const chordTones = {

  /**
   * ヒント用に正解の回答値を返す．
   * @param {object} q 問題
   * @returns {*} 正解の回答値
   */
  answerOf(q) {
    return [...q.answer];
  },
  id: 'chord-tones', cat: 'chord', name: '構成音当て', ic: '🧩', desc: '「Cm7 の構成音は？」→ 音名や度数を選ぶ',
  multi: true,
  assist: chordAssistLabel,

  /**
   * 問題を作る．答え方（音名 n／度数 d）は設定に従い，ミックスなら交互にランダム．
   * @param {string|null} lastKey 直前の出題キー
   * @returns {{key:string, pc:number, type:string, by:string, answer:number[]}} 問題
   */
  gen(lastKey) {
    const pref = S().tonesBy;
    const bys = pref === 'mix' ? ['n', 'd'] : [pref === 'deg' ? 'd' : 'n'];
    const items = [];
    for (const type of allowedChordTypes(Object.keys(CHORD_TYPES))) for (const by of bys) items.push({ type, by });
    const it = wpick(items, x => x.type + '|' + x.by, state.stats['chord-tones'], lastKey);
    const pc = rand(naturalOnly([...Array(12).keys()]));
    const answer = it.by === 'n' ? chordPcs(pc, it.type) : CHORD_TYPES[it.type].tones.map(t => t[0]);
    return { key: it.type + '|' + it.by, pc, type: it.type, by: it.by, answer };
  },

  /**
   * 画面の内容を作る．選択中・正解・誤答・選び漏れを色分けする．
   * @param {object} q 問題
   * @param {object|null} fb フィードバック
   * @param {Set<number>} sel 選択中の値
   * @returns {{prompt:string, board:null, body:string, hint:string}} 画面の構成要素
   */
  view(q, fb, sel) {
    const ans = new Set(q.answer);
    let h = '<div class="grid4">';
    for (let i = 0; i < 12; i++) {
      let cls = sel.has(i) ? 'sel' : '';
      if (fb) cls = ans.has(i) ? (sel.has(i) ? 'ok' : 'missed') : (sel.has(i) ? 'ng' : '');
      const lab = q.by === 'n' ? noteButton(i) : `${DEG[i]}${DEG_ALT[i] ? `<small>${DEG_ALT[i]}</small>` : ''}`;
      h += `<button class="ans ${cls}" data-v="${i}" ${fb ? 'disabled' : ''}>${lab}</button>`;
    }
    h += '</div>';
    h += `<button class="btn submit" data-act="submit" ${fb ? 'disabled' : ''}>決定（${sel.size}つ選択中）</button>`;
    const what = q.by === 'n' ? '音名' : '度数';
    const tip = chordHintOn() && !fb ? `ヒント：${chordFormula(q.type, q.by === 'n')}．` : '';
    return {
      prompt: `${chordName(q.pc, q.type)} の構成音は？`,
      board: null,
      hint: `${tip}${what}をすべて選んで「決定」`,
      body: h
    };
  },

  /**
   * 回答を判定する（選んだ集合が正解と完全一致すれば正解）．
   * @param {object} q 問題
   * @param {number[]} v 選んだ値の配列
   * @returns {{ok:boolean, val:number[], msg:string}} 判定結果
   */
  judge(q, v) {
    const base = 48 + q.pc;
    const tones = CHORD_TYPES[q.type].tones;
    tones.forEach(([semi], i) => pluck(base + semi, i * 0.18, 0.3));
    tones.forEach(([semi]) => pluck(base + semi, tones.length * 0.18 + 0.25, 0.22));
    const a = [...q.answer].sort((x, y) => x - y).join(',');
    const b = [...v].sort((x, y) => x - y).join(',');
    const extra = S().explain && CHORD_FEEL[q.type] ? `${chordName(q.pc, q.type)} の聞こえ方：${CHORD_FEEL[q.type]}` : '';
    return { ok: a === b, val: v, msg: `${chordName(q.pc, q.type)} = ${this.answerText(q)}`, extra, fig: extra ? chordFigure(q.type) : '' };
  },

  /**
   * 正解を文字列にする（音名と度数を併記）．
   * @param {object} q 問題
   * @returns {string} 'C - E♭ - G - B♭（R, ♭3, 5, ♭7）'
   */
  answerText(q) {
    const names = chordPcs(q.pc, q.type).map(noteName).join(' - ');
    const degs = CHORD_TYPES[q.type].tones.map(t => t[1]).join(', ');
    return `${names}（${degs}）`;
  },

  /**
   * 間違えた問題の一覧用ラベル．
   * @param {object} q 問題
   * @returns {string} ラベル
   */
  miss(q) {
    return `${chordName(q.pc, q.type)} → ${this.answerText(q)}`;
  }
};

/** フォーム内の度数：フォームの1音を指して「この音は何度？」と聞く． */
export const chordDegree = {

  /**
   * ヒント用に正解の回答値を返す．
   * @param {object} q 問題
   * @returns {*} 正解の回答値
   */
  answerOf(q) {
    return q.t.semi;
  },
  id: 'chord-degree', cat: 'chord', name: 'フォーム内の度数', ic: '🔍', desc: 'フォームの1音が何度かを答える',
  assist: chordAssistLabel,

  /**
   * 問題を作る．度数ごとの成績で重み付けする．
   * @param {string|null} lastKey 直前の出題キー
   * @returns {{key:string, v:object, t:object}} 問題
   */
  gen(lastKey) {
    const vs = availableVoicings();
    const degs = [...new Set(vs.flatMap(v => v.notes.map(n => DEG[n.semi])))];
    const deg = wpick(degs, d => d, state.stats['chord-degree'], lastKey);
    const v = rand(vs.filter(x => x.notes.some(n => DEG[n.semi] === deg)));
    const t = rand(v.notes.filter(n => DEG[n.semi] === deg));
    return { key: deg, v, t };
  },

  /**
   * 画面の内容を作る．
   * @param {object} q 問題
   * @param {object|null} fb フィードバック
   * @returns {{prompt:string, board:object, body:string}} 画面の構成要素
   */
  view(q, fb) {
    const isT = n => n.s === q.t.s && n.f === q.t.f;
    const marks = voicingMarks(q.v, n => {
      if (isT(n)) return { cls: fb ? (fb.ok ? 'ok' : 'ng') : 'target', label: fb ? DEG[n.semi] : '?' };
      return fb ? { label: DEG[n.semi], cls: n.semi === 0 ? 'root' : 'tone' } : rootHint(n);
    });
    const body = '<div class="grid4">' + degreeButtons().map(semi => {
      let cls = '';
      if (fb && semi === q.t.semi) cls = 'ok';
      else if (fb && semi === fb.val) cls = 'ng';
      return `<button class="ans ${cls}" data-v="${semi}" ${fb ? 'disabled' : ''}>${DEG[semi]}</button>`;
    }).join('') + '</div>';
    return {
      prompt: `${chordName(q.v.rootPc, q.v.type)} のフォーム：● は何度？`,
      board: { marks, muted: q.v.muted, allStrings: true },
      hint: chordHintOn() && !fb ? `ヒント：${chordFormula(q.v.type)}` : '',
      body
    };
  },

  /**
   * 回答を判定する．
   * @param {object} q 問題
   * @param {string} v 選んだ度数（半音数）
   * @returns {{ok:boolean, val:number, msg:string}} 判定結果
   */
  judge(q, v) {
    strum(voicingMidis(q.v));
    pluck(midi(q.t.s, q.t.f), 0.5);
    const val = +v;
    return { ok: val === q.t.semi, val, msg: `${q.t.s}弦の音は ${DEG[q.t.semi]}`,
      extra: chordTonesText(q.v.rootPc, q.v.type, chordName(q.v.rootPc, q.v.type)), fig: S().explain ? chordFigure(q.v.type) : '' };
  },

  /**
   * 間違えた問題の一覧用ラベル．
   * @param {object} q 問題
   * @returns {string} ラベル
   */
  miss(q) {
    return `${chordName(q.v.rootPc, q.v.type)}（${q.v.form}型）の${q.t.s}弦 → ${DEG[q.t.semi]}`;
  }
};
