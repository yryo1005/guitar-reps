/**
 * 度数モード：度数当て（interval），度数位置探し（interval-find），耳で度数（ear）．
 */
import { IV, IV_ORDER, midi, ivBetween } from '../music.js';
import { state, S } from '../store.js';
import { NATURAL, stepGuide, stepPath, naturalOnly } from '../assist.js';
import { intervalFigure, shapeLines, semitoneStrip, shapeFigure, soundButtons, inversionText, inversionFigure, inversionOf } from '../figures.js';
import { N_SHARP, N_FLAT, N_JA } from '../music.js';
import { pluck } from '../audio.js';
import { wpick, rand } from '../pick.js';
import { positions, noteButtons } from './fret.js';

/**
 * 度数の回答ボタン（12択）の HTML を作る．
 * @param {number} answer 正解の音程（0〜11）
 * @param {object|null} fb フィードバック
 * @returns {string} HTML 文字列
 */
function ivButtons(answer, fb) {
  return '<div class="grid4">' + IV_ORDER.map(i => {
    let cls = '';
    if (fb && i === answer) cls = 'ok';
    else if (fb && i === fb.val) cls = 'ng';
    return `<button class="ans ${cls}" data-v="${i}" ${fb ? 'disabled' : ''}>${IV[i].k}<small>${IV[i].ja}</small></button>`;
  }).join('') + '</div>';
}

/**
 * 音程の表示名．
 * @param {number} iv 音程（0〜11）
 * @returns {string} 'M3（長3度）'
 */
function ivLabel(iv) {
  return `${IV[iv].k}（${IV[iv].ja}）`;
}

/** C から数えたときの各音程の音名（半音数をインデックスとする）． */
const FROM_C = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];

/** 音程ごとの響きと使われ方の短い説明（半音数をインデックスとする）． */
const IV_ROLE = [
  '同じ音名の1オクターブ上．',
  'いちばん狭い音程で，ぶつかり合う鋭い響き．',
  'ドとレの関係．スケールを1つ進む「全音」．',
  'マイナーコードの暗さを決める音（♭3）．',
  'メジャーコードの明るさを決める音（3）．',
  'ドとファの関係．ベースが4度上がる進行でおなじみ．',
  '全音3つ分の不安定な響き（トライトーン）．ディミニッシュの音．',
  'ドとソの関係．パワーコードの響き（R と 5）．',
  'オーギュメント（C+）の♯5と同じ高さの音．マイナー・スケールの6番目の音．',
  'ドとラの関係．シックス・コード（C6）の6．',
  'セブンスコード（C7）の♭7．',
  'メジャーセブンス（CM7）の7．ルートの半音下．'
];

/** 音程ごとの聞こえ方（響きの印象．半音数をインデックスとする）． */
export const IV_FEEL = [
  'ほとんど同じ音に溶け合う．高さだけが違う．',
  '強くぶつかって濁る．緊張感や不安を感じる響き．',
  '軽くぶつかるが穏やか．スケールを1歩進む感じ．',
  '暗く，切ない響き．マイナーの暗さの元．',
  '明るく，晴れやかで安定した響き．メジャーの明るさの元．',
  '開けていて素朴．少し宙に浮き，元へ戻りたくなる．',
  '不安定で落ち着かない．どこかへ解決したくなる響き．',
  '力強く，空っぽで透明な響き．パワーコードの響き．',
  '暗く甘い，哀愁のある響き．',
  '明るく柔らかい，のびやかな響き．',
  '少しぶつかる，ブルージーで次へ進みたくなる響き．',
  'とても強くぶつかる．鋭く張りつめ，すぐ上の音（オクターブ）へ行きたくなる．'
];

/** 音程の響きの分類（聞き分けの手がかり）． */
export const IV_FEEL_SUMMARY = '響きのまとめ：溶け合う＝8・P5・P4／明暗を決める＝3度と6度（長は明るく，短は暗い）／ぶつかる＝2度と7度（半音差の m2・M7 が最も強い）／不安定＝♭5．';

/**
 * 耳で度数の解説（聞こえ方，間違えた場合は選んだ度数との違い，度数の種類）を作る．
 * @param {number} iv 正解の音程（0〜11）
 * @param {number} val 選んだ音程（0〜11）
 * @returns {string} 解説（複数行）
 */
export function earExplain(iv, val) {
  const lines = [`聞こえ方：${IV_FEEL[iv]}`];
  if (val !== iv) lines.push(`選んだ ${IV[val].k}（${IV[val].ja}）は：${IV_FEEL[val]}`);
  lines.push(IV_FEEL_SUMMARY, intervalQuality(iv));
  return lines.join('\n');
}

/**
 * 度数の種類（長，短，完全，減）の説明を作る．
 * @param {number} iv 音程（0〜11．0 は完全8度）
 * @returns {string} 説明（複数行）
 */
export function intervalQuality(iv) {
  const n = iv === 0 ? 12 : iv;
  const name = IV[iv].ja;
  const num = name.replace(/^\D+/, '').replace('度', '');
  const lines = [`${IV[iv].k}＝${name}：半音${n}個．C から数えると C→${FROM_C[iv]}．${IV_ROLE[iv]}`];
  if (name.startsWith('完全')) {
    lines.push(`1・4・5・8度は「完全」．長・短の区別がなく，よく溶け合う響きになる．`);
  } else if (name.startsWith('長')) {
    lines.push(`メジャー・スケールの${num}番目の音が長${num}度．半音1つ狭いと短${num}度（${IV[iv - 1].k}）．`);
  } else if (name.startsWith('短')) {
    lines.push(`長${num}度（${IV[iv + 1].k}）を半音下げた音．半音1つ広いと長${num}度になる．`);
  } else {
    lines.push('完全5度を半音下げた音．増4度（完全4度を半音上げた音）とも呼ぶ．');
  }
  return lines.join('\n');
}

/**
 * 指板の上での R と ● の位置関係を説明する．
 * @param {{s:number,f:number}} r ルートの位置
 * @param {{s:number,f:number}} t 対象の位置
 * @returns {string} 説明（1行）
 */
export function shapeText(r, t) {
  const ds = r.s - t.s;
  const df = t.f - r.f;
  const strWord = ds === 0 ? '同じ弦' : `${Math.abs(ds)}本${ds > 0 ? '高い' : '低い'}弦`;
  const fretWord = df === 0 ? '同じフレット' : `${Math.abs(df)}フレット${df > 0 ? '先（ボディ側）' : '手前（ヘッド側）'}`;
  const lo = Math.min(r.s, t.s);
  const hi = Math.max(r.s, t.s);
  const crossB = lo <= 2 && hi >= 3;
  const shift = ds > 0 ? '先（ボディ側）' : '手前（ヘッド側）';
  const tip = crossB ? `　3弦と2弦の間をまたぐので，他の弦の組より1フレット${shift}にずれる．` : '';
  const rm = midi(r.s, r.f), tm = midi(t.s, t.f);
  const iv = ivBetween(rm, tm);
  const low = tm < rm
    ? `\n● は R より低い音．同じ音名を R より上で数えると，R から上へ${IV[iv].k}になる．`
    : (tm - rm > 12 ? `\n● は R の1オクターブより上の音．1オクターブ下げると R から上へ${IV[iv].k}になる．` : '');
  return `形：R から${strWord}の${fretWord}．${tip}${low}`;
}

/**
 * ヒントで示す位置を選ぶ．覚えやすい形（同じ弦・高い弦の近い形）に最も近く，R より高い音を優先する．
 * @param {{s:number,f:number}} r ルートの位置
 * @param {{s:number,f:number}[]} near 正解の位置の候補
 * @returns {{s:number,f:number}} 選んだ位置
 */
export function bestHintPos(r, near) {
  const rm = midi(r.s, r.f);
  const cost = p => {
    const d = midi(p.s, p.f) - rm;
    const up = d > 0 && d <= 12 ? 0 : 100;
    return up + Math.abs(r.s - p.s) * 2 + Math.abs(p.f - r.f);
  };
  return near.slice().sort((a, b) => cost(a) - cost(b))[0];
}

/**
 * ルートの近く（弦差3以内，フレット差4以内）のポジションを音程ごとに分類する．
 * @param {{s:number,f:number}} r ルートの位置
 * @param {{s:number,f:number}[]} P 候補となる全ポジション
 * @returns {Object<string, {s:number,f:number}[]>} 音程 → ポジションの配列
 */
function nearbyByInterval(r, P) {
  const groups = {};
  for (const p of P) {
    if (p.s === r.s && p.f === r.f) continue;
    if (Math.abs(p.s - r.s) > 3 || Math.abs(p.f - r.f) > 4) continue;
    const iv = ivBetween(midi(r.s, r.f), midi(p.s, p.f));
    (groups[iv] = groups[iv] || []).push(p);
  }
  return groups;
}

/**
 * ルートと，その近くにある音程のグループを選ぶ．
 * @param {string} mode 統計を参照するモード ID
 * @param {string|null} lastKey 直前の出題キー
 * @returns {{r:object, iv:number, groups:object}|null} 選んだルートと音程（見つからなければ null）
 */
function pickRootAndInterval(mode, lastKey) {
  const P = naturalOnly(positions(), p => midi(p.s, p.f));       // 幹音のみなら R も ● も幹音に限る
  for (let tries = 0; tries < 40; tries++) {
    const r = rand(P);
    const groups = nearbyByInterval(r, P);
    const ivs = Object.keys(groups);
    if (!ivs.length) continue;
    const iv = +wpick(ivs, k => k, state.stats[mode], lastKey);
    return { r, iv, groups };
  }
  return null;
}

/** 度数当て：R と ● の位置から度数を答える． */
export const interval = {

  /**
   * ヒント用に正解の回答値を返す．
   * @param {object} q 問題
   * @returns {*} 正解の回答値
   */
  answerOf(q) {
    return q.iv;
  },
  id: 'interval', cat: 'interval', name: '度数当て', ic: '📐', desc: 'R から見た ● の度数を答える',

  /**
   * 問題を作る．
   * @param {string|null} lastKey 直前の出題キー
   * @returns {{key:string, r:object, t:object, iv:number}} 問題
   */
  gen(lastKey) {
    const p = pickRootAndInterval('interval', lastKey);
    return { key: String(p.iv), r: p.r, t: rand(p.groups[p.iv]), iv: p.iv, near: p.groups[p.iv] };
  },

  /**
   * 画面の内容を作る．
   * @param {object} q 問題
   * @param {object|null} fb フィードバック
   * @returns {{prompt:string, board:object, body:string}} 画面の構成要素
   */
  view(q, fb) {
    const marks = [{ s: q.r.s, f: q.r.f, cls: 'root', label: 'R' }];
    if (fb && S().explain) {
      for (const p of q.near || []) if (p.s !== q.t.s || p.f !== q.t.f) marks.push({ s: p.s, f: p.f, cls: 'oct', label: IV[q.iv].k });
    }
    marks.push({ s: q.t.s, f: q.t.f, cls: fb ? (fb.ok ? 'ok' : 'ng') : 'target', label: fb ? IV[q.iv].k : '?' });
    return {
      prompt: 'R から見た ● の度数は？',
      board: { marks },
      body: ivButtons(q.iv, fb)
    };
  },

  /**
   * 回答を判定する．
   * @param {object} q 問題
   * @param {string} v 押されたボタンの値（音程）
   * @returns {{ok:boolean, val:number, msg:string}} 判定結果
   */
  judge(q, v) {
    pluck(midi(q.r.s, q.r.f));
    pluck(midi(q.t.s, q.t.f), 0.35);
    const val = +v;
    if (!S().explain) return { ok: val === q.iv, val, msg: ivLabel(q.iv) };
    const near = (q.near || []).length > 1 ? '\n破線の丸：R の近くにある同じ音程の別の位置．' : '';
    const extra = `${intervalQuality(q.iv)}\n${inversionText(q.iv)}\n${shapeText(q.r, q.t)}\n${shapeLines(q.iv)}${near}`;
    return { ok: val === q.iv, val, msg: ivLabel(q.iv), extra, fig: intervalFigure(q.iv, val, { r: q.r, t: q.t }) + inversionFigure(q.iv) };
  },

  /**
   * 間違えた問題の一覧用ラベル．
   * @param {object} q 問題
   * @returns {string} ラベル
   */
  miss(q) {
    return ivLabel(q.iv);
  }
};

/** 度数位置探し：「R から見た M3 は？」→ 指板をタップする． */
export const intervalFind = {

  /**
   * ヒント用に正解の回答値を返す．
   * @param {object} q 問題
   * @returns {*} 正解の回答値
   */
  answerOf(q) {
    return bestHintPos(q.r, q.near);
  },
  id: 'interval-find', cat: 'interval', name: '度数位置探し', ic: '🧭', desc: '「R から見た M3 は？」→ 指板をタップ',

  /**
   * 問題を作る．
   * @param {string|null} lastKey 直前の出題キー
   * @returns {{key:string, r:object, iv:number, near:object[]}} 問題
   */
  gen(lastKey) {
    const p = pickRootAndInterval('interval-find', lastKey);
    return { key: String(p.iv), r: p.r, iv: p.iv, near: p.groups[p.iv] };
  },

  /**
   * 画面の内容を作る．回答後は R の近くにある正解の位置をすべて示す．
   * @param {object} q 問題
   * @param {object|null} fb フィードバック
   * @returns {{prompt:string, board:object, hint:string}} 画面の構成要素
   */
  view(q, fb) {
    const marks = [{ s: q.r.s, f: q.r.f, cls: 'root', label: 'R' }];
    if (fb) {
      for (const p of q.near) marks.push({ s: p.s, f: p.f, cls: 'ok', label: IV[q.iv].k });
      if (!fb.ok) marks.push({ s: fb.val.s, f: fb.val.f, cls: 'ng', label: fb.got });
    }
    return {
      prompt: `R から見た「${IV[q.iv].k}」は？`,
      board: { marks, tap: !fb },
      hint: `${IV[q.iv].ja}の位置をタップ（R の近くで探そう）`
    };
  },

  /**
   * 回答を判定する．R と同じ位置は不正解とする．
   * @param {object} q 問題
   * @param {{s:number, f:number}} v タップした位置
   * @returns {{ok:boolean, val:object, got:string, msg:string}} 判定結果
   */
  judge(q, v) {
    const rm = midi(q.r.s, q.r.f);
    const vm = midi(v.s, v.f);
    pluck(rm);
    pluck(vm, 0.35);
    const same = v.s === q.r.s && v.f === q.r.f;
    const got = same ? 'R' : IV[ivBetween(rm, vm)].k;
    const ok = !same && ivBetween(rm, vm) === q.iv;
    const msg = ok ? ivLabel(q.iv) : `タップしたのは ${got}．${IV[q.iv].k} は緑の位置`;
    if (!S().explain) return { ok, val: v, got, msg };
    const wrong = same ? null : ivBetween(rm, vm);
    const show = ok ? v : bestHintPos(q.r, q.near);
    const extra = intervalQuality(q.iv) + '\n' + shapeText(q.r, show) + '\n' + shapeLines(q.iv);
    return { ok, val: v, got, msg, extra, fig: intervalFigure(q.iv, wrong, { r: q.r, t: show }) };
  },

  /**
   * 間違えた問題の一覧用ラベル．
   * @param {object} q 問題
   * @returns {string} ラベル
   */
  miss(q) {
    return ivLabel(q.iv);
  }
};

/** 耳で度数：2音を聞いて度数を答える． */
export const ear = {

  /**
   * ヒント用に正解の回答値を返す．
   * @param {object} q 問題
   * @returns {*} 正解の回答値
   */
  answerOf(q) {
    return q.iv;
  },
  id: 'ear', cat: 'interval', name: '耳で度数', ic: '👂', desc: '2つの音を聞いて度数を答える',

  /**
   * 問題を作る（音程 0 は1オクターブ上として出題する）．
   * @param {string|null} lastKey 直前の出題キー
   * @returns {{key:string, iv:number, base:number}} 問題
   */
  gen(lastKey) {
    const iv = +wpick(IV_ORDER.map(String), k => k, state.stats.ear, lastKey);
    const bases = [...Array(16).keys()].map(i => 45 + i);
    const base = rand(naturalOnly(bases.filter(m => !S().naturalOnly || NATURAL.includes((m + iv) % 12))));   // 幹音のみなら2音とも幹音
    return { key: String(iv), iv, base };
  },

  /**
   * 2音を順に鳴らす．
   * @param {object} q 問題
   * @returns {void}
   */
  play(q) {
    pluck(q.base);
    pluck(q.base + (q.iv === 0 ? 12 : q.iv), 0.6);
  },

  /**
   * 解説の聞き比べ：問題と同じ1つ目の音から，指定の音程を順に（seq）または同時に（harm）鳴らす．
   * @param {object} q 問題
   * @param {string} v 'seq:半音数' または 'harm:半音数'
   * @returns {void}
   */
  sound(q, v) {
    const [kind, semi] = v.split(':');
    pluck(q.base);
    pluck(q.base + +semi, kind === 'harm' ? 0 : 0.6);
  },

  /**
   * 問題の表示時に音を鳴らす．
   * @param {object} q 問題
   * @returns {void}
   */
  onShow(q) {
    setTimeout(() => this.play(q), 250);
  },

  /**
   * 画面の内容を作る．
   * @param {object} q 問題
   * @param {object|null} fb フィードバック
   * @returns {{prompt:string, board:null, body:string}} 画面の構成要素
   */
  view(q, fb) {
    return {
      prompt: '2つ目の音は，1つ目から何度上？',
      board: null,
      body: `<button class="btn sub replay" data-act="replay">▶ もう一度聞く</button>` + ivButtons(q.iv, fb)
    };
  },

  /**
   * 回答を判定する．
   * @param {object} q 問題
   * @param {string} v 押されたボタンの値（音程）
   * @returns {{ok:boolean, val:number, msg:string}} 判定結果
   */
  judge(q, v) {
    this.play(q);
    const val = +v;
    if (!S().explain) return { ok: val === q.iv, val, msg: ivLabel(q.iv) };
    return { ok: val === q.iv, val, msg: ivLabel(q.iv), extra: earExplain(q.iv, val) + '\n' + shapeLines(q.iv), pre: soundButtons(q.iv, val), fig: intervalFigure(q.iv, val, null, true) };
  },

  /**
   * 間違えた問題の一覧用ラベル．
   * @param {object} q 問題
   * @returns {string} ラベル
   */
  miss(q) {
    return ivLabel(q.iv);
  }
};

/* ================= 度数で音名 ================= */

/** 音名の文字（C D E F G A B）と，そのピッチクラス． */
const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const LETTERS_JA = ['ド', 'レ', 'ミ', 'ファ', 'ソ', 'ラ', 'シ'];
/** 基準にする音名（文字の番号と変化記号 -1/0/+1）．黒鍵はよく使う綴りにする． */
const ROOTS = [[0, 0], [1, -1], [1, 0], [2, -1], [2, 0], [3, 0], [3, 1], [4, 0], [5, -1], [5, 0], [6, -1], [6, 0]];
/** 出題する音程（短2度〜長7度）． */
const NOTE_IVS = IV_ORDER.filter(i => i !== 0);

/**
 * 文字の番号と変化記号から音名を作る．
 * @param {number} li 文字の番号（0=C 〜 6=B）
 * @param {number} acc 変化記号（-1=♭, 0, +1=♯）
 * @returns {string} 'E♭' や 'ミ♭'
 */
function spell(li, acc) {
  const base = S().naming === 'ja' ? LETTERS_JA[li] : LETTERS[li];
  return base + (acc > 0 ? '♯' : acc < 0 ? '♭' : '');
}

/**
 * 度数の数字（2〜7）を音程から得る．
 * @param {number} iv 音程（1〜11）
 * @returns {number} 度数の数字
 */
function degreeNumber(iv) {
  return +IV[iv].ja.replace(/\D/g, '');
}

/**
 * 基準の音から，指定の音程だけ上または下の音を，度数の数字に合った文字で綴る．
 * @param {number[]} root 基準の音 [文字の番号, 変化記号]
 * @param {number} iv 音程（1〜11）
 * @param {number} dir 向き（1=上, -1=下）
 * @returns {{li:number, acc:number, pc:number, letters:number[], rootPc:number}} 答えの文字，変化記号，ピッチクラス，数えた文字の列，基準のピッチクラス
 */
export function intervalTarget(root, iv, dir) {
  const n = degreeNumber(iv);
  const rootPc = (NATURAL[root[0]] + root[1] + 12) % 12;
  const pc = (rootPc + dir * iv + 24) % 12;
  const letters = [];
  for (let k = 0; k < n; k++) letters.push((root[0] + dir * k + 70) % 7);
  const li = letters[letters.length - 1];
  const acc = ((pc - NATURAL[li] + 18) % 12) - 6;
  return { li, acc, pc, letters, rootPc };
}

/**
 * 白鍵と同じ高さになる綴り（E♯，B♯，C♭，F♭）か．練習では分かりにくいため出題しない．
 * @param {number} li 文字の番号（0=C 〜 6=B）
 * @param {number} acc 変化記号（-1, 0, +1）
 * @returns {boolean} 該当すれば true
 */
function rareSpelling(li, acc) {
  return (acc > 0 && (li === 2 || li === 6)) || (acc < 0 && (li === 0 || li === 3));
}

/**
 * 出題の項目キー（向きと音程）に合う基準の音を選ぶ．
 * @param {number} iv 音程
 * @param {number} dir 向き
 * @returns {number[]|null} 基準の音（候補が無ければ null）
 */
function pickRoot(iv, dir) {
  const natural = S().naturalOnly;
  const ok = ROOTS.filter(r => {
    const t = intervalTarget(r, iv, dir);
    if (Math.abs(t.acc) > 1 || rareSpelling(t.li, t.acc)) return false;
    return !natural || (r[1] === 0 && t.acc === 0);
  });
  return ok.length ? rand(ok) : null;
}

/** 度数で音名：「C の長3度上は？」→ 音名を答える． */
export const intervalNote = {

  /**
   * ヒント用に正解の回答値を返す．
   * @param {object} q 問題
   * @returns {*} 正解の回答値
   */
  answerOf(q) {
    return q.t.pc;
  },
  id: 'interval-note', cat: 'interval', name: '度数で音名', ic: '🔤', desc: '「C の長3度上は？」「B の完全5度下は？」→ 音名を答える',
  assist: () => [S().naturalOnly && '幹音のみ', S().stepGuide && '距離ガイド'].filter(Boolean).join('・'),

  /**
   * 問題を作る．
   * @param {string|null} lastKey 直前の出題キー
   * @returns {{key:string, root:number[], iv:number, dir:number, t:object}} 問題
   */
  gen(lastKey) {
    const keys = [];
    for (const iv of NOTE_IVS) for (const d of ['+', '-']) keys.push(d + iv);
    for (let tries = 0; tries < 40; tries++) {
      const key = wpick(keys, k => k, state.stats['interval-note'], lastKey);
      const iv = +key.slice(1);
      const dir = key[0] === '+' ? 1 : -1;
      const root = pickRoot(iv, dir);
      if (root) return { key, root, iv, dir, t: intervalTarget(root, iv, dir) };
    }
    return { key: '+4', root: [0, 0], iv: 4, dir: 1, t: intervalTarget([0, 0], 4, 1) };
  },

  /**
   * 画面の内容を作る．
   * @param {object} q 問題
   * @param {object|null} fb フィードバック
   * @returns {{prompt:string, board:null, under:string, hint:string, body:string}} 画面の構成要素
   */
  view(q, fb) {
    const natural = q.root[1] === 0 && q.t.acc === 0;
    const path = fb && natural ? stepPath(q.t.rootPc, q.t.pc, q.dir) : null;
    return {
      prompt: `${spell(q.root[0], q.root[1])} の${IV[q.iv].ja}${q.dir > 0 ? '上' : '下'}は？`,
      board: null,
      under: stepGuide(path),
      hint: `${IV[q.iv].k}：半音${q.iv}個${q.dir > 0 ? '上' : '下'}`,
      body: noteButtons(q.t.pc, fb)
    };
  },

  /**
   * 回答を判定する（ピッチクラスが一致すれば正解）．
   * @param {object} q 問題
   * @param {string} v 押されたボタンの値（ピッチクラス）
   * @returns {{ok:boolean, val:number, msg:string, extra:string}} 判定結果
   */
  judge(q, v) {
    const base = 55 + q.t.rootPc;
    pluck(base);
    pluck(base + q.dir * q.iv, 0.5);
    const val = +v;
    if (!S().explain) return { ok: val === q.t.pc, val, msg: this.miss(q) };
    return { ok: val === q.t.pc, val, msg: this.miss(q), extra: this.explain(q), fig: this.figure(q, val) };
  },

  /**
   * 回答後の図（下の音から上の音までの半音の帯に音名を並べたものと，指板の形）を作る．
   * 下へ数える問題は，答え（左端）から上へ数えた形で描く．
   * @param {object} q 問題
   * @param {number} val 選んだピッチクラス
   * @returns {string} HTML 文字列
   */
  figure(q, val) {
    const low = q.dir > 0 ? q.t.rootPc : q.t.pc;
    const flat = q.root[1] < 0 || q.t.acc < 0;
    const names = S().naming === 'ja' ? N_JA : flat ? N_FLAT : N_SHARP;
    const bottom = [...Array(13).keys()].map(i => names[(low + i) % 12]);
    bottom[0] = q.dir > 0 ? spell(q.root[0], q.root[1]) : spell(q.t.li, q.t.acc);
    bottom[q.iv] = q.dir > 0 ? spell(q.t.li, q.t.acc) : spell(q.root[0], q.root[1]);
    const marks = { 0: q.dir > 0 ? 'root' : 'ok', [q.iv]: q.dir > 0 ? 'ok' : 'root' };
    const wrongSemi = (val - low + 12) % 12;
    if (val !== q.t.pc && wrongSemi !== 0 && wrongSemi !== q.iv) marks[wrongSemi] = 'ng';
    const caption = q.dir > 0 ? '' : `下へ数える問題は，答えの ${spell(q.t.li, q.t.acc)}（左端）から上へ数えた形になる．`;
    return semitoneStrip({ marks, bottom, span: [0, q.iv], caption }) + shapeFigure(q.iv) + (q.dir < 0 ? this.downCircle(q, names) : '');
  },

  /**
   * 下へ数える問題の転回の図．基準の音を円の一番上に置き，外側に「基準から上の答え」（転回した度数），
   * 内側に「答えから上の基準」（出題の度数）を描く．
   * @param {object} q 問題
   * @param {string[]} names ピッチクラスごとの音名
   * @returns {string} HTML 文字列
   */
  downCircle(q, names) {
    const x = inversionOf(q.iv);
    const span = 12 - q.iv;
    const root = spell(q.root[0], q.root[1]);
    const ans = spell(q.t.li, q.t.acc);
    const name = i => (i === 0 ? root : i === span ? ans : names[(q.t.rootPc + i) % 12]);
    const cap = `${root} の${IV[q.iv].ja}下は，${root} から${x.inv.ja}上と同じ音（${ans}）．下へ数えにくいときは，転回して上へ数える．`;
    return inversionFigure(span, { name, outer: x.inv, inner: { k: x.k, ja: x.ja }, cap });
  },

  /**
   * 回答後の解説（文字の数え方，半音の数，度数の種類．下へ数える問題は9の法則も）を作る．
   * @param {object} q 問題
   * @returns {string} 解説（複数行）
   */
  explain(q) {
    const n = degreeNumber(q.iv);
    const word = q.dir > 0 ? '上' : '下';
    const root = spell(q.root[0], q.root[1]);
    const ans = spell(q.t.li, q.t.acc);
    const natural = spell(q.t.li, 0);
    const lines = [`文字を数える：${q.t.letters.map(li => spell(li, 0)).join('→')}（${word}へ${n}つ目の文字は ${natural}）`];
    const fix = ans === natural ? `${natural} のまま` : `${natural} を${q.t.acc > 0 ? '♯' : '♭'}にして ${ans}`;
    lines.push(`半音を数える：${root} から${word}へ半音${q.iv}個 → ${fix}`);
    lines.push(intervalQuality(q.iv).split('\n')[1]);
    lines.push(shapeLines(q.iv).split('\n')[0]);
    if (q.dir < 0) {
      const x = inversionOf(q.iv);
      lines.push(`9の法則：${root} の${IV[q.iv].ja}下＝${root} の${x.inv.ja}上．度数は ${x.deg}＋${x.inv.deg}＝9，半音は ${q.iv}＋${12 - q.iv}＝12．下へ数えにくいときは，転回して上へ数える．`);
    }
    return lines.join('\n');
  },

  /**
   * 間違えた問題の一覧用ラベル．
   * @param {object} q 問題
   * @returns {string} 'C の長3度上 → E'
   */
  miss(q) {
    return `${spell(q.root[0], q.root[1])} の${IV[q.iv].ja}${q.dir > 0 ? '上' : '下'} → ${spell(q.t.li, q.t.acc)}`;
  }
};
