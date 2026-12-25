/**
 * Web Audio API による音の合成（ギターの撥弦音とメトロノームのクリック）．
 * 音源ファイルは使わない．
 */
import { S } from './store.js';

let ctx = null;

/**
 * AudioContext を取得する（初回はユーザー操作の中で生成し，止まっていれば再開を求める）．
 * iPhone の Safari では，他のアプリへの切り替えや画面ロックの後に 'interrupted' になるため，'suspended' 以外も再開する．
 * @returns {AudioContext|null} AudioContext（非対応環境では null）
 */
export function getCtx() {
  try {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state !== 'running' && ctx.state !== 'closed') {
      const p = ctx.resume();
      if (p && p.catch) p.catch(() => {});
    }
    return ctx;
  } catch (e) {
    return null;
  }
}

/**
 * ユーザー操作の中で無音を1つ鳴らし，音の再生を許可させる（iPhone の Safari で必要）．
 * @returns {AudioContext|null} AudioContext（非対応環境では null）
 */
export function unlockAudio() {
  const ac = getCtx();
  if (!ac) return null;
  try {
    const src = ac.createBufferSource();
    src.buffer = ac.createBuffer(1, 1, 22050);
    src.connect(ac.destination);
    src.start(0);
  } catch (e) { /* 無音を鳴らせなくても続ける */ }
  return ac;
}

/**
 * AudioContext が動き出すのを待つ．
 * @param {AudioContext} ac AudioContext
 * @param {number} ms 待つ時間の上限（ms）
 * @returns {Promise<boolean>} 動き出したら true
 */
export function whenRunning(ac, ms) {
  if (ac.state === 'running') return Promise.resolve(true);
  return new Promise(resolve => {
    let done = false;
    const fin = () => {
      if (done) return;
      done = true;
      ac.removeEventListener('statechange', check);
      resolve(ac.state === 'running');
    };
    const check = () => { if (ac.state === 'running') fin(); };
    ac.addEventListener('statechange', check);
    try {
      const p = ac.resume();
      if (p && p.then) p.then(check, () => {});
    } catch (e) { /* 再開できなければ時間切れで判定する */ }
    setTimeout(fin, ms);
  });
}

/**
 * Karplus-Strong 法で撥弦音の波形を合成する．
 * @param {AudioContext} ac AudioContext
 * @param {number} m MIDI ノート番号
 * @returns {AudioBuffer} 長さ約1.4秒のモノラル波形
 */
function synthPluck(ac, m) {
  const f = 440 * Math.pow(2, (m - 69) / 12);
  const sr = ac.sampleRate;
  const len = Math.floor(sr * 1.4);
  const N = Math.max(2, Math.round(sr / f));
  const buf = ac.createBuffer(1, len, sr);
  const d = buf.getChannelData(0);
  const ring = new Float32Array(N);
  for (let i = 0; i < N; i++) ring[i] = Math.random() * 2 - 1;
  let idx = 0;
  for (let i = 0; i < len; i++) {
    const nx = (idx + 1) % N;
    const v = ring[idx];
    d[i] = v;
    ring[idx] = 0.996 * 0.5 * (v + ring[nx]);
    idx = nx;
  }
  return buf;
}

/**
 * ギターの音を1つ鳴らす（設定で音が OFF なら何もしない）．
 * @param {number} m MIDI ノート番号
 * @param {number} [delay=0] 鳴らすまでの遅延（秒）
 * @param {number} [gain=0.35] 音量
 * @returns {void}
 */
export function pluck(m, delay = 0, gain = 0.35) {
  if (!S().sound) return;
  const ac = getCtx();
  if (!ac) return;
  const src = ac.createBufferSource();
  src.buffer = synthPluck(ac, m);
  const g = ac.createGain();
  g.gain.value = gain;
  src.connect(g);
  g.connect(ac.destination);
  src.start(ac.currentTime + delay);
}

/**
 * 複数の音をストロークのように少しずつずらして鳴らす．
 * @param {number[]} midis 低音から順の MIDI ノート番号の配列
 * @param {number} [gap=0.035] 音同士の間隔（秒）
 * @returns {void}
 */
export function strum(midis, gap = 0.035) {
  midis.forEach((m, i) => pluck(m, i * gap, 0.22));
}

/**
 * メトロノームのクリック音を指定時刻に予約する（音の設定に関係なく鳴らす）．
 * @param {number} time 鳴らす AudioContext 時刻（秒）
 * @param {boolean} accent 小節頭のアクセントなら true
 * @param {number} [vol=1] 音量の倍率
 * @returns {void}
 */
export function click(time, accent, vol = 1) {
  const ac = getCtx();
  if (!ac) return;
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.frequency.value = accent ? 1760 : 1175;
  g.gain.setValueAtTime(0.0001, time);
  g.gain.exponentialRampToValueAtTime(0.5 * vol, time + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0001, time + 0.05);
  o.connect(g);
  g.connect(ac.destination);
  o.start(time);
  o.stop(time + 0.06);
}

/**
 * 練習の終わりの合図（短い2音の上行）を指定時刻に予約する．
 * @param {number} time 鳴らす AudioContext 時刻（秒）
 * @returns {void}
 */
export function endChime(time) {
  const ac = getCtx();
  if (!ac) return;
  [[1319, 0], [1760, 0.09]].forEach(([f, dt]) => {
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = 'triangle';
    o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, time + dt);
    g.gain.exponentialRampToValueAtTime(0.45, time + dt + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dt + 0.35);
    o.connect(g);
    g.connect(ac.destination);
    o.start(time + dt);
    o.stop(time + dt + 0.4);
  });
}

/**
 * 入力イベントの発生時刻を「スピーカーから聞こえている音の AudioContext 時刻」に換算する．
 * getOutputTimestamp() が使える場合は出力遅延を含めて対応付け，使えない場合は
 * currentTime から出力遅延を差し引いて近似する．
 * 自動テストでは，換算済みの時刻を e.audioTime として直接渡せる（負荷による換算の揺らぎを避けるため）．
 * @param {Event|{audioTime:number}} e pointerdown / keydown イベント
 * @returns {number} AudioContext 時刻（秒）
 */
export function eventAudioTime(e) {
  if (typeof e.audioTime === 'number') return e.audioTime;
  const ac = getCtx();
  const ts = ac.getOutputTimestamp ? ac.getOutputTimestamp() : null;
  if (ts && ts.performanceTime > 0) return ts.contextTime + (e.timeStamp - ts.performanceTime) / 1000;
  const lat = (ac.outputLatency || 0) + (ac.baseLatency || 0);
  return ac.currentTime - lat - (performance.now() - e.timeStamp) / 1000;
}
