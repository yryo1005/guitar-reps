/**
 * スケールモード：ルートの位置（弦とフレット）を指定して，スケールを1オクターブ上行し，続けて下行してルートに戻るまで，
 * 指板を順番にタップする．同じスケールでもルートの位置を変えることで，ポジションの異なる問題を出す．
 */
import { OPEN, SCALES, CHORD_ROOT, N_JA, midi } from '../music.js';
import { S, state } from '../store.js';
import { pluck } from '../audio.js';
import { wpick, rand } from '../pick.js';
import { esc, fretLabel } from '../ui.js';
import { NATURAL, spellTone } from '../assist.js';

/** ルートを置く弦． */
const ROOT_STRINGS = [6, 5, 4, 3];
/** ポジションの幅：ルートのフレットから下に1，上に3フレット． */
const BELOW = 1;
const ABOVE = 3;
/** 範囲内に置けるルートが無いときに使う範囲． */
const FALLBACK = [0, 12];

/**
 * ルートの音名（コード名と同じ慣用的な表記．ドレミ表記の設定ならドレミ）．
 * @param {number} pc ピッチクラス
 * @returns {string} 音名
 */
function rootName(pc) {
  return S().naming === 'ja' ? N_JA[pc] : CHORD_ROOT[pc];
}

/**
 * 次の音を置く位置を探す．今の弦から高音側の弦へ順に，ポジション内に収まるフレットを探す．
 * @param {number} m 置く音の MIDI ノート番号
 * @param {number} cur 今の弦
 * @param {number} lo ポジションの最小フレット
 * @param {number} hi ポジションの最大フレット
 * @returns {{s:number, f:number}|null} 位置（置けなければ null）
 */
function placeNote(m, cur, lo, hi) {
  for (const slack of [0, 1]) {
    for (let s = cur; s >= 1; s--) {
      const f = m - OPEN[s];
      if (f >= Math.max(0, lo - slack) && f <= hi + slack) return { s, f };
    }
  }
  return null;
}

/**
 * スケールの運指（上行して下行する15音の位置）を作る．
 * @param {string} type スケールの種類（SCALES のキー）
 * @param {number} s ルートの弦
 * @param {number} f ルートのフレット
 * @returns {{s:number, f:number, m:number, deg:number}[]|null} 位置の配列（deg は 1〜8 の度数．作れなければ null）
 */
export function scalePattern(type, s, f) {
  const root = midi(s, f);
  const steps = [...SCALES[type].steps, 12];
  const lo = f - BELOW, hi = f + ABOVE;
  const up = [{ s, f, m: root, deg: 1 }];
  let cur = s;
  for (let i = 1; i < steps.length; i++) {
    const p = placeNote(root + steps[i], cur, lo, hi);
    if (!p) return null;
    up.push({ ...p, m: root + steps[i], deg: i + 1 });
    cur = p.s;
  }
  return [...up, ...up.slice(0, -1).reverse()];
}

/**
 * 運指のすべての位置が範囲内にあるか．
 * @param {object[]} seq 運指
 * @param {number} min 最小フレット
 * @param {number} max 最大フレット
 * @returns {boolean} 範囲内なら true
 */
function inRange(seq, min, max) {
  return seq.every(p => p.f >= min && p.f <= max);
}

/**
 * 出題できるルートの位置を列挙する．幹音のみの設定ではルートを幹音に限る．
 * @param {number} min 最小フレット
 * @param {number} max 最大フレット
 * @returns {{type:string, s:number, f:number, seq:object[]}[]} 候補の配列
 */
export function scaleCandidates(min, max) {
  const out = [];
  for (const type in SCALES) {
    for (const s of ROOT_STRINGS) {
      for (let f = min; f <= max; f++) {
        if (S().naturalOnly && !NATURAL.includes(midi(s, f) % 12)) continue;
        const seq = scalePattern(type, s, f);
        if (seq && inRange(seq, min, max)) out.push({ type, s, f, seq });
      }
    }
  }
  return out;
}

/**
 * スケールの音名の並び（上行の8音）を，度数に合った文字で作る．
 * @param {number} pc ルートのピッチクラス
 * @param {string} type スケールの種類
 * @returns {string[]} 音名の配列
 */
export function scaleNames(pc, type) {
  const steps = [...SCALES[type].steps, 12];
  return steps.map((semi, i) => spellTone(pc, semi % 12, String((i % 7) + 1)));
}

/**
 * 隣り合う音の距離（全音・半音）の並び．
 * @param {string} type スケールの種類
 * @returns {string[]} '全' または '半' の配列（7つ）
 */
function stepWords(type) {
  const steps = [...SCALES[type].steps, 12];
  return steps.slice(1).map((v, i) => (v - steps[i] === 1 ? '半' : '全'));
}

/**
 * メジャー・スケールのテトラコードの説明（全・全・半の4音を，全音でつないだ2組）．
 * @param {string} type スケールの種類
 * @returns {string} 説明（メジャー以外は空文字）
 */
function tetraText(type) {
  if (type !== 'major') return '';
  return '\nテトラコード：「全・全・半」の4音（1〜4度）＋全音＋「全・全・半」の4音（5〜8度）';
}

/**
 * 弾く音名の列（ヒント）．弾き終えた音，次の音を色分けする．
 * @param {object} q 問題
 * @returns {string} HTML 文字列
 */
function nameRow(q) {
  const names = scaleNames(q.pc, q.type);
  const words = stepWords(q.type);
  const seqNames = [...names, ...names.slice(0, -1).reverse()];
  const items = seqNames.map((n, i) => {
    const cls = i < q.i ? 'done' : (i === q.i ? 'next' : '');
    return `<span class="${cls}">${esc(n)}</span>`;
  });
  return `<div class="scalerow">${items.join('')}</div>
    <div class="muted scalesteps">${esc(words.join('・'))}</div>`;
}

/**
 * 問題の画面に出すマーク．ルート（未タップなら R），今の向き（上行・下行）で弾いた音，直前の誤タップ．
 * @param {object} q 問題
 * @param {object|null} fb フィードバック（全音を弾き終えた後）
 * @returns {object[]} 指板のマークの配列
 */
function scaleMarks(q, fb) {
  if (fb) return q.upSeq.map(p => ({ s: p.s, f: p.f, cls: p.deg === 1 || p.deg === 8 ? 'root' : 'ok', label: String(p.deg) }));
  const top = q.upSeq.length - 1;
  const from = q.i > top ? top : 0;
  const marks = q.seq.slice(from, q.i).map(p => ({ s: p.s, f: p.f, cls: 'ok', label: String(p.deg) }));
  if (q.i === 0) marks.push({ s: q.s, f: q.f, cls: 'root', label: 'R' });
  if (q.wrong) marks.push({ s: q.wrong.s, f: q.wrong.f, cls: 'ng', label: '×' });
  return marks;
}

/** スケール：指定のルートの位置からスケールを上行・下行してタップする． */
export const scale = {

  /**
   * ヒント用に，残りをすべて正しく答えた状態にする（回答値は使わない）．
   * @param {object} q 問題（i, wrong を更新する）
   * @returns {null} 回答値は無い
   */
  answerOf(q) {
    q.i = q.seq.length;
    q.wrong = null;
    return null;
  },

  /**
   * コラム「スケールのポジション」で最初に表示するスケールとキー．
   * @param {object} q 問題
   * @returns {{t:string, k:number}} スケールの種類とキー
   */
  column(q) {
    return { t: q.type, k: q.pc };
  },
  id: 'scale', cat: 'scale', name: 'スケール', ic: '🎼', desc: 'ルートの位置からスケールを順番にタップ（上って下る）',
  assist: () => (S().scaleNames ? '音名表示' : ''),

  /**
   * 問題を作る．スケールの種類とルートの弦の組ごとの成績で重み付けし，その組のルートの位置から選ぶ．
   * @param {string|null} lastKey 直前の出題キー
   * @returns {object} 問題（type, s, f, pc, seq, upSeq, i, errors, wrong, range）
   */
  gen(lastKey) {
    let range = [S().min, S().max];
    let cands = scaleCandidates(range[0], range[1]);
    if (!cands.length) { range = FALLBACK; cands = scaleCandidates(range[0], range[1]); }
    const keys = [...new Set(cands.map(c => `${c.type}|${c.s}`))];
    const key = wpick(keys, k => k, state.stats.scale, lastKey);
    const c = rand(cands.filter(x => `${x.type}|${x.s}` === key));
    const upSeq = c.seq.slice(0, 8);
    return { key, type: c.type, s: c.s, f: c.f, pc: midi(c.s, c.f) % 12, seq: c.seq, upSeq, i: 0, errors: 0, wrong: null, range };
  },

  /**
   * 画面の内容を作る．
   * @param {object} q 問題
   * @param {object|null} fb フィードバック
   * @returns {object} 画面の構成要素
   */
  view(q, fb) {
    const name = `${rootName(q.pc)} ${SCALES[q.type].name}`;
    const dir = q.i < q.upSeq.length ? '上行' : '下行';
    const hint = fb ? '' : `${q.s}弦${fretLabel(q.f)} の R から．${dir}中（${q.i}/${q.seq.length}）${q.errors ? `　ミス ${q.errors}` : ''}`;
    return {
      prompt: `${name}（${q.s}弦${fretLabel(q.f)} から）`,
      board: { marks: scaleMarks(q, fb), tap: !fb, tapStrings: [1, 2, 3, 4, 5, 6], allStrings: true, min: q.range[0], max: q.range[1] },
      under: S().scaleNames || fb ? nameRow(q) : '',
      hint
    };
  },

  /**
   * 1回のタップを処理する．次に弾く音と同じ高さなら進め，違えばミスとして数える．
   * @param {object} q 問題（i, errors, wrong を更新する）
   * @param {{s:number, f:number}} pos タップした位置
   * @returns {boolean} 最後の音まで弾き終えたら true
   */
  step(q, pos) {
    const m = midi(pos.s, pos.f);
    pluck(m);
    if (m === q.seq[q.i].m) {
      q.i++;
      q.wrong = null;
    } else {
      q.errors++;
      q.wrong = pos;
    }
    return q.i >= q.seq.length;
  },

  /**
   * 弾き終えた問題を判定する（ミスなしで正解）．
   * @param {object} q 問題
   * @returns {{ok:boolean, val:number, msg:string, extra:string}} 判定結果
   */
  judge(q) {
    const ok = q.errors === 0;
    const name = `${rootName(q.pc)} ${SCALES[q.type].short}`;
    const names = scaleNames(q.pc, q.type).join(' ');
    const extra = S().explain ? `${name}：${names}\n距離：${stepWords(q.type).join('・')}${tetraText(q.type)}` : '';
    return { ok, val: q.errors, msg: ok ? `${name}・ノーミス` : `${name}・ミス ${q.errors}回`, extra };
  },

  /**
   * 間違えた問題の一覧用ラベル．
   * @param {object} q 問題
   * @returns {string} ラベル
   */
  miss(q) {
    return `${rootName(q.pc)} ${SCALES[q.type].short}（${q.s}弦${fretLabel(q.f)}）ミス ${q.errors}回`;
  }
};

