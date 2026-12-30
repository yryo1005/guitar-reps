/**
 * ダイアトニックのモード：ダイアトニック・コード（diatonic）と度数分析（analysis）．
 * 覚え方は「めままめ・めまでぃみ」と，セブンスの7度を「ルートの下のスケール音が半音下なら M7，全音下なら ♭7」で見つける方法．
 */
import { S, state } from '../store.js';
import { strum } from '../audio.js';
import { wpick, rand, shuffle } from '../pick.js';
import { esc } from '../ui.js';
import { chordHintOn, chordAssistLabel, naturalOnly } from '../assist.js';
import {
  KEYS, ROMAN, TRIAD_MNEMONIC, SEVENTH_MNEMONIC, PROGRESSIONS,
  diatonicName, degreeRoot, nameWith, romanLabel, keyName, seventhRule, diatonicList, chordMidis
} from '../theory.js';

/**
 * セブンスを出題してよいか（コードの種類が「メジャー・マイナー」のときはトライアドだけ）．
 * @returns {boolean} 出題してよいなら true
 */
function seventhAllowed() {
  return S().chordTypes !== 'basic';
}

/**
 * 度数の回答ボタン（I〜VII，種類つき）の HTML を作る．
 * @param {boolean} seventh セブンスなら true
 * @param {object|null} fb フィードバック
 * @param {number|null} ans 正解の度数（fb があるときの色付け用）
 * @param {string} [extraCls] ボタンに付けるクラス
 * @returns {string} HTML 文字列
 */
function degreeButtons(seventh, fb, ans, extraCls = '') {
  let h = '<div class="grid4">';
  for (let d = 0; d < 7; d++) {
    let cls = extraCls;
    if (fb && d === ans) cls += ' ok';
    else if (fb && String(d) === String(fb.val)) cls += ' ng';
    h += `<button class="ans ${cls}" data-v="${d}" ${fb ? 'disabled' : ''}>${romanLabel(d, seventh)}</button>`;
  }
  return h + '</div>';
}

/**
 * 回答前のヒント（並びの覚え方）．
 * @param {boolean} seventh セブンスなら true
 * @returns {string} ヒント文（ヒント OFF なら空文字）
 */
function mnemonicHint(seventh) {
  if (!chordHintOn()) return '';
  return seventh ? `ヒント：${SEVENTH_MNEMONIC}．7度はルートの下のスケール音が半音下なら M7，全音下なら ♭7` : `ヒント：${TRIAD_MNEMONIC}`;
}

/**
 * コード名の選択肢（8つ）．同じルートの別の種類と，同じキーの別のダイアトニック・コードを混ぜる．
 * @param {number} key キー
 * @param {number} deg 正解の度数
 * @param {boolean} seventh セブンスなら true
 * @returns {string[]} コード名の配列（シャッフル済み）
 */
function nameChoices(key, deg, seventh) {
  const ans = diatonicName(key, deg, seventh);
  const root = degreeRoot(key, deg);
  const kinds = seventh ? ['M7', '7', 'm7', 'm7b5'] : ['maj', 'm', 'dim'];
  const same = kinds.map(t => nameWith(root, t)).filter(n => n !== ans);
  const others = shuffle([0, 1, 2, 3, 4, 5, 6].filter(d => d !== deg)).map(d => diatonicName(key, d, seventh));
  return shuffle([ans, ...same, ...others].slice(0, 8));
}

/** ダイアトニック・コード：「キー G の IV は？」→ コード名，「キー G の Em は何度？」→ 度数． */
export const diatonic = {

  /**
   * ヒント用に正解の回答値を返す．
   * @param {object} q 問題
   * @returns {*} 正解の回答値
   */
  answerOf(q) {
    return q.kind === 'deg' ? q.deg : diatonicName(q.k, q.deg, q.seventh);
  },
  id: 'diatonic', cat: 'diatonic', name: 'ダイアトニック・コード', ic: '🪜', desc: '「キー G の IV は？」「Em は何度？」めままめ・めまでぃみ',
  assist: chordAssistLabel,

  /**
   * 問題を作る．問い方（name：度数→コード名，deg：コード名→度数）・度数・トライアドかセブンスかの組で重み付けする．
   * @param {string|null} lastKey 直前の出題キー
   * @returns {object} 問題（kind, key, deg, seventh, choices）
   */
  gen(lastKey) {
    const items = [];
    for (const kind of ['name', 'deg']) {
      for (let d = 0; d < 7; d++) {
        items.push({ kind, deg: d, seventh: false });
        if (seventhAllowed()) items.push({ kind, deg: d, seventh: true });
      }
    }
    const it = wpick(items, x => `${x.kind}|${x.deg}|${x.seventh ? 7 : 3}`, state.stats.diatonic, lastKey);
    const key = rand(naturalOnly(KEYS));            // 幹音のみならキーを幹音に限る
    const q = { key: `${it.kind}|${it.deg}|${it.seventh ? 7 : 3}`, kind: it.kind, k: key, deg: it.deg, seventh: it.seventh };
    if (it.kind === 'name') q.choices = nameChoices(key, it.deg, it.seventh);
    return q;
  },

  /**
   * 画面の内容を作る．
   * @param {object} q 問題
   * @param {object|null} fb フィードバック
   * @returns {object} 画面の構成要素
   */
  view(q, fb) {
    const what = q.seventh ? 'セブンス' : 'トライアド';
    if (q.kind === 'deg') {
      return {
        prompt: `${keyName(q.k)}：${diatonicName(q.k, q.deg, q.seventh)} は何度のコード？`,
        board: null, hint: fb ? '' : mnemonicHint(q.seventh),
        body: degreeButtons(q.seventh, fb, q.deg)
      };
    }
    const ans = diatonicName(q.k, q.deg, q.seventh);
    const body = '<div class="grid4">' + q.choices.map(c => {
      let cls = '';
      if (fb && c === ans) cls = 'ok';
      else if (fb && c === fb.val) cls = 'ng';
      return `<button class="ans ${cls}" data-v="${esc(c)}" ${fb ? 'disabled' : ''}>${esc(c)}</button>`;
    }).join('') + '</div>';
    return {
      prompt: `${keyName(q.k)}：${ROMAN[q.deg]} の${what}は？`,
      board: null, hint: fb ? '' : mnemonicHint(q.seventh), body
    };
  },

  /**
   * 回答を判定する．
   * @param {object} q 問題
   * @param {string} v 押したボタンの値（コード名，または度数）
   * @returns {{ok:boolean, val:string, msg:string, extra:string}} 判定結果
   */
  judge(q, v) {
    strum(chordMidis(q.k, q.deg, q.seventh));
    const name = diatonicName(q.k, q.deg, q.seventh);
    const ok = q.kind === 'deg' ? +v === q.deg : v === name;
    const msg = `${keyName(q.k)} の ${romanLabel(q.deg, q.seventh)} は ${name}`;
    let extra = '';
    if (S().explain) {
      extra = `${diatonicList(q.k, q.seventh)}\n${q.seventh ? seventhRule(q.k, q.deg) : TRIAD_MNEMONIC}`;
    }
    return { ok, val: v, msg, extra };
  },

  /**
   * 間違えた問題の一覧用ラベル．
   * @param {object} q 問題
   * @returns {string} ラベル
   */
  miss(q) {
    return `${keyName(q.k)}：${romanLabel(q.deg, q.seventh)} = ${diatonicName(q.k, q.deg, q.seventh)}`;
  }
};

/**
 * 進行のコードを順に鳴らす．
 * @param {object} q 問題（k, prog）
 * @returns {void}
 */
function playProgression(q) {
  q.prog.degs.forEach((d, i) => setTimeout(() => strum(chordMidis(q.k, d, q.prog.seventh)), i * 900));
}

/**
 * 進行のコード名と，答えた度数のカードを並べる．
 * @param {object} q 問題
 * @param {boolean} done 全部答え終えたなら true（正解も表示する）
 * @returns {string} HTML 文字列
 */
function progressionCards(q, done) {
  const cards = q.prog.degs.map((d, i) => {
    const name = diatonicName(q.k, d, q.prog.seventh);
    let sub = '？';
    let cls = i === q.i && !done ? 'next' : '';
    if (i < q.answers.length) {
      const a = q.answers[i];
      const ok = a === d;
      cls = ok ? 'ok' : 'ng';
      sub = romanLabel(a, q.prog.seventh) + (ok || !done ? '' : ` → ${romanLabel(d, q.prog.seventh)}`);
    }
    return `<div class="pcard ${cls}"><b>${esc(name)}</b><small>${esc(sub)}</small></div>`;
  });
  return `<div class="pcards">${cards.join('')}</div>`;
}

/** 度数分析：キーとコード進行をコード名で示し，各コードの度数を順に答える． */
export const analysis = {

  /**
   * ヒント用に，残りをすべて正しく答えた状態にする（回答値は使わない）．
   * @param {object} q 問題（i, answers を更新する）
   * @returns {null} 回答値は無い
   */
  answerOf(q) {
    q.answers = q.prog.degs.slice();
    q.i = q.prog.degs.length;
    return null;
  },
  id: 'analysis', cat: 'diatonic', name: '度数分析', ic: '🧭', desc: 'コード進行を度数で読む（ツーファイブワン・王道進行など）',
  assist: chordAssistLabel,

  /**
   * 問題を作る．進行ごとの成績で重み付けし，キーはランダムに選ぶ．
   * @param {string|null} lastKey 直前の出題キー
   * @returns {object} 問題（prog, k, i, answers）
   */
  gen(lastKey) {
    const progs = PROGRESSIONS.filter(p => !p.seventh || seventhAllowed());
    const prog = wpick(progs, p => p.name, state.stats.analysis, lastKey);
    return { key: prog.name, prog, k: rand(naturalOnly(KEYS)), i: 0, answers: [] };
  },

  /**
   * 画面の内容を作る．
   * @param {object} q 問題
   * @param {object|null} fb フィードバック
   * @returns {object} 画面の構成要素
   */
  view(q, fb) {
    const hint = fb ? '' : (mnemonicHint(q.prog.seventh) || `${q.i + 1}つ目のコードの度数を選ぶ`);
    return {
      prompt: `${keyName(q.k)}：この進行を度数で読む`,
      board: null,
      under: progressionCards(q, !!fb) + '<button class="btn sub replay" data-act="replay">▶ 進行を鳴らす</button>',
      hint,
      body: degreeButtons(q.prog.seventh, null, null).replace(/<button /g, `<button ${fb ? 'disabled ' : ''}`)
    };
  },

  /**
   * 1つのコードの度数を答える．
   * @param {object} q 問題（i, answers を更新する）
   * @param {string} v 押した度数
   * @returns {boolean} 全部答え終えたら true
   */
  step(q, v) {
    const d = +v;
    strum(chordMidis(q.k, q.prog.degs[q.i], q.prog.seventh));
    q.answers.push(d);
    q.i++;
    return q.i >= q.prog.degs.length;
  },

  /**
   * 答え終えた問題を判定する（全部正しければ正解）．
   * @param {object} q 問題
   * @returns {{ok:boolean, val:number, msg:string, extra:string}} 判定結果
   */
  judge(q) {
    const wrong = q.prog.degs.filter((d, i) => q.answers[i] !== d).length;
    const romans = q.prog.degs.map(d => romanLabel(d, q.prog.seventh)).join('・');
    const extra = S().explain ? `${q.prog.name}：${romans}\n${diatonicList(q.k, q.prog.seventh)}` : '';
    return { ok: wrong === 0, val: wrong, msg: wrong ? `${wrong}つ違う（${q.prog.name}）` : `全部正解（${q.prog.name}）`, extra };
  },

  /**
   * 進行を鳴らす（▶ 鳴らす）．
   * @param {object} q 問題
   * @returns {void}
   */
  play(q) {
    playProgression(q);
  },

  /**
   * 間違えた問題の一覧用ラベル．
   * @param {object} q 問題
   * @returns {string} ラベル
   */
  miss(q) {
    const names = q.prog.degs.map(d => diatonicName(q.k, d, q.prog.seventh)).join(' ');
    return `${keyName(q.k)}：${names} → ${q.prog.degs.map(d => romanLabel(d, q.prog.seventh)).join(' ')}`;
  }
};

