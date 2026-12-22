/**
 * 度数モード：度数当て（interval），度数位置探し（interval-find），耳で度数（ear）．
 */
import { IV, IV_ORDER, midi, ivBetween } from '../music.js';
import { state, S } from '../store.js';
import { pluck } from '../audio.js';
import { wpick, rand } from '../pick.js';
import { positions } from './fret.js';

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
  lines.push('覚え方：R からメジャー・スケールで数えた音が「長」か「完全」．それを半音下げると，長は「短」，完全は「減」になる．');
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
  return `形：R から${strWord}の${fretWord}．${tip}`;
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
  const P = positions();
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
  id: 'interval', cat: 'interval', name: '度数当て', ic: '📐', desc: 'R から見た ● の度数を答える',

  /**
   * 問題を作る．
   * @param {string|null} lastKey 直前の出題キー
   * @returns {{key:string, r:object, t:object, iv:number}} 問題
   */
  gen(lastKey) {
    const p = pickRootAndInterval('interval', lastKey);
    return { key: String(p.iv), r: p.r, t: rand(p.groups[p.iv]), iv: p.iv };
  },

  /**
   * 画面の内容を作る．
   * @param {object} q 問題
   * @param {object|null} fb フィードバック
   * @returns {{prompt:string, board:object, body:string}} 画面の構成要素
   */
  view(q, fb) {
    return {
      prompt: 'R から見た ● の度数は？',
      board: {
        marks: [
          { s: q.r.s, f: q.r.f, cls: 'root', label: 'R' },
          { s: q.t.s, f: q.t.f, cls: fb ? (fb.ok ? 'ok' : 'ng') : 'target', label: fb ? IV[q.iv].k : '?' }
        ]
      },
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
    const extra = S().explain ? intervalQuality(q.iv) + '\n' + shapeText(q.r, q.t) : '';
    return { ok: val === q.iv, val, msg: ivLabel(q.iv), extra };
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
    const extra = S().explain ? intervalQuality(q.iv) + (ok && !same ? '\n' + shapeText(q.r, v) : '') : '';
    return { ok, val: v, got, msg: ok ? ivLabel(q.iv) : `タップしたのは ${got}．${IV[q.iv].k} は緑の位置`, extra };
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
  id: 'ear', cat: 'interval', name: '耳で度数', ic: '👂', desc: '2つの音を聞いて度数を答える',

  /**
   * 問題を作る（音程 0 は1オクターブ上として出題する）．
   * @param {string|null} lastKey 直前の出題キー
   * @returns {{key:string, iv:number, base:number}} 問題
   */
  gen(lastKey) {
    const iv = +wpick(IV_ORDER.map(String), k => k, state.stats.ear, lastKey);
    const base = 45 + Math.floor(Math.random() * 16);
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
    return { ok: val === q.iv, val, msg: ivLabel(q.iv), extra: S().explain ? intervalQuality(q.iv) : '' };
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
