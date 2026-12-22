/**
 * リズム練習の進行表（問題ごとのテンポ・課題，目標時刻，クリックの時刻）を作る．
 * 音や画面には触れない純粋な計算のみを置き，自動テストから直接検証できるようにする．
 */
import { generateScore } from './notation.js';

/** 課題パターン．offs は1拍の中でタップすべき位置（拍に対する割合）． */
export const PATTERNS = {
  q: { name: '4分（表拍）', short: '4分', offs: [0] },
  e8: { name: '8分すべて', short: '8分', offs: [0, 0.5] },
  off8: { name: '8分の裏拍だけ', short: '裏拍', offs: [0.5] },
  e16: { name: '16分の2つ目だけ', short: '16分e', offs: [0.25] },
  a16: { name: '16分の4つ目だけ', short: '16分a', offs: [0.75] },
  all16: { name: '16分すべて', short: '16分', offs: [0, 0.25, 0.5, 0.75] },
  score: { name: 'リズム譜', short: '譜面', offs: null }
};

/** カウントインの拍数． */
export const COUNT_IN = 4;
/** ドリルの1問の小節数． */
export const DRILL_BARS = 2;
/** ドリルの問題と問題の間の無音の時間（秒）．次の BPM を読む時間． */
export const DRILL_GAP = 1.2;
/** 判定の窓（目標時刻の前後）の上限（秒）． */
const MAX_WIN = 0.18;
/** BPM の設定範囲． */
export const BPM_LIMIT = [40, 200];

/**
 * 範囲内の整数をランダムに選ぶ．
 * @param {number} lo 最小値
 * @param {number} hi 最大値
 * @param {function(): number} rnd 0 以上 1 未満の乱数を返す関数
 * @returns {number} lo 以上 hi 以下の整数
 */
function randInt(lo, hi, rnd) {
  return lo + Math.floor(rnd() * (hi - lo + 1));
}

/**
 * ドリルの各問題の BPM を選ぶ．直前の問題と近すぎるテンポはなるべく避ける．
 * @param {number} n 問題数
 * @param {number} lo BPM の最低値
 * @param {number} hi BPM の最高値
 * @param {function(): number} rnd 乱数関数
 * @returns {number[]} 長さ n の BPM の配列
 */
export function drillBpms(n, lo, hi, rnd = Math.random) {
  const minDiff = Math.min(10, Math.floor((hi - lo) / 3));
  const out = [];
  for (let i = 0; i < n; i++) {
    let b = randInt(lo, hi, rnd);
    for (let k = 0; k < 10 && i > 0 && Math.abs(b - out[i - 1]) < minDiff; k++) b = randInt(lo, hi, rnd);
    out.push(b);
  }
  return out;
}

/**
 * ランダムに選ぶ右手の課題の候補．両手のときは左手と同じ「4分」を除く．
 * @param {boolean} hands 両手なら true
 * @returns {string[]} パターンのキーの配列
 */
function randomPool(hands) {
  return Object.keys(PATTERNS).filter(k => k !== 'score' && !(hands && k === 'q'));
}

/**
 * 問題（区間）の並びを作る．固定テンポでは1問，ドリルでは問題数ぶん．
 * @param {object} o 設定（hands, tempo, bpm, bars, bpmMin, bpmMax, drillN, pattern, rRandom）
 * @param {function(): number} rnd 乱数関数
 * @returns {{bpm:number, pat:string, beats:number}[]} 問題の配列
 */
function segmentSpecs(o, rnd) {
  if (o.tempo !== 'drill') return [{ bpm: o.bpm, pat: o.pattern, beats: o.bars * 4 }];
  const pool = randomPool(o.hands);
  let last = null;
  return drillBpms(o.drillN, o.bpmMin, o.bpmMax, rnd).map(bpm => {
    let pat = o.pattern;
    if (o.rRandom && pat !== 'score') {
      const cands = pool.filter(k => k !== last);
      pat = cands[Math.floor(rnd() * cands.length)];
    }
    last = pat;
    return { bpm, pat, beats: DRILL_BARS * 4 };
  });
}

/**
 * 1つの手の目標時刻を1問ぶん作る．
 * @param {object} seg 問題（start, spb, beats）
 * @param {number} si 問題の番号
 * @param {string} hand 'L' か 'R'
 * @param {number[]} offs 1拍の中のタップ位置
 * @returns {{t:number, d:null, hand:string, seg:number, win:number}[]} 目標の配列
 */
function handTargets(seg, si, hand, offs) {
  const gap = seg.spb * (offs.length > 1 ? offs[1] - offs[0] : 1);
  const win = Math.min(MAX_WIN, gap * 0.5);
  const out = [];
  for (let b = COUNT_IN; b < COUNT_IN + seg.beats; b++) {
    for (const o of offs) out.push({ t: seg.start + (b + o) * seg.spb, d: null, hand, seg: si, win });
  }
  return out;
}

/**
 * リズム譜の音符ごとの目標時刻を1問ぶん作る．判定の窓は前後の音符との間隔の半分（上限あり）．
 * @param {object} seg 問題（start, spb, score）
 * @param {number} si 問題の番号
 * @returns {object[]} 目標の配列（key は譜面の音符の識別子 '問題-小節-添字'）
 */
function scoreTargets(seg, si) {
  const out = [];
  seg.score.forEach((items, b) => items.forEach((it, i) => {
    if (it.rest) return;
    out.push({ t: seg.start + (COUNT_IN + b * 4 + it.pos / 4) * seg.spb, d: null, hand: 'R', seg: si, key: `${si}-${b}-${i}` });
  }));
  out.forEach((tg, k) => {
    const prev = k > 0 ? tg.t - out[k - 1].t : Infinity;
    const next = k < out.length - 1 ? out[k + 1].t - tg.t : Infinity;
    tg.win = Math.min(MAX_WIN, Math.min(prev, next, seg.spb) * 0.5);
  });
  return out;
}

/**
 * 練習全体の進行表を作る．
 * @param {object} o 設定
 * @param {number} o.t0 開始時刻（AudioContext の秒）
 * @param {boolean} o.hands 両手（左手4分＋右手の課題）なら true
 * @param {string} o.tempo 'fixed'（固定）か 'drill'（問題ごとに変える）
 * @param {number} o.bpm 固定テンポの BPM
 * @param {number} o.bars 固定テンポの小節数
 * @param {number} o.bpmMin ドリルの BPM の最低値
 * @param {number} o.bpmMax ドリルの BPM の最高値
 * @param {number} o.drillN ドリルの問題数
 * @param {string} o.pattern 右手（片手のときはその手）の課題
 * @param {boolean} o.rRandom ドリルで右手の課題を問題ごとにランダムにするなら true
 * @param {string} o.rClick 'always'（ずっと鳴らす）か 'countin'（カウントインだけ）
 * @param {number} [o.rLevel] リズム譜の難しさ（1〜3）
 * @param {function(): number} [rnd] 乱数関数
 * @returns {{segs:object[], targets:object[], clicks:{t:number, accent:boolean, vol:number}[], end:number}}
 *   問題（start, playStart, end, bpm, spb, pat, beats），目標（時刻順），クリック，終了時刻
 */
export function buildPlan(o, rnd = Math.random) {
  const segs = [];
  const targets = [];
  const clicks = [];
  let t = o.t0;
  segmentSpecs(o, rnd).forEach((sp, si) => {
    const spb = 60 / sp.bpm;
    const seg = { ...sp, spb, start: t, playStart: t + COUNT_IN * spb, end: t + (COUNT_IN + sp.beats) * spb };
    segs.push(seg);
    if (sp.pat === 'score') {
      seg.score = generateScore(sp.beats / 4, o.rLevel || 1, rnd);
      targets.push(...scoreTargets(seg, si));
    } else targets.push(...handTargets(seg, si, 'R', PATTERNS[sp.pat].offs));
    if (o.hands) targets.push(...handTargets(seg, si, 'L', PATTERNS.q.offs));
    for (let b = 0; b < COUNT_IN + sp.beats; b++) {
      const countIn = b < COUNT_IN;
      if (countIn || o.rClick !== 'countin') clicks.push({ t: seg.start + b * spb, accent: b % 4 === 0, vol: countIn ? 0.8 : 1 });
    }
    t = seg.end + (o.tempo === 'drill' ? DRILL_GAP : 0);
  });
  targets.sort((a, b) => a.t - b.t);
  return { segs, targets, clicks, end: segs[segs.length - 1].end + 0.25 };
}

/**
 * 時刻 t に進行中（またはこれから始まる）問題の番号を返す．
 * @param {object[]} segs 問題の配列
 * @param {number} t 時刻（秒）
 * @returns {number} 問題の番号（全問終了後は最後の番号）
 */
export function segmentAt(segs, t) {
  const i = segs.findIndex(s => t < s.end);
  return i < 0 ? segs.length - 1 : i;
}
