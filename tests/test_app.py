"""Guitar Reps の E2E テスト.

ローカルサーバー（python -m http.server）でアプリを配信し, ヘッドレス Chromium で
スマホ幅（390px）の表示, 各モードの動作, 保存・移行, コンソールエラーの有無を検証する.
スクリーンショットは outputs/screenshots/ に保存する.

実行方法:
    .venv_e2e/bin/python -m pytest tests -q
"""
import json
import socket
import subprocess
import sys
import time
from pathlib import Path

import pytest
from playwright.sync_api import sync_playwright, Page

ROOT = Path(__file__).resolve().parent.parent
SHOTS = ROOT / "outputs" / "screenshots"
QUIZ_MODES = ["note", "find", "interval", "interval-find", "interval-note", "ear", "chord", "chord-tones", "chord-degree"]


def free_port() -> int:
    """空いている TCP ポート番号を返す.

    Returns:
        int: 使用可能なポート番号.
    """
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


@pytest.fixture(scope="session")
def base_url():
    """リポジトリ直下を配信するローカルサーバーを起動し, その URL を返す.

    Yields:
        str: 'http://localhost:{port}/' 形式の URL.
    """
    port = free_port()
    proc = subprocess.Popen(
        [sys.executable, "-m", "http.server", str(port), "--bind", "127.0.0.1"],
        cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    time.sleep(0.8)
    yield f"http://localhost:{port}/"
    proc.terminate()


@pytest.fixture(scope="session")
def browser():
    """自動再生を許可したヘッドレス Chromium を起動する.

    Yields:
        playwright.sync_api.Browser: ブラウザ.
    """
    with sync_playwright() as p:
        b = p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
        yield b
        b.close()


@pytest.fixture()
def page(browser, base_url):
    """390x844 のモバイル相当のページを作り, コンソールエラーを収集する.

    テスト終了時にコンソールエラー・ページ例外が無いことを検証する.

    Yields:
        Page: 新しいページ（属性 errors にエラーのリストを持つ）.
    """
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, has_touch=False)
    pg = ctx.new_page()
    errors = []
    pg.on("console", lambda m: errors.append(f"console.{m.type}: {m.text}") if m.type == "error" else None)
    pg.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
    pg.errors = errors
    pg.base = base_url
    yield pg
    ctx.close()
    assert errors == [], "\n".join(errors)


def shot(pg: Page, name: str, full: bool = False) -> None:
    """スクリーンショットを保存する.

    Args:
        pg (Page): 対象のページ.
        name (str): ファイル名（拡張子なし）.
        full (bool): ページ全体を撮る場合 True.
    """
    SHOTS.mkdir(parents=True, exist_ok=True)
    pg.screenshot(path=str(SHOTS / f"{name}.png"), full_page=full)


def goto(pg: Page, route: str = "") -> None:
    """アプリの指定ルートを開く.

    Args:
        pg (Page): 対象のページ.
        route (str): ハッシュのルート名（例: 'note'）.
    """
    pg.goto(pg.base + "#/" + route)
    pg.wait_for_selector("#view > *")


def set_settings(pg: Page, **kw) -> None:
    """localStorage の設定を書き換えてから再読み込みする（モードごとへの移行はしない）.

    Args:
        pg (Page): 対象のページ.
        **kw: 上書きする設定項目.
    """
    pg.evaluate(
        """kw => { const s = JSON.parse(localStorage.getItem('guitarReps.v1') || '{"v":1}');
                   s.settings = Object.assign(s.settings || {}, { perMode: true }, kw);   // テストでは既定値として全モードに効かせる
                   localStorage.setItem('guitarReps.v1', JSON.stringify(s)); }""",
        kw,
    )
    pg.reload()
    pg.wait_for_selector("#view > *")


def answer_once(pg: Page) -> None:
    """表示中の問題に1回答える（ボタン・タップ・複数選択のいずれにも対応）.

    Args:
        pg (Page): 出題画面を表示中のページ.
    """
    if pg.locator(".hit").count():
        pg.locator(".hit").first.click(force=True)
    elif pg.locator('[data-act="submit"]').count():
        btns = pg.locator(".ans")
        for i in (0, 4, 7):
            btns.nth(i).click()
        pg.click('[data-act="submit"]')
    else:
        pg.locator(".ans").first.click()
    pg.wait_for_selector(".fbmsg.ok, .fbmsg.ng")


def advance(pg: Page) -> None:
    """回答後に次の問題（または結果画面）へ進める. 解説が出ていれば「次へ」を押す.

    Args:
        pg (Page): フィードバックを表示中のページ.
    """
    nxt = pg.locator('[data-act="next"]')
    if nxt.count():
        nxt.click()
    pg.wait_for_function("!document.querySelector('.fbmsg.ok, .fbmsg.ng')", timeout=7000)


def stored(pg: Page) -> dict:
    """保存データを取得する.

    Returns:
        dict: localStorage の guitarReps.v1 を JSON として読んだもの.
    """
    return json.loads(pg.evaluate("localStorage.getItem('guitarReps.v1')") or "null")


def test_home_mobile(page):
    """ホームが 390px 幅で横スクロールなしに表示され, 全モードへのリンクがある."""
    goto(page)
    assert page.locator("a.mode").count() == 15
    assert page.evaluate("document.documentElement.scrollWidth") <= 390
    shot(page, "01_home", full=True)


def test_music_theory(page):
    """コードフォームの構成音が, コードの定義と一致する."""
    goto(page)
    res = page.evaluate(
        """async () => {
            const m = await import('./js/music.js');
            const bad = [];
            const vs = m.voicingsInRange(0, 15);
            for (const v of vs) {
              const want = m.CHORD_TYPES[v.type].tones.map(t => t[0]).sort((a,b)=>a-b).join(',');
              const got = [...new Set(v.notes.map(n => n.semi))].sort((a,b)=>a-b).join(',');
              if (want !== got || v.notes.some(n => !n.deg || n.f < 0)) bad.push(m.chordName(v.rootPc, v.type) + v.form + v.r);
            }
            return {n: vs.length, bad, am7: m.chordName(9, 'm7'),
                    pcs: m.chordPcs(0, 'm7'), e: m.voicing('maj', 'E', 0).rootPc};
        }"""
    )
    assert res["bad"] == []
    assert res["n"] > 100
    assert res["am7"] == "Am7"
    assert res["pcs"] == [0, 3, 7, 10]
    assert res["e"] == 4


@pytest.mark.parametrize("mode", QUIZ_MODES)
def test_quiz_modes(page, mode):
    """各モードをハッシュで直接開き, 3問答えると統計とレップ数が記録される."""
    goto(page, mode)
    shot(page, f"10_{mode}_question")
    for i in range(3):
        answer_once(page)
        if i == 0:
            shot(page, f"11_{mode}_feedback")
        advance(page)
    st = stored(page)
    total = sum(v["a"] for v in st["stats"][mode].values())
    assert total == 3
    assert sum(d["a"] for d in st["days"].values()) == 3
    assert page.evaluate("document.documentElement.scrollWidth") <= 390


def test_full_round_and_result(page):
    """10問のラウンドを最後まで解くと結果画面と履歴が出る. 2回目は直近平均と比較される."""
    goto(page)
    set_settings(page, perRound=10)
    goto(page, "interval")
    for rnd in range(2):
        if rnd:
            page.click('[data-act="again"]')
        for _ in range(10):
            answer_once(page)
            advance(page)
        page.wait_for_selector("text=の結果")
    assert page.locator("text=直近1回の平均").count() == 1
    shot(page, "20_result", full=True)
    assert len(stored(page)["rounds"]) == 2


def tap_session(page: Page, bpm: int, offs_beats: float, n_beats: int) -> None:
    """カウントイン後, 拍に合わせてパッドを自動タップする（タイミングは概算）.

    Args:
        page (Page): リズム演奏画面を表示中のページ.
        bpm (int): テンポ.
        offs_beats (float): 拍頭からタップするまでの拍数（裏拍なら 0.5）.
        n_beats (int): タップする拍数.
    """
    spb = 60 / bpm
    box = page.locator(".pad").bounding_box()
    x, y = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
    time.sleep(0.4 + 4 * spb + offs_beats * spb)
    start = time.perf_counter()
    for i in range(n_beats):
        while time.perf_counter() - start < i * spb:
            time.sleep(0.001)
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.up()


def test_rhythm_session(page):
    """リズム練習（裏拍, 160BPM, 4小節）を行うと結果が保存され, 進捗に推移が出る."""
    goto(page)
    set_settings(page, bpm=160, bars=4, pattern="off8")
    goto(page, "rhythm")
    shot(page, "30_rhythm_setup", full=True)
    page.click('[data-act="rstart"]')
    page.wait_for_selector(".pad")
    shot(page, "31_rhythm_play")
    # 各目標時刻の +10ms（偶数打）/ +50ms（奇数打）に相当する入力を与え, 最後の2打は入力しない.
    page.evaluate(
        """async () => {
            const r = await import('./js/rhythm.js');
            const s = r.currentSession();
            s.targets.slice(0, -2).forEach((tg, i) => r.onTap({audioTime: tg.t + (i % 2 ? 0.050 : 0.010)}));
            r.onTap({audioTime: s.targets[0].t + 0.5});   // どの目標にも近くない余分なタップ
        }"""
    )
    page.wait_for_selector("text=1打ごとのズレ", timeout=15000)
    shot(page, "32_rhythm_result", full=True)
    st = stored(page)
    assert len(st["rhythm"]) == 1
    r = st["rhythm"][0]
    assert r["n"] == 16 and r["pattern"] == "off8" and r["bpm"] == 160
    assert (r["perfect"], r["good"], r["miss"], r["extra"]) == (7, 7, 2, 1)
    assert abs(r["mean"] - 30) < 1 and abs(r["sd"] - 20) < 1
    goto(page, "progress")
    assert page.locator("svg.tchart").count() == 1
    shot(page, "40_progress", full=True)


BLOCK_AUDIO = """async () => {
    const a = await import('./js/audio.js');
    const ac = a.getCtx();
    await ac.suspend();
    window.__resume = AudioContext.prototype.resume;
    AudioContext.prototype.resume = function () { return Promise.resolve(); };
}"""

UNBLOCK_AUDIO = """() => { AudioContext.prototype.resume = window.__resume; }"""


def test_rhythm_waits_for_audio(page):
    """音の時計が動かないときは「準備…」で止まらず, やり直しの案内を出し, 再スタートで始められる."""
    goto(page)
    set_settings(page, bpm=120, bars=2, pattern="q")
    goto(page, "rhythm")
    page.evaluate(BLOCK_AUDIO)
    page.click('[data-act="rstart"]')
    page.wait_for_selector("text=音を準備しています", timeout=1000)
    page.wait_for_selector(".rblocked", timeout=4000)
    shot(page, "37_rhythm_audio_blocked")
    assert page.evaluate("async () => (await import('./js/rhythm.js')).currentSession()") is None
    page.evaluate(UNBLOCK_AUDIO)
    page.click('.rblocked [data-act="rstart"]')
    page.wait_for_selector(".pad", timeout=4000)
    page.wait_for_function(
        "() => !/準備/.test(document.body.innerText)", timeout=5000)


def test_rhythm_stall_watchdog(page):
    """練習中に音の時計が止まったら, 練習を止めてやり直しの案内を出す."""
    goto(page)
    set_settings(page, bpm=120, bars=8, pattern="q")
    goto(page, "rhythm")
    page.click('[data-act="rstart"]')
    page.wait_for_selector(".pad")
    page.evaluate(BLOCK_AUDIO)
    page.wait_for_selector(".rblocked", timeout=5000)
    assert page.evaluate("async () => (await import('./js/rhythm.js')).currentSession()") is None
    page.evaluate(UNBLOCK_AUDIO)


def test_interval_hint_matches_question(page):
    """度数当ての解説は, 出題された R と ● の形を図に描き, ● が R より低い音ならその旨を書く."""
    goto(page)
    res = page.evaluate(
        """async () => {
            const m = await import('./js/modes/interval.js');
            const q = { key: '2', r: { s: 1, f: 1 }, t: { s: 4, f: 5 }, iv: 2, near: [{ s: 4, f: 5 }, { s: 1, f: 3 }] };
            const fb = m.interval.judge(q, 2);
            const hint = m.intervalFind.answerOf(q);
            return { extra: fb.extra, fig: fb.fig, hint };
        }"""
    )
    assert "3本低い弦の4フレット先" in res["extra"]
    assert "R より低い音" in res["extra"]
    assert "qshape" in res["fig"] and "1弦" in res["fig"] and "4弦" in res["fig"]
    # 度数位置探しのヒントは, R より高い音で覚えやすい形（同じ弦の2F先）を選ぶ
    assert res["hint"] == {"s": 1, "f": 3}


def test_calibration(page):
    """キャリブレーションで測定した値を保存すると, 設定の遅延補正に反映される."""
    goto(page, "calibrate")
    page.click('[data-act="calstart"]')
    page.wait_for_selector(".pad")
    tap_session(page, 100, 0.0, 16)
    try:
        page.wait_for_selector('[data-act="calsave"]', timeout=8000)
    except Exception:
        raise AssertionError("calsave が出ない: " + page.inner_text("#view")[:400])
    shot(page, "33_calibration_result")
    v = int(page.get_attribute('[data-act="calsave"]', "data-v"))
    page.click('[data-act="calsave"]')
    page.wait_for_selector("text=遅延補正")
    assert stored(page)["settings"]["latency"] == v


def test_settings_export_import_reset(page, tmp_path):
    """設定の変更, 進捗の書き出し・読み込み・リセットが動作する."""
    goto(page, "note")
    answer_once(page)
    goto(page, "settings")
    page.click('[data-act="set"][data-k="naming"][data-v="ja"]')
    assert stored(page)["settings"]["naming"] == "ja"
    assert page.locator('[data-act="string"]').count() == 0          # 練習の設定はモードごとにだけ置く
    shot(page, "50_settings", full=True)

    with page.expect_download() as dl:
        page.click('[data-act="export"]')
    path = tmp_path / "backup.json"
    dl.value.save_as(path)
    data = json.loads(path.read_text())
    assert data["v"] == 1 and sum(v["a"] for v in data["stats"]["note"].values()) == 1

    page.on("dialog", lambda d: d.accept())
    page.click('[data-act="reset"]')
    assert stored(page)["stats"]["note"] == {}
    assert stored(page)["settings"]["naming"] == "ja"

    page.set_input_files("#importFile", str(path))
    page.wait_for_function("JSON.parse(localStorage.getItem('guitarReps.v1')).stats.note['1-0'] || Object.keys(JSON.parse(localStorage.getItem('guitarReps.v1')).stats.note).length")
    assert sum(v["a"] for v in stored(page)["stats"]["note"].values()) == 1


def test_legacy_migration(page):
    """プロトタイプのデータ（fretTrainer.v1）が新しい形式に取り込まれる."""
    page.goto(page.base)
    legacy = {
        "v": 1,
        "settings": {"min": 0, "max": 7, "strings": [1, 2, 3], "naming": "ja", "sound": False, "perRound": 30, "smart": True},
        "stats": {"note": {"1-3": {"a": 4, "c": 3, "t": 8000}}, "find": {}, "interval": {"7": {"a": 2, "c": 2, "t": 3000}}},
        "days": {"2026-12-20": {"a": 6, "c": 5}},
        "rounds": [{"mode": "note", "date": "2026-12-20", "n": 4, "c": 3, "ms": 8000}],
    }
    page.evaluate("d => { localStorage.clear(); localStorage.setItem('fretTrainer.v1', JSON.stringify(d)); }", legacy)
    page.goto(page.base + "#/progress")
    page.reload()
    page.wait_for_selector("text=総レップ数")
    page.evaluate("import('./js/store.js').then(m => m.save())")
    st = stored(page)
    assert st["settings"]["naming"] == "ja" and st["settings"]["max"] == 12      # 練習の設定はモードごとへ移る
    assert st["settings"]["modes"]["note"] == {"max": 7, "strings": [1, 2, 3], "perRound": 30}
    assert st["stats"]["note"]["1-3"]["a"] == 4
    assert "chord" in st["stats"] and st["rhythm"] == []
    assert page.locator("text=6").first.is_visible()


def test_pwa_assets(page):
    """manifest とアイコン, Service Worker が配信され, SW が登録される."""
    goto(page)
    for p in ["manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png", "sw.js"]:
        assert page.request.get(page.base + p).ok, p
    ok = page.evaluate("navigator.serviceWorker.ready.then(r => !!r.active)")
    assert ok


NATURAL_NAMES = {"C", "D", "E", "F", "G", "A", "B"}
OPEN_MIDI = {1: 64, 2: 59, 3: 55, 4: 50, 5: 45, 6: 40}
OPEN_NAME = {1: "E", 2: "B", 3: "G", 4: "D", 5: "A", 6: "E"}


def test_beginner_note(page):
    """「はじめて」プリセット: 幹音7択, 目印C, 開放弦の音名, 回答後の解説と「次へ」, 履歴の 🔰."""
    goto(page, "settings?m=note")
    page.click('[data-act="set"][data-k="assistPreset"][data-v="first"]')
    st = stored(page)["settings"]["modes"]["note"]
    assert (st["max"], st["naturalOnly"], st["landmark"], st["openLabels"]) == (7, True, "c", True)
    assert st["strings"] == [5, 6]
    shot(page, "60_settings_assist")
    goto(page)
    assert page.locator('a.mode[href="#/note"] small.own').count() == 1
    shot(page, "61_home_assist")
    set_settings(page, perRound=10)
    goto(page, "note")
    assert page.locator(".ans").count() == 12 and page.locator(".ans:not(.off)").count() == 7
    assert page.locator("svg.fb .openlab").count() == 6
    assert page.locator("svg.fb .mk.land").count() > 0
    shot(page, "62_note_assist_question")
    for i in range(10):
        page.click('[data-act="hint"]')   # 正解すると解説は出ないため, ヒントで解説を出す
        page.wait_for_selector(".explain")
        target = page.locator("svg.fb .mk.ok text, svg.fb .mk.ng text").last.text_content()
        assert target in NATURAL_NAMES, target
        ex = page.locator(".explain").text_content()
        assert any(w in ex for w in ("同じ音", "近くの", "同じ弦の")), ex
        if i == 0:
            shot(page, "63_note_assist_feedback")
        page.click('[data-act="next"]')
        if i < 9:
            page.wait_for_function("!document.querySelector('.explain')", timeout=2000)
    page.wait_for_selector("text=サポートあり")
    shot(page, "64_result_assist")
    assert stored(page)["rounds"][-1]["assist"] == "幹音のみ・目印C・6・5弦"
    # 開放弦（音名を表示中）と目印の C は出題されない
    for key in stored(page)["stats"]["note"]:
        s_, f_ = map(int, key.split("-"))
        assert f_ != 0, key
        assert s_ in (5, 6), key
        assert (OPEN_MIDI[s_] + f_) % 12 != 0, key
    goto(page, "progress")
    assert page.locator(".list .tag").count() == 1


def test_beginner_find_hides_answer(page):
    """位置探しで, 目印の音と, 開放弦の音名を表示中のその弦の開放弦の音は出題されない.

    目印「幹音」・幹音のみ OFF（♯♭だけを練習する設定）で検証する.
    """
    goto(page)
    set_settings(page, naturalOnly=False, landmark="natural", openLabels=True)
    goto(page, "find")
    for _ in range(6):
        prompt = page.locator(".prompt").text_content()
        s_ = int(prompt.split("弦")[0])
        asked = prompt.split("「")[1].split("」")[0]
        assert asked.split("/")[0] not in NATURAL_NAMES, asked
        assert asked != OPEN_NAME[s_]
        assert page.locator("svg.fb .mk.land").count() > 0
        page.locator(".hit").first.click(force=True)
        page.wait_for_selector(".explain")
        page.click('[data-act="next"]')
        page.wait_for_function("!document.querySelector('.explain')", timeout=2000)
    shot(page, "65_find_assist")


def test_assist_settings_combo(page):
    """幹音のみ ON では目印「幹音」を選べず, ON にした時点で目印「幹音」は「C・E・G」に切り替わる."""
    goto(page)
    set_settings(page, naturalOnly=False, landmark="natural")
    goto(page, "settings?m=note")
    assert page.locator('[data-k="landmark"][data-v="natural"]').is_enabled()
    page.click('[data-act="set"][data-k="naturalOnly"][data-v="true"]')
    st = stored(page)["settings"]["modes"]["note"]
    assert st["naturalOnly"] is True and st["landmark"] == "ceg"
    assert page.locator('[data-k="landmark"][data-v="natural"]').is_disabled()


def test_note_fallback_when_no_candidates(page):
    """出題候補が無くなる設定でも, エラーにならず出題される（条件を緩めて出題）."""
    goto(page)
    set_settings(page, naturalOnly=True, landmark="natural", strings=[6], min=0, max=3, openLabels=True)
    goto(page, "note")
    assert page.locator(".ans").count() == 12 and page.locator(".ans:not(.off)").count() == 7
    answer_once(page)


def test_step_path(page):
    """目印から正解までの道のり: 近いほうの向きへ幹音をたどり, ♯の音は最後に半音進む."""
    goto(page)
    res = page.evaluate(
        """async () => {
            const a = await import('./js/assist.js');
            const f = (x, y) => { const p = a.stepPath(x, y); return [p.dir, p.pcs, p.steps, p.naturals]; };
            return {cf: f(0, 5), cb: f(0, 11), ca: f(0, 9), dcs: f(2, 1), egs: f(4, 8), cg: f(0, 7)};
        }"""
    )
    assert res["cf"] == [1, [0, 2, 4, 5], [2, 2, 1], 3]
    assert res["cb"] == [-1, [0, 11], [1], 1]
    assert res["ca"] == [-1, [0, 11, 9], [1, 2], 2]
    assert res["dcs"] == [-1, [2, 1], [1], 0]
    assert res["egs"] == [1, [4, 5, 7, 8], [1, 2, 1], 2]
    assert res["cg"] == [-1, [0, 11, 9, 7], [1, 2, 2], 3]


def test_step_guide(page):
    """「はじめて」で音の距離ガイドが表示され, 回答後に解説の道のりがガイド上で色付けされる."""
    goto(page, "settings?m=note")
    page.click('[data-act="set"][data-k="assistPreset"][data-v="first"]')
    assert stored(page)["settings"]["modes"]["note"]["stepGuide"] is True
    goto(page, "note")
    assert page.locator("svg.steps .sn").count() == 12
    assert page.locator("svg.steps .arc").count() == 11
    assert page.locator("svg.steps .arc.half").count() == 3
    assert page.locator("svg.steps .on").count() == 0
    shot(page, "70_guide_question")
    page.click('[data-act="hint"]')   # 正解すると解説は出ないため, ヒントで解説を出す
    page.wait_for_selector(".explain")
    text = page.locator(".explain").text_content()
    assert "→" in text and "フレット" in text, text
    assert "同じ弦の" in text, text
    assert page.locator("svg.steps .arc.on").count() >= 1
    shot(page, "71_guide_feedback")
    goto(page, "settings?m=find")                 # プリセットはモードごとに選ぶ
    page.click('[data-act="set"][data-k="assistPreset"][data-v="first"]')
    goto(page, "find")
    assert page.locator("svg.steps").count() == 1
    goto(page, "interval")
    assert page.locator("svg.steps").count() == 0


def test_route_on_string(page):
    """道のりは正解と同じ弦の上で数え, 範囲内の目印か開放弦を出発点にし, 指板に道のりの印を付ける."""
    goto(page)
    set_settings(page, min=0, max=5, landmark="c", openLabels=True, explain=True)
    res = page.evaluate(
        """async () => {
            const a = await import('./js/assist.js');
            const f = (s, fr) => { const r = a.routeOnString(s, fr); return [r.from.kind, r.from.inRange, r.frets, r.pcs]; };
            return {d5: f(5, 5), g6: f(6, 3), f4: f(4, 3), as5: f(5, 1), b5: f(5, 2), marks: a.routeMarks(a.routeOnString(6, 3)).map(m => [m.s, m.f, m.cls])};
        }"""
    )
    assert res["d5"] == ["land", True, [3, 5], [0, 2]]
    assert res["g6"] == ["open", True, [0, 1, 3], [4, 5, 7]]
    assert res["f4"] == ["open", True, [0, 2, 3], [2, 4, 5]]
    assert res["as5"] == ["open", True, [0, 1], [9, 10]]
    assert res["b5"] == ["land", True, [3, 2], [0, 11]]
    assert res["marks"] == [[6, 0, "route start"], [6, 1, "route"]]
    # 開放弦の音名を出さず, 範囲内に目印も無いときは範囲外の目印から数える
    set_settings(page, min=0, max=5, landmark="c", openLabels=False, explain=True)
    res = page.evaluate(
        """async () => {
            const a = await import('./js/assist.js');
            const r = a.routeOnString(6, 3);
            return [r.from.inRange, r.frets, a.routeMarks(r).map(m => m.f), a.explainText(6, 3)];
        }"""
    )
    assert res[0] is False and res[1] == [8, 7, 5, 3]
    assert res[2] == [5]
    assert "同じ弦の C（8F，表示範囲外）から完全4度下" in res[3], repr(res[3])
    # 画面: 回答後に指板へ道のりの印が出る
    set_settings(page, min=0, max=5, landmark="c", openLabels=True, explain=True, stepGuide=True, naturalOnly=True)
    goto(page, "note")
    page.click('[data-act="hint"]')   # 正解すると解説は出ないため, ヒントで解説を出す
    page.wait_for_selector(".explain")
    assert page.locator("svg.fb .mk.route.start").count() == 1
    shot(page, "72_route_on_string")


def test_rhythm_plan(page):
    """ドリルの進行表: 問題数・BPM の範囲・両手の目標・課題のランダム・カウントインだけのクリック."""
    goto(page)
    res = page.evaluate(
        """async () => {
            const p = await import('./js/rhythm_plan.js');
            let x = 0.123;
            const rnd = () => (x = (x * 9301 + 0.49297) % 1);
            const o = {t0: 1, hands: true, tempo: 'drill', bpmMin: 70, bpmMax: 130, drillN: 8,
                       pattern: 'off8', rRandom: true, rClick: 'countin'};
            const plan = p.buildPlan(o, rnd);
            const fixed = p.buildPlan({t0: 0, hands: false, tempo: 'fixed', bpm: 120, bars: 4, pattern: 'e8', rClick: 'always'});
            return {
                bpms: plan.segs.map(s => s.bpm), pats: plan.segs.map(s => s.pat),
                gaps: plan.segs.slice(1).map((s, i) => +(s.start - plan.segs[i].end).toFixed(3)),
                left: plan.segs.map((s, i) => plan.targets.filter(t => t.seg === i && t.hand === 'L').length),
                clicks: plan.clicks.length, sorted: plan.targets.every((t, i, a) => !i || a[i - 1].t <= t.t),
                fixed: [fixed.segs.length, fixed.targets.length, fixed.clicks.length, fixed.targets.every(t => t.hand === 'R')],
            };
        }"""
    )
    assert len(res["bpms"]) == 8 and all(70 <= b <= 130 for b in res["bpms"])
    assert len(set(res["bpms"])) > 1
    assert "q" not in res["pats"] and all(a != b for a, b in zip(res["pats"], res["pats"][1:]))
    assert res["gaps"] == [1.2] * 7
    assert res["left"] == [8] * 8
    assert res["clicks"] == 8 * 4 + 1 and res["sorted"]          # +1 は終わりの合図
    assert res["fixed"] == [1, 32, 21, True]


def test_rhythm_hands_drill(page):
    """両手・ドリル（BPM 範囲 190〜200, 4問, クリックはカウントインだけ）を行い, 手ごと・問題ごとの結果が保存される."""
    goto(page)
    set_settings(page, pattern="off8", rClick="countin")
    goto(page, "rhythm")
    page.click('[data-act="rset"][data-k="rHands"][data-v="true"]')
    page.click('[data-act="rset"][data-k="rTempo"][data-v="drill"]')
    page.click('[data-act="rset"][data-k="drillN"][data-v="4"]')
    for _ in range(20):
        page.click('[data-act="bpm"][data-k="bpmMin"][data-v="5"]')
    st = stored(page)["settings"]
    assert st["bpmMin"] == 160 and st["bpmMax"] == 160, st   # 最低を上げると最高も追従する
    set_settings(page, bpmMin=190, bpmMax=200)
    goto(page, "rhythm")
    assert page.locator('[data-bpm="bpmMin"]').text_content() == "190"
    shot(page, "34_rhythm_drill_setup", full=True)
    page.click('[data-act="rstart"]')
    page.wait_for_selector(".pads2 .pad")
    assert page.locator(".pad[data-hand]").count() == 2
    shot(page, "35_rhythm_hands_play")
    # 左手は +10ms, 右手は +40ms で全目標を叩く
    page.evaluate(
        """async () => {
            const r = await import('./js/rhythm.js');
            const s = r.currentSession();
            s.targets.forEach(tg => r.onTap({audioTime: tg.t + (tg.hand === 'L' ? 0.010 : 0.040)}, tg.hand));
        }"""
    )
    page.wait_for_selector("text=問題ごとの結果", timeout=40000)
    assert page.locator("text=手ごとの結果").count() == 1
    assert page.locator("svg.dchart").count() == 2
    shot(page, "36_rhythm_hands_result", full=True)
    r = stored(page)["rhythm"][-1]
    assert r["drill"] and r["bpmMin"] == 190 and r["bpmMax"] == 200 and r["click"] == "countin"
    assert len(r["segs"]) == 4 and all(190 <= sg["bpm"] <= 200 for sg in r["segs"])
    assert r["hands"]["L"]["n"] == 32 and r["hands"]["L"]["perfect"] == 32 and abs(r["hands"]["L"]["mean"] - 10) < 1
    assert r["hands"]["R"]["n"] == 32 and r["hands"]["R"]["good"] == 32 and abs(r["hands"]["R"]["mean"] - 40) < 1
    goto(page)
    assert "両手" in page.locator('a.mode[href="#/rhythm"]').text_content()
    goto(page, "progress")
    assert page.locator("svg.tchart").count() == 1


def test_notation_generate(page):
    """リズム譜の生成: 各小節は16分16個ぶんで隙間がなく, 音符が2つ以上あり, 難しさに応じた音価だけが出る."""
    goto(page)
    res = page.evaluate(
        """async () => {
            const n = await import('./js/notation.js');
            let x = 0.37;
            const rnd = () => (x = (x * 9301 + 0.49297) % 1);
            const out = {};
            for (const lv of [1, 2, 3]) {
                const bars = n.generateScore(200, lv, rnd);
                out[lv] = {
                    ok: bars.every(b => { let p = 0; for (const it of b) { if (Math.abs(it.pos - p) > 1e-6) return false; p += it.dur; } return Math.abs(p - 16) < 1e-6; }),
                    notes: Math.min(...bars.map(b => b.filter(it => !it.rest).length)),
                    durs: [...new Set(bars.flat().map(it => (it.rest ? 'r' : '') + it.dur))].sort(),
                };
            }
            out.svg = n.scoreSvg(n.generateScore(2, 3, rnd), {cursor: true}).length > 100;
            return out;
        }"""
    )
    for lv in ("1", "2", "3"):
        assert res[lv]["ok"] and res[lv]["notes"] >= 2, (lv, res[lv])
    assert set(res["1"]["durs"]) <= {"2", "4", "8", "r4"}
    assert "6" in res["2"]["durs"] and "r2" in res["2"]["durs"] and "1" in res["2"]["durs"]   # 中級から16分
    assert "r1" not in res["2"]["durs"] and "r1" in res["3"]["durs"]                          # 16分休符は上級
    assert "1" in res["3"]["durs"] and "3" in res["3"]["durs"]
    assert res["svg"]


def test_rhythm_score_session(page):
    """リズム譜（上級, 4小節）: 譜面が表示され, 音符ごとに判定して色付けし, 結果に譜面全体が出る."""
    goto(page)
    set_settings(page, pattern="score", rLevel=3, rTempo="fixed", bars=4, bpm=100, rHands=False, rClick="always")
    goto(page, "score")
    assert page.locator('[data-k="rLevel"]').count() == 3
    page.click('[data-act="rstart"]')
    page.wait_for_selector(".scorebox svg.score")
    assert page.locator(".scorebox svg.score .ln").count() == 4   # 4小節すべてを4段の窓に表示する
    n = page.evaluate(
        """async () => {
            const r = await import('./js/rhythm.js');
            const s = r.currentSession();
            s.targets.slice(0, -2).forEach(tg => r.onTap({audioTime: tg.t + 0.005}, 'R'));
            return [s.targets.length, s.releases.reduce((a, rel) => a + rel.keys.length, 0)];
        }"""
    )
    n, conts = n
    assert page.locator(".scorebox .nt.perfect").count() >= 1
    shot(page, "37_rhythm_score_play")
    page.wait_for_selector("text=譜面の結果", timeout=20000)
    assert page.locator(".scorebox.result .nt.perfect").count() == n - 2
    assert page.locator(".scorebox.result .nt.miss").count() == 2 + conts   # タイで続く音符は離していないので miss
    shot(page, "38_rhythm_score_result", full=True)
    r = stored(page)["rhythm"][-1]
    assert r["pattern"] == "score" and r["level"] == 3 and r["n"] == n and r["perfect"] == n - 2


def test_chord_assist(page):
    """コードの種類「メジャー・マイナー」とヒント: 出題・選択肢・度数ボタンが絞られ, ルートに R とヒント, 解説に構成音が出る."""
    import re

    goto(page)
    set_settings(page, chordTypes="basic", chordHint=True, explain=True, perRound=10)
    goto(page, "chord")
    for i in range(3):
        names = page.locator(".ans").all_text_contents()
        assert all(re.fullmatch(r"[A-G][♯♭]?m?", n) for n in names), names
        assert page.locator("svg.fb .mk.root text").first.text_content() == "R"
        assert "ルート" in page.locator(".fbmsg").text_content()
        if i == 0:
            shot(page, "80_chord_hint")
        page.click('[data-act="hint"]')   # 正解すると解説は出ないため, ヒントで解説を出す
        page.wait_for_selector(".explain")
        assert "の構成音" in page.locator(".explain").text_content()
        if i == 0:
            shot(page, "81_chord_explain")
        page.click('[data-act="next"]')
        page.wait_for_function("!document.querySelector('.explain')", timeout=2000)
    goto(page, "chord-tones")
    prompt = page.locator(".prompt").text_content()
    assert re.fullmatch(r"[A-G][♯♭]?m? の構成音は？", prompt), prompt
    assert "ヒント" in page.locator(".fbmsg").text_content()
    shot(page, "82_chord_tones_hint")
    goto(page, "chord-degree")
    assert page.locator(".ans").count() == 4
    assert "ヒント" in page.locator(".fbmsg").text_content()
    # 綴り: 度数に合った文字で書く
    res = page.evaluate(
        """async () => {
            const a = await import('./js/assist.js');
            const m = await import('./js/music.js');
            const sp = (pc, t) => m.CHORD_TYPES[t].tones.map(([s, d]) => a.spellTone(pc, s, d)).join(' ');
            return [sp(0, 'm'), sp(3, 'maj'), sp(6, 'm'), sp(0, 'dim7'), sp(10, '7')];
        }"""
    )
    assert res == ["C E♭ G", "E♭ G B♭", "F♯ A C♯", "C E♭ G♭ B♭♭", "B♭ D F A♭"]


def test_settings_bool_saved_as_bool(page):
    """設定の ON/OFF は真偽値として保存される（OFF が文字列 'false' にならない）."""
    goto(page, "settings?m=chord")
    page.click('[data-act="set"][data-k="explain"][data-v="false"]')
    page.click('[data-act="set"][data-k="chordHint"][data-v="true"]')
    page.click('[data-act="set"][data-k="chordTypes"][data-v="seventh"]')
    st = stored(page)["settings"]["modes"]["chord"]
    assert st["explain"] is False and st["chordHint"] is True and st["chordTypes"] == "seventh"
    page.click('[data-act="set"][data-k="assistPreset"][data-v="first"]')
    st = stored(page)["settings"]["modes"]["chord"]
    assert (st["chordTypes"], st["chordHint"]) == ("basic", True)
    assert "assistPreset" not in st and "assistPreset" not in stored(page)["settings"]


def test_scale_pattern(page):
    """スケールの運指: 6弦3F の G メジャーは定番のポジション, 上行8音と下行7音の15音になる."""
    goto(page)
    res = page.evaluate(
        """async () => {
            const sc = await import('./js/modes/scale.js');
            const p = sc.scalePattern('major', 6, 3);
            const am = sc.scalePattern('minor', 5, 0);
            return {g: p.map(x => [x.s, x.f]), am: am.slice(0, 8).map(x => [x.s, x.f]),
                    names: sc.scaleNames(3, 'major'), mnames: sc.scaleNames(9, 'minor')};
        }"""
    )
    assert res["g"][:8] == [[6, 3], [6, 5], [5, 2], [5, 3], [5, 5], [4, 2], [4, 4], [4, 5]]
    assert len(res["g"]) == 15 and res["g"][8:] == res["g"][:7][::-1]
    assert res["am"] == [[5, 0], [5, 2], [5, 3], [4, 0], [4, 2], [4, 3], [3, 0], [3, 2]]
    assert res["names"] == ["E♭", "F", "G", "A♭", "B♭", "C", "D", "E♭"]
    assert res["mnames"] == ["A", "B", "C", "D", "E", "F", "G", "A"]


def play_scale(page, wrong_first: bool) -> None:
    """表示中のスケールの問題を, 運指どおりにタップして弾き終える.

    Args:
        page (Page): スケールの問題を表示中のページ.
        wrong_first (bool): 最初に1回だけ違う位置をタップするなら True.
    """
    prompt = page.locator(".prompt").text_content()
    s_, f_ = prompt.split("（")[1].split(" から")[0].replace("開放", "0F").split("弦")
    f_ = int(f_.rstrip("F"))
    typ = "minor" if "マイナー" in prompt else "major"
    seq = page.evaluate(
        "async ([t, s, f]) => (await import('./js/modes/scale.js')).scalePattern(t, s, f).map(x => [x.s, x.f])",
        [typ, int(s_), f_],
    )
    if wrong_first:
        s0, f0 = seq[0]
        page.locator(f'.hit[data-s="{s0}"][data-f="{f0 + 1}"]').click(force=True)
        assert page.locator("svg.fb .mk.ng").count() == 1
    for i, (s, f) in enumerate(seq):
        page.locator(f'.hit[data-s="{s}"][data-f="{f}"]').click(force=True)
        if i == 3:
            assert page.locator("svg.fb .mk.ok").count() == 4


def test_scale_mode(page):
    """スケール: ルートの位置を指定して出題し, 15音を弾き終えると判定される（ミスありは不正解）."""
    goto(page)
    set_settings(page, min=0, max=12, scaleNames=True, explain=True, naturalOnly=False, perRound=10)
    goto(page, "scale")
    assert page.locator("svg.fb .mk.root text").text_content() == "R"
    assert page.locator(".scalerow span").count() == 15
    shot(page, "90_scale_question")
    play_scale(page, wrong_first=True)
    page.wait_for_selector(".explain")
    assert "ミス 1回" in page.locator(".fbmsg").text_content()
    shot(page, "91_scale_done")
    page.click('[data-act="next"]')
    page.wait_for_function("!document.querySelector('.explain')", timeout=2000)
    play_scale(page, wrong_first=False)
    page.wait_for_selector(".fbmsg.ok")
    assert "ノーミス" in page.locator(".fbmsg").text_content()
    assert page.locator(".explain").count() == 0            # 正解のときは解説を出さない
    st = stored(page)["stats"]["scale"]
    assert sum(v["a"] for v in st.values()) == 2 and sum(v["c"] for v in st.values()) == 1
    # 狭い範囲（ポジションが入らない）でも 0〜12F に広げて出題できる
    set_settings(page, min=0, max=3, naturalOnly=True)
    goto(page, "scale")
    assert page.locator("svg.fb .fnum").count() >= 4


def test_theory_values(page):
    """理論の計算: ダイアトニック・コード名, 度数表記, セブンスの見つけ方, 5度順, 円のスケールの綴り."""
    goto(page)
    res = page.evaluate(
        """async () => {
            const t = await import('./js/theory.js');
            const c = await import('./js/modes/circle.js');
            return {
                g3: t.diatonicName(7, 2, false), f7: t.diatonicName(5, 6, false), bb5: t.diatonicName(10, 4, true),
                list: t.diatonicList(0, false), roman: [0,1,2,3,4,5,6].map(d => t.romanLabel(d, true)),
                r1: t.seventhRule(0, 0), r2: t.seventhRule(0, 1), r7: t.seventhRule(0, 6),
                fifths: t.fifthsOrder(c.scalePcs(0, 'major')), penta: t.fifthsOrder(c.scalePcs(7, 'majPenta')),
                dmaj: c.scaleSpelled(2, 'major'), amp: c.scaleSpelled(9, 'minPenta'), ebmaj: c.scaleSpelled(3, 'major'),
            };
        }"""
    )
    assert (res["g3"], res["f7"], res["bb5"]) == ("Bm", "Edim", "F7")
    assert res["list"] == "キー C：C・Dm・Em・F｜G・Am・Bdim"
    assert res["roman"] == ["IM7", "IIm7", "IIIm7", "IVM7", "V7", "VIm7", "VIIm7♭5"]
    assert "半音下 → M7" in res["r1"] and "全音下 → ♭7" in res["r2"] and "Bm7♭5" in res["r7"]
    assert res["fifths"] == [5, 0, 7, 2, 9, 4, 11]
    assert res["penta"] == [7, 2, 9, 4, 11]                 # G メジャー・ペンタ = 開放弦の5音
    assert res["dmaj"] == ["D", "E", "F♯", "G", "A", "B", "C♯"]
    assert res["amp"] == ["A", "C", "D", "E", "G"]
    assert res["ebmaj"] == ["E♭", "F", "G", "A♭", "B♭", "C", "D"]


def test_diatonic_mode(page):
    """ダイアトニック・コード: ヒントに「めままめ」, 解説にキーの一覧, 正解のボタンを押すと正解になる."""
    goto(page)
    set_settings(page, chordHint=True, explain=True, chordTypes="basic", perRound=10)
    goto(page, "diatonic")
    assert "めままめ" in page.locator(".fbmsg").text_content()
    shot(page, "92_diatonic_question")
    for _ in range(4):
        prompt = page.locator(".prompt").text_content()
        v = page.evaluate(
            """async (prompt) => {
                const t = await import('./js/theory.js');
                const keyName = prompt.split('：')[0].replace('キー ', '');
                const k = t.KEYS.find(x => t.degreeRoot(x, 0) === keyName);
                if (prompt.includes('は何度')) {
                    const name = prompt.split('：')[1].split(' は')[0];
                    return String([0,1,2,3,4,5,6].find(d => t.diatonicName(k, d, false) === name));
                }
                const deg = t.ROMAN.indexOf(prompt.split('：')[1].split(' の')[0]);
                return t.diatonicName(k, deg, false);
            }""",
            prompt,
        )
        page.locator(f'.ans[data-v="{v}"]').click()
        page.wait_for_selector(".fbmsg.ok")
        assert "正解" in page.locator(".fbmsg").text_content(), prompt
        assert page.locator(".explain").count() == 0
        page.wait_for_function("!document.querySelector('.fbmsg.ok')", timeout=3000)
    shot(page, "93_diatonic_next")
    # 不正解のときは解説（キーの一覧）を出す
    for i in range(6):                               # 不正解になるまで選択肢を変えて答える
        page.locator(".ans").nth(i % 2).click()
        page.wait_for_selector(".fbmsg.ok, .fbmsg.ng")
        if page.locator(".fbmsg.ng").count():
            break
        page.wait_for_function("!document.querySelector('.fbmsg.ok')", timeout=3000)
    page.wait_for_selector(".explain")
    assert "キー" in page.locator(".explain").text_content()


def test_analysis_mode(page):
    """度数分析: 進行のコードを順に度数で答え, 全部正しければ正解. 1つ違えば不正解."""
    goto(page)
    set_settings(page, explain=True, chordTypes="all", perRound=10)
    goto(page, "analysis")
    for round_ in range(2):
        prompt = page.locator(".prompt").text_content()
        names = page.locator(".pcard b").all_text_contents()
        degs = page.evaluate(
            """async ([prompt, names]) => {
                const t = await import('./js/theory.js');
                const keyName = prompt.split('：')[0].replace('キー ', '');
                const k = t.KEYS.find(x => t.degreeRoot(x, 0) === keyName);
                return names.map(n => [0,1,2,3,4,5,6].find(d => t.diatonicName(k, d, false) === n || t.diatonicName(k, d, true) === n));
            }""",
            [prompt, names],
        )
        if round_ == 0:
            shot(page, "94_analysis_question")
        for i, d in enumerate(degs):
            if round_ == 1 and i == 0:
                d = (d + 1) % 7                     # 2問目は1つ目をわざと間違える
            page.locator(f'.ans[data-v="{d}"]').click()
        page.wait_for_selector(".fbmsg.ok" if round_ == 0 else ".explain")
        msg = page.locator(".fbmsg").text_content()
        assert ("全部正解" in msg) == (round_ == 0), msg
        if round_ == 0:
            shot(page, "95_analysis_done")
            page.wait_for_function("!document.querySelector('.fbmsg.ok')", timeout=3000)
        else:
            page.click('[data-act="next"]')
            page.wait_for_function("!document.querySelector('.explain')", timeout=2000)


def test_circle_mode(page):
    """円でスケール: 円の上でスケールの音を選んで決定すると正解になり, 星形の線と解説が出る."""
    goto(page)
    set_settings(page, explain=True, scaleNames=True, naming="en", perRound=10)
    goto(page, "circle")
    assert page.locator("svg.circle .cn").count() == 12
    assert page.locator("svg.circle .cn.root").count() == 1
    prompt = page.locator(".prompt").text_content()
    pcs = page.evaluate(
        """async (prompt) => {
            const t = await import('./js/theory.js');
            const c = await import('./js/modes/circle.js');
            const a = await import('./js/assist.js');
            const root = prompt.split(' ')[0];
            const type = Object.keys(t.CIRCLE_SCALES).find(k => prompt.includes(t.CIRCLE_SCALES[k].name + 'の'));
            const r = [...Array(12).keys()].find(x => a.spellTone(x, 0, '1') === root);
            return c.scalePcs(r, type);
        }""",
        prompt,
    )
    for pc in pcs:
        page.locator(f'svg.circle .cn[data-v="{pc}"]').click()
    shot(page, "96_circle_selected")
    page.click('[data-act="submit"]')
    page.wait_for_selector(".fbmsg.ok")
    assert "正解" in page.locator(".fbmsg").text_content()
    assert page.locator("svg.circle .star").count() == 1
    assert page.locator(".explain").count() == 0
    # 不正解（1音足りない）のときは解説を出す
    page.wait_for_function("!document.querySelector('.fbmsg.ok')", timeout=3000)
    page.locator("svg.circle .cn").first.click()
    page.click('[data-act="submit"]')
    page.wait_for_selector(".explain")
    assert "一筆書き" in page.locator(".explain").text_content()
    shot(page, "97_circle_done")


def test_score_card_on_home(page):
    """ホームに「リズム譜」のカードがあり, 開くと課題がリズム譜になる. 「リズム」から開くと拍の課題に戻る."""
    goto(page)
    set_settings(page, pattern="off8")
    goto(page)
    card = page.locator('a.mode[href="#/score"]')
    assert card.count() == 1 and "リズム譜" in card.text_content()
    card.click()
    page.wait_for_selector('[data-k="rLevel"]')
    assert page.locator(".prompt").text_content() == "リズム譜"
    assert stored(page)["settings"]["pattern"] == "score"
    goto(page)
    page.locator('a.mode[href="#/rhythm"]').click()
    page.wait_for_selector('[data-act="rstart"]')
    assert stored(page)["settings"]["pattern"] == "off8"
    assert page.locator('[data-k="rLevel"]').count() == 0


def test_mode_settings(page):
    """モードごとの設定: 音名当てだけ6弦に限定でき, 他のモードは変わらない. 「初期値に戻す」で消える.
    アプリの設定画面には練習の設定が無く, 全モードの設定へのリンクが並ぶ."""
    goto(page, "settings?m=note")
    assert "音名当て の設定" in page.locator(".scopetitle").text_content()
    assert page.locator('[data-k="chordTypes"]').count() == 0
    assert page.locator('[data-k="naming"]').count() == 0
    assert page.locator('[data-act="clearMode"]').is_disabled()
    for n in (1, 2, 3, 4, 5):
        page.click(f'[data-act="string"][data-v="{n}"]')
    page.click('[data-act="set"][data-k="perRound"][data-v="30"]')
    st = stored(page)["settings"]
    assert st["modes"]["note"] == {"strings": [6], "perRound": 30}
    assert page.locator(".set .own").count() == 2
    shot(page, "90_mode_settings")
    assert page.locator('a.tolink[href="#/settings"]').count() == 1
    page.click('a.btn[href="#/note"]')
    page.wait_for_selector(".qtop")
    assert "/30" in page.locator(".qtop .muted").text_content()
    assert page.locator('.qtop a.gear[href="#/settings?m=note"]').count() == 1
    for _ in range(5):
        answer_once(page)
        page.locator('[data-act="next"]').click() if page.locator('[data-act="next"]').count() else None
        page.wait_for_function("!document.querySelector('.fbmsg.ok, .fbmsg.ng')", timeout=6000)
    assert all(k.startswith("6-") for k in stored(page)["stats"]["note"])
    goto(page, "find")
    assert "/20" in page.locator(".qtop .muted").text_content()
    # アプリの設定画面: 練習の設定は無く, 全モードの設定へのリンクがある
    goto(page, "settings")
    assert page.locator(".scopetitle").count() == 0
    assert page.locator('[data-k="naming"]').count() == 2
    assert page.locator('[data-act="string"], [data-k="perRound"], [data-k="assistPreset"]').count() == 0
    assert page.locator('.ovlist a[href^="#/settings?m="]').count() == 13
    assert "2項目" in page.locator('.ovlist a[href="#/settings?m=note"]').text_content()
    shot(page, "92_settings_overrides", full=True)
    goto(page, "settings?m=note")
    page.click('[data-act="clearMode"]')
    assert "note" not in stored(page)["settings"]["modes"]


def test_settings_migrate_to_per_mode(page):
    """以前の共通の設定は, 各モードの設定へ写して既定値に戻す（実際に使われる設定は変わらない）."""
    goto(page)
    page.evaluate("""() => localStorage.setItem('guitarReps.v1', JSON.stringify({ v: 1, settings: {
        perRound: 10, naturalOnly: true, naming: 'ja', modes: { note: { perRound: 30 } } }, stats: {} }))""")
    page.reload()
    page.wait_for_selector("#view > *")
    page.evaluate("async () => { const s = await import('./js/store.js'); s.save(); }")
    st = stored(page)["settings"]
    assert st["perMode"] is True and st["perRound"] == 20 and st["naturalOnly"] is False and st["naming"] == "ja"
    assert st["modes"]["note"] == {"perRound": 30, "naturalOnly": True}
    assert st["modes"]["chord"] == {"perRound": 10, "naturalOnly": True}



def test_mode_preset_only_relevant_keys(page):
    """モードを選んで「はじめて」を押すと, そのモードで使う項目だけが上書きされる."""
    goto(page, "settings?m=interval")
    page.click('[data-act="set"][data-k="assistPreset"][data-v="first"]')
    own = stored(page)["settings"]["modes"]["interval"]
    assert own == {"max": 7, "strings": [5, 6], "naturalOnly": True, "openLabels": True}   # 既定値と同じ min 0 は持たない
    assert page.locator('[data-k="assistPreset"][data-v="first"].on').count() == 1
    goto(page, "settings?m=ear")                     # 耳で度数は幹音のみだけが対象
    page.click('[data-act="set"][data-k="assistPreset"][data-v="first"]')
    assert stored(page)["settings"]["modes"]["ear"] == {"naturalOnly": True}


def test_interval_explain(page):
    """度数のモードの回答後に, 長・短・完全の説明（と度数当てでは指板の形）が出る."""
    goto(page)
    set_settings(page, explain=True)
    for mode in ("interval", "interval-find", "ear"):
        goto(page, mode)
        page.click(".hintbtn")                      # 正解のときは解説を出さないため，ヒントで解説を出す
        page.wait_for_selector(".explain")
        text = page.locator(".explain").text_content()
        assert "半音" in text and "覚えやすい形" in text, text
        if mode == "interval":
            assert "形：R から" in text, text
            shot(page, "91_interval_explain")


def test_interval_quality_text(page):
    """度数の種類の説明と指板の形の説明が正しい（長・短・完全・減, 2弦と3弦の間のずれの向き）."""
    goto(page)
    t = page.evaluate("""async () => {
        const m = await import('./js/modes/interval.js');
        return {
          M3: m.intervalQuality(4), m3: m.intervalQuality(3), P5: m.intervalQuality(7), d5: m.intervalQuality(6), o: m.intervalQuality(0),
          up: m.shapeText({s: 3, f: 5}, {s: 2, f: 5}), down: m.shapeText({s: 2, f: 5}, {s: 3, f: 4}), plain: m.shapeText({s: 6, f: 8}, {s: 5, f: 7})
        };
    }""")
    assert "半音4個" in t["M3"] and "C→E" in t["M3"] and "メジャー・スケールの3番目" in t["M3"] and "短3度（m3）" in t["M3"]
    assert "半音3個" in t["m3"] and "C→E♭" in t["m3"] and "長3度（M3）を半音下げた" in t["m3"]
    assert "半音7個" in t["P5"] and "完全" in t["P5"]
    assert "半音6個" in t["d5"] and "完全5度を半音下げた" in t["d5"]
    assert "半音12個" in t["o"]
    assert t["up"].startswith("形：R から1本高い弦の同じフレット") and "1フレット先（ボディ側）" in t["up"]
    assert "1本低い弦の1フレット手前" in t["down"] and "1フレット手前（ヘッド側）にずれる" in t["down"]
    assert t["plain"] == "形：R から1本高い弦の1フレット手前（ヘッド側）．"


def test_interval_target_spelling(page):
    """度数で音名: 答えを度数の数字に合った文字で綴る（C の短3度上は E♭ など）."""
    goto(page)
    r = page.evaluate("""async () => {
        const m = await import('./js/modes/interval.js');
        const f = (root, iv, dir) => { const t = m.intervalTarget(root, iv, dir); return [t.li, t.acc, t.pc]; };
        return {
          cm3: f([0, 0], 3, 1), bp5d: f([6, 0], 7, -1), fsM3: f([3, 1], 4, 1), dbm3d: f([1, -1], 3, -1),
          ed5: f([2, 0], 6, -1), cM7: f([0, 0], 11, 1), em2: f([2, 0], 1, 1)
        };
    }""")
    assert r["cm3"] == [2, -1, 3]      # E♭
    assert r["bp5d"] == [2, 0, 4]      # E
    assert r["fsM3"] == [5, 1, 10]     # A♯
    assert r["dbm3d"] == [6, -1, 10]   # B♭
    assert r["ed5"] == [5, 1, 10]      # E の減5度下は A♯（E D C B A の5つ目）
    assert r["cM7"] == [6, 0, 11]      # B
    assert r["em2"] == [3, 0, 5]       # F


def test_interval_note_mode(page):
    """度数で音名: 幹音のみでは7択で基準と答えが幹音, 解説に文字の数え方と半音の数が出る. 12音でも動く."""
    goto(page)
    set_settings(page, naturalOnly=True, explain=True, stepGuide=True, perRound=10)
    goto(page, "interval-note")
    assert page.locator(".ans").count() == 12 and page.locator(".ans:not(.off)").count() == 7
    prompt = page.locator(".prompt").text_content()
    assert prompt[0] in "CDEFGAB" and prompt[1] == " " and prompt.endswith("は？"), prompt
    assert page.locator("svg.steps").count() == 1
    page.click('[data-act="hint"]')   # 正解すると解説は出ないため, ヒントで解説を出す
    page.wait_for_selector(".explain")
    text = page.locator(".explain").text_content()
    assert "文字を数える" in text and "半音を数える" in text, text
    assert page.locator(".ans.ok").count() == 1
    shot(page, "93_interval_note")
    set_settings(page, naturalOnly=False, stepGuide=False)
    goto(page, "interval-note")
    assert page.locator(".ans").count() == 12
    answer_once(page)
    assert stored(page)["stats"]["interval-note"]


def test_sound_feel_explain(page):
    """耳で度数とコードの解説に聞こえ方が出る. 耳で度数で間違えたときは選んだ度数の聞こえ方も出る."""
    goto(page)
    set_settings(page, explain=True)
    t = page.evaluate("""async () => {
        const m = await import('./js/modes/interval.js');
        return { wrong: m.earExplain(4, 3), right: m.earExplain(7, 7) };
    }""")
    assert t["wrong"].startswith("聞こえ方：明るく") and "選んだ m3（短3度）は：暗く" in t["wrong"]
    assert "選んだ" not in t["right"] and "響きのまとめ" in t["right"]
    for mode in ("chord", "chord-tones", "chord-degree"):
        goto(page, mode)
        page.click(".hintbtn")   # 正解すると解説は出ないため, ヒントで解説を出す
        page.wait_for_selector(".explain")
        assert "聞こえ方：" in page.locator(".explain").text_content(), mode


def test_explain_layout_and_figures(page):
    """解説の「次へ」は文章の下に全幅で置かれ, 度数とコードの解説には図（半音の帯, 指板の形）が付く."""
    goto(page)
    set_settings(page, explain=True)
    for mode in ("interval", "interval-find", "interval-note", "ear"):
        goto(page, mode)
        page.click(".hintbtn")
        page.wait_for_selector(".explain")
        assert page.locator(".explain svg.fig.strip").count() == 1, mode
        assert page.locator(".explain svg.fig.shapes:not(.qshape)").count() == 1, mode
        assert "覚えやすい形" in page.locator(".explain").text_content(), mode
        ex = page.locator(".explain").bounding_box()
        nx = page.locator(".explain .next").bounding_box()
        assert nx["width"] > ex["width"] * 0.8 and nx["y"] > ex["y"] + ex["height"] / 2, mode
        if mode == "interval":
            shot(page, "94_interval_figures", full=True)
    goto(page, "chord")
    page.click(".hintbtn")
    page.wait_for_selector(".explain svg.fig.strip")
    assert page.locator("svg.fig.strip .cell.tone").count() >= 2


def test_interval_shapes(page):
    """覚えやすい形: k 本高い弦のフレット差は「半音数 − 5k」（P5 は1本高い弦の2F先, 2本高い弦の3F手前）."""
    goto(page)
    r = page.evaluate("""async () => {
        const m = await import('./js/figures.js');
        return { p5: m.intervalShapes(7), p4: m.intervalShapes(5), o: m.intervalShapes(0), m2: m.intervalShapes(1),
                 w: m.shapeWords({k: 1, df: 2}), w0: m.shapeWords({k: 0, df: 3}), w2: m.shapeWords({k: 2, df: -3}) };
    }""")
    assert r["p5"] == [{"k": 1, "df": 2}, {"k": 2, "df": -3}]
    assert {"k": 1, "df": 0} in r["p4"] and {"k": 0, "df": 5} in r["p4"]
    assert r["o"] == [{"k": 2, "df": 2}]
    assert r["m2"][0] == {"k": 0, "df": 1}
    assert r["w"] == "1本高い弦の2F先（n弦mF → n−1弦m+2F）"
    assert r["w0"] == "同じ弦の3F先（n弦mF → n弦m+3F）"
    assert r["w2"] == "2本高い弦の3F手前（n弦mF → n−2弦m−3F）"


def test_quit_confirm(page):
    """1問以上答えた後の「やめる」は確認を出し, 取り消すと練習を続ける. 0問のときは確認しない."""
    goto(page, "interval")
    msgs = []
    page.once("dialog", lambda d: (msgs.append(d.message), d.dismiss()))
    page.click(".quit:not(.gear)")
    assert not msgs and page.locator(".stats3").count() == 1
    goto(page, "interval")
    answer_once(page)
    page.once("dialog", lambda d: (msgs.append(d.message), d.dismiss()))
    page.click(".quit.gear")
    assert msgs and "中断" in msgs[0]
    assert page.locator(".qtop").count() == 1
    page.once("dialog", lambda d: d.accept())
    page.click(".quit:not(.gear)")
    page.wait_for_selector(".stats3")


def test_home_override_tag(page):
    """設定を変えたモードのカードに, 初期値と違う項目が表示される."""
    goto(page)
    set_settings(page, modes={"note": {"strings": [5, 6], "min": 0, "max": 7, "naturalOnly": True}})
    goto(page)
    tag = page.locator('a.mode[href="#/note"] small.own').text_content()
    assert tag == "● 6・5弦・開放〜7F・幹音のみ"
    assert page.locator('a.mode[href="#/find"] small.own').count() == 0
    assert "モードごとに設定" in page.locator("p.muted").last.text_content()


def test_interval_note_no_rare_spelling(page):
    """度数で音名: E♯, B♯, C♭, F♭ が答えになる問題は出題しない."""
    goto(page)
    bad = page.evaluate("""async () => {
        const m = await import('./js/modes/interval.js');
        const out = [];
        for (let i = 0; i < 400; i++) { const q = m.intervalNote.gen(null); out.push(m.intervalNote.miss(q)); }
        return out.filter(t => /→ (E♯|B♯|C♭|F♭)$/.test(t));
    }""")
    assert bad == []


def test_notation_ties(page):
    """リズム譜のタイ: 初級には無く, 中級は小節内, 上級は小節線をまたぐタイも出る. タイの次は必ずタイで続く音符."""
    goto(page)
    res = page.evaluate("""async () => {
        const n = await import('./js/notation.js');
        let x = 0.61;
        const rnd = () => (x = (x * 9301 + 0.49297) % 1);
        const out = {};
        for (const lv of [1, 2, 3]) {
            const bars = n.generateScore(200, lv, rnd);
            const flat = bars.flat();
            out[lv] = {
                ties: flat.filter(it => it.tie).length,
                barTies: bars.filter((b, i) => i > 0 && b[0].cont).length,
                paired: flat.every((it, i) => !it.tie || (flat[i + 1] && flat[i + 1].cont)),
                taps: Math.min(...bars.map(b => b.filter(it => !it.rest && !it.cont).length)),
            };
        }
        out.svg = (n.scoreSvg([[{pos: 0, dur: 4, tie: true}, {pos: 4, dur: 2, cont: true}, {pos: 6, dur: 2}, {pos: 8, dur: 8, tie: true}],
                               [{pos: 0, dur: 16, cont: true}]]).match(/class="tie"/g) || []).length;
        return out;
    }""")
    assert res["1"]["ties"] == 0
    assert res["2"]["ties"] > 0 and res["2"]["barTies"] == 0
    assert res["3"]["barTies"] > 0
    assert all(res[lv]["paired"] and res[lv]["taps"] >= 2 for lv in ("1", "2", "3")), res
    assert res["svg"] == 3     # 小節内の弧, 段の右端へ向かう弧, 次の段の左端からの弧


def test_rhythm_plan_ties(page):
    """タイの離す目標: 時刻はつながった最後の音符の終わり. 終わりの合図は最後の小節の次の1拍目で, その後に終了する."""
    goto(page)
    res = page.evaluate("""async () => {
        const p = await import('./js/rhythm_plan.js');
        let x = 0.21;
        const rnd = () => (x = (x * 9301 + 0.49297) % 1);
        const plan = p.buildPlan({t0: 0, hands: false, tempo: 'fixed', bpm: 120, bars: 16, pattern: 'score', rLevel: 3, rClick: 'always'}, rnd);
        const sg = plan.segs[0];
        const chk = plan.targets.filter(t => t.rel).map(t => {
            const [si, b, i] = t.key.split('-').map(Number);
            let bb = b, ii = i, it = sg.score[bb][ii];
            while (it.tie) { ii++; if (ii >= sg.score[bb].length) { bb++; ii = 0; } it = sg.score[bb][ii]; }
            const end = sg.start + (p.COUNT_IN + bb * 4 + (it.pos + it.dur) / 4) * sg.spb;
            return Math.abs(end - t.rel.t) < 1e-9 && t.rel.keys[t.rel.keys.length - 1] === `${si}-${bb}-${ii}`;
        });
        const fin = plan.clicks.filter(c => c.fin);
        return { n: chk.length, ok: chk.every(Boolean), conts: plan.targets.some(t => t.key && sg.score[t.key.split('-')[1]][t.key.split('-')[2]].cont),
                 fin: fin.map(c => c.t), segEnd: sg.end, end: plan.end, rels: plan.releases.length };
    }""")
    assert res["n"] > 0 and res["ok"] and res["rels"] == res["n"]
    assert not res["conts"]                    # タイで続く音符は叩く目標にしない
    assert res["fin"] == [res["segEnd"]]
    assert res["end"] >= res["segEnd"] + 0.8 - 1e-9


def test_rhythm_tie_hold(page):
    """タイの長押し: 正しく離すと OK, 早く離すと Miss. 結果にタイの長押しの集計が出て保存される."""
    goto(page)
    set_settings(page, pattern="score", rLevel=2, rTempo="fixed", bars=8, bpm=200, rHands=False, rClick="always")
    for _ in range(6):
        goto(page, "score")
        page.click('[data-act="rstart"]')
        page.wait_for_selector(".scorebox svg.score")
        n = page.evaluate("async () => (await import('./js/rhythm.js')).currentSession().releases.length")
        if n >= 2:
            break
    assert n >= 2
    page.evaluate(
        """async () => {
            const r = await import('./js/rhythm.js');
            const s = r.currentSession();
            let k = 0;
            for (const tg of s.targets) {
                r.onTap({audioTime: tg.t + 0.005}, 'R');
                if (!tg.rel) continue;
                r.onRelease({audioTime: k++ === 0 ? tg.rel.t - 0.3 : tg.rel.t + 0.02}, 'R');
            }
        }"""
    )
    page.wait_for_selector("text=譜面の結果", timeout=30000)
    assert f"0 / {n}" not in page.locator(".tieres").text_content()
    assert f"{n - 1} / {n}" in page.locator(".tieres").text_content()
    r = stored(page)["rhythm"][-1]
    assert r["ties"] == {"n": n, "ok": n - 1}
    assert r["perfect"] == r["n"]               # 叩くタイミングの集計には離す判定を含めない


def test_home_gears(page):
    """ホームの各カードに ⚙ があり, 出題モードはそのモードの設定, リズムは準備画面を開く."""
    goto(page)
    assert page.locator(".modewrap .mgear").count() == 15
    page.click('.mgear[href="#/settings?m=chord"]')
    page.wait_for_selector(".scopetitle")
    assert "コード名当て の設定" in page.locator(".scopetitle").text_content()
    goto(page)
    assert page.locator('.mgear[href="#/score"]').count() == 1
    assert page.evaluate("document.documentElement.scrollWidth") <= 390


def test_notation_tuplets_flags(page):
    """3連符（中級は8分, 上級は4分も）と, 連桁を旗にしたまとまり（中級以上, 3連符は除く）が出る. 描画に「3」が付く."""
    goto(page)
    res = page.evaluate("""async () => {
        const n = await import('./js/notation.js');
        let x = 0.77;
        const rnd = () => (x = (x * 9301 + 0.49297) % 1);
        const out = {};
        for (const lv of [1, 2, 3]) {
            const flat = n.generateScore(200, lv, rnd).flat();
            out[lv] = { t8: flat.filter(it => it.tup && !it.tq).length, tq: flat.filter(it => it.tq).length,
                        flag: flat.filter(it => it.flag).length, flagTup: flat.filter(it => it.flag && it.tup).length };
        }
        const t8 = n.CELLS.t8.items, tq = n.CELLS.tq.items;
        out.svg8 = (n.scoreSvg([[...t8, ...n.CELLS.h.items.map(it => ({...it, pos: 4})), {pos: 12, dur: 4}]]).match(/class="tn"/g) || []).length;
        out.svgq = (n.scoreSvg([[...tq, {pos: 8, dur: 8}]]).match(/class="tb"/g) || []).length;
        out.flagSvg = (n.scoreSvg([[{pos: 0, dur: 2, flag: true}, {pos: 2, dur: 2, flag: true}, {pos: 4, dur: 12}]]).match(/class="bm"/g) || []).length;
        return out;
    }""")
    assert res["1"] == {"t8": 0, "tq": 0, "flag": 0, "flagTup": 0}
    assert res["2"]["t8"] > 0 and res["2"]["tq"] == 0 and res["2"]["flag"] > 0
    assert res["3"]["tq"] > 0 and res["3"]["flag"] > 0
    assert res["2"]["flagTup"] == 0 and res["3"]["flagTup"] == 0
    assert res["svg8"] == 1 and res["svgq"] == 1
    assert res["flagSvg"] == 0     # 旗で書くまとまりは連桁を描かない


def test_home_favorites(page):
    """☆ でお気に入りに登録すると一番上の「お気に入り」に並び, 元のカテゴリから消える. もう一度押すと戻る."""
    goto(page)
    page.click('.mfav[data-id="chord"]')
    assert stored(page)["settings"]["favorites"] == ["chord"]
    first = page.locator(".stack").first
    assert page.locator("h2").first.text_content() == "★ お気に入り"
    assert first.locator('a.mode[href="#/chord"]').count() == 1
    assert page.locator('a.mode[href="#/chord"]').count() == 1
    assert page.locator('.mfav.on[data-id="chord"]').count() == 1
    page.click('.mfav[data-id="score"]')
    assert stored(page)["settings"]["favorites"] == ["chord", "score"]
    shot(page, "95_home_favorites")
    page.click('.mfav[data-id="chord"]')
    assert stored(page)["settings"]["favorites"] == ["score"]
    assert page.locator("a.mode").count() == 15


def test_score_points(page):
    """1問の得点: 不正解0点, 目標時間以内100点, 目標の2倍で75点, 3倍以上で50点. 評価は S/A/B/C."""
    goto(page)
    r = page.evaluate("""async () => {
        const q = await import('./js/quiz.js');
        return { ng: q.questionPoints(false, 500, 3), fast: q.questionPoints(true, 2900, 3), mid: q.questionPoints(true, 6000, 3),
                 slow: q.questionPoints(true, 9000, 3), slower: q.questionPoints(true, 30000, 3),
                 ranks: [95, 90, 89, 75, 74, 60, 59, 0].map(q.rankOf), goal: [q.timeGoal('note'), q.timeGoal('scale'), q.timeGoal('xx')] };
    }""")
    assert (r["ng"], r["fast"], r["mid"], r["slow"], r["slower"]) == (0, 100, 75, 50, 50)
    assert r["ranks"] == ["S", "S", "A", "A", "B", "B", "C", "C"]
    assert r["goal"] == [2.5, 15, 4]


def test_round_score(page):
    """ラウンドの結果にスコアと評価が出て, 履歴にスコアが保存され, ホームのカードに直近のスコアが出る."""
    goto(page)
    set_settings(page, perRound=10, explain=False)
    goto(page, "interval")
    for _ in range(10):
        answer_once(page)
        if _ == 0:
            assert "点・" in page.locator(".fbmsg").text_content() or page.locator(".fbmsg.ng").count() == 1
        advance(page)
    page.wait_for_selector(".scoreline .rank")
    rd = stored(page)["rounds"][-1]
    assert 0 <= rd["sc"] <= 100
    assert page.locator(".scoreline .big").text_content() == f"{rd['sc']}点"
    shot(page, "96_round_score", full=True)
    goto(page)
    assert f"直近 {rd['sc']}点" in page.locator('a.mode[href="#/interval"] .acc').text_content()


HINT_MODES = ["note", "find", "interval", "interval-find", "interval-note", "ear", "chord", "chord-tones",
              "chord-degree", "scale", "diatonic", "analysis", "circle"]


@pytest.mark.parametrize("mode", HINT_MODES)
def test_hint_button(page, mode):
    """ヒントを押すと解説の設定が無効でも正解と解説が出て, 不正解として記録され, 「次へ」まで進まない."""
    goto(page)
    set_settings(page, perRound=2, explain=False)
    goto(page, mode)
    page.wait_for_selector(".hintbtn")
    page.click(".hintbtn")
    page.wait_for_selector(".fbmsg.hintmsg")
    assert "不正解として記録" in page.locator(".fbmsg").text_content()
    assert page.locator(".hintbtn:not([disabled])").count() == 0
    if mode in ("note", "interval", "interval-note", "chord", "interval-find"):
        shot(page, f"97_hint_{mode}", full=True)
    assert page.locator(".explain").count() == 1, "解説が出ていない"
    page.wait_for_timeout(2500)
    assert page.locator(".fbmsg.hintmsg").count() == 1, "ヒントの表示中に自動で進んだ"
    st = stored(page)
    day = list(st["days"].values())[-1]
    assert day["a"] == 1 and day["c"] == 0
    page.click("[data-act=next]")
    page.wait_for_function("!document.querySelector('.fbmsg.hintmsg')")
    assert page.locator(".hintbtn:not([disabled])").count() == 1
    # 次の問題は解説の設定（無効）に戻る
    page.click(".hintbtn")
    page.wait_for_selector(".fbmsg.hintmsg")
    page.click("[data-act=next]")
    page.wait_for_selector(".scoreline .rank")
    rd = stored(page)["rounds"][-1]
    assert rd["n"] == 2 and rd["c"] == 0 and rd["sc"] == 0


def test_book_interval(page):
    """ホームの 📖 から度数当ての教本を開く. 1枚目は目次で, タップ・スワイプ・矢印・キー・目次でカードをめくれる."""
    goto(page)
    assert page.locator(".mbook:not(.none)").count() == 15
    assert page.locator(".mtools").count() == page.locator(".modewrap").count()
    page.click('.mbook[href="#/book?m=interval"]')
    page.wait_for_selector(".bkcard")
    n = page.locator(".bkcard").count() - 1          # 目次を除いた枚数
    assert n >= 10
    num = lambda: page.locator(".bkn").text_content()
    assert num() == "目次"
    assert page.locator(".bktoc button").count() == n
    shot(page, "98_book_toc")
    # 目次から指定のカードへ
    page.locator(".bktoc button").nth(5).click()
    page.wait_for_function(f"document.querySelector('.bkn').textContent === '6/{n}'")
    page.wait_for_timeout(600)
    shot(page, "98_book_board")
    page.click("[data-act=bktoc]")
    page.wait_for_function("document.querySelector('.bkn').textContent === '目次'")
    page.wait_for_timeout(600)
    # 右側をタップ → 次へ，左側をタップ → 前へ
    box = page.locator(".bkcard").nth(0).bounding_box()
    page.mouse.click(box["x"] + box["width"] * 0.8, box["y"] + 30)
    page.wait_for_function("document.querySelector('.bkn').textContent.startsWith('1/')")
    page.wait_for_timeout(600)
    shot(page, "98_book_first")
    box = page.locator(".bkcard").nth(1).bounding_box()
    page.mouse.click(box["x"] + box["width"] * 0.1, box["y"] + 200)
    page.wait_for_function("document.querySelector('.bkn').textContent === '目次'")
    # スワイプ（横スクロール）
    page.evaluate("(()=>{const t=document.querySelector('.bktrack'); t.scrollLeft = t.clientWidth * 5;})()")
    page.wait_for_function("document.querySelector('.bkn').textContent.startsWith('5/')")
    assert page.locator(".bkdots i.on").get_attribute("data-i") == "5"
    # 矢印ボタンとキー
    page.click("[data-act=bknext]")
    page.wait_for_function("document.querySelector('.bkn').textContent.startsWith('6/')")
    page.keyboard.press("ArrowLeft")
    page.wait_for_function("document.querySelector('.bkn').textContent.startsWith('5/')")
    page.locator(".bkdots i").nth(n).click()
    page.wait_for_function(f"document.querySelector('.bkn').textContent === '{n}/{n}'")
    page.wait_for_function("document.querySelector('[data-act=bknext]').disabled")
    # カードの幅がそろっている（図の大きさでずれない）
    widths = page.evaluate("[...document.querySelectorAll('.bkcard')].map(c => c.getBoundingClientRect().width)")
    assert max(widths) - min(widths) < 1
    # ギターの知識だけを書く（アプリの操作や機能の話を含めない）
    text = page.locator(".bktrack").text_content()
    for w in ("タップ", "モード", "設定", "ボタン", "問題", "練習を", "アプリ", "スコア", "ヒント"):
        assert w not in text, w
    page.click(".bktop .quit")
    page.wait_for_selector(".mbook:not(.none)")


BOOK_IDS = ["note", "find", "interval", "interval-find", "interval-note", "ear", "chord", "chord-tones",
            "chord-degree", "scale", "diatonic", "analysis", "circle", "rhythm", "score"]


def test_all_books(page):
    """すべてのコースの教本が開け, 1枚目が目次で, カードの幅がそろい, アプリ固有の話を含まない."""
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    goto(page)
    for id in BOOK_IDS:
        assert page.locator(f'.mbook[href="#/book?m={id}"]').count() == 1, id
    for id in BOOK_IDS:
        goto(page, f"book?m={id}")
        page.wait_for_selector(".bkcard")
        n = page.locator(".bkcard").count() - 1
        assert n >= 6, id
        assert page.locator(".bktoc button").count() == n, id
        assert page.locator(".bktoc li.part").count() >= 2, id
        widths = page.evaluate("[...document.querySelectorAll('.bkcard')].map(c => c.getBoundingClientRect().width)")
        assert max(widths) - min(widths) < 1, id
        text = page.locator(".bktrack").text_content()
        for w in ("タップ", "モード", "設定", "ボタン", "問題", "練習を", "アプリ", "スコア", "ヒント", "undefined", "NaN"):
            assert w not in text, (id, w)
    assert not errors, errors


def test_book_unknown_mode(page):
    """教本の無いモードを指定したらホームへ戻る."""
    goto(page, "book?m=calibrate")
    page.wait_for_selector(".mode")
    assert page.locator(".book").count() == 0


def test_explain_only_when_wrong_and_tap_to_next(page):
    """正解のときは解説を出さずに次へ進み, 不正解のときは解説を出す. 解説のどこを押しても次の問題へ進む."""
    goto(page)
    set_settings(page, explain=True, perRound=40)
    goto(page, "note")
    seen = set()
    for _ in range(30):
        page.locator(".ans").first.click()
        page.wait_for_selector(".fbmsg.ok, .fbmsg.ng")
        if page.locator(".fbmsg.ok").count():
            assert page.locator(".explain").count() == 0
            seen.add("ok")
            page.wait_for_function("!document.querySelector('.fbmsg.ok')", timeout=3000)
        else:
            page.wait_for_selector(".explain")
            seen.add("ng")
            n0 = page.locator(".qtop .muted").text_content()
            page.locator(".explain").click(position={"x": 30, "y": 15})   # 「次へ」以外の文章の部分
            page.wait_for_function("!document.querySelector('.explain')", timeout=1500)
            assert page.locator(".fbmsg.ng").count() == 0, n0
        if seen == {"ok", "ng"}:
            break
    assert seen == {"ok", "ng"}


def test_scale_positions_shapes(page):
    """スケールのポジションは, 定番の形（各弦2音のペンタ, ペンタ＋2音の7音スケール）になる."""
    goto(page)
    res = page.evaluate(
        """async () => {
            const m = await import('./js/positions.js');
            const rows = p => [1, 2, 3, 4, 5, 6].map(s => p.pts.filter(q => q.s === s).map(q => q.f).sort((a, b) => a - b).join(','));
            return {
                pmin: m.scalePositions('pmin', 9).map(rows),
                major: m.scalePositions('major', 9).map(rows),
                minor1: rows(m.scalePositions('minor', 9)[0]),
                shapes: m.scalePositions('major', 9).map(p => p.shape)
            };
        }"""
    )
    # A マイナー・ペンタのポジション1（5F）とポジション4（開放）
    assert res["pmin"][0] == ["5,8", "5,8", "5,7", "5,7", "5,7", "5,8"]
    assert res["pmin"][3] == ["0,3", "1,3", "0,2", "0,2", "0,3", "0,3"]
    # A メジャーの E フォーム（4〜7F）と A ナチュラル・マイナーのポジション1
    assert res["major"][0] == ["4,5,7", "5,7", "4,6,7", "4,6,7", "4,5,7", "4,5,7"]
    assert res["minor1"] == ["5,7,8", "5,6,8", "4,5,7", "5,7", "5,7,8", "5,7,8"]
    assert res["shapes"] == ["E", "D", "C", "A", "G"]
    # 7音のスケールのポジションは, どれも 6弦×2〜3音で, 同じ音を2度置かない
    for p in res["major"]:
        n = sum(len(r.split(",")) for r in p)
        assert 15 <= n <= 18, p


def test_scale_positions_page_and_overlay(page):
    """ポジション表は単独ページで切り替えられ, スケール練習からは問題を保ったまま重ねて開ける."""
    goto(page, "positions?t=pmin&k=9")
    page.wait_for_selector(".poscol")
    assert page.locator(".postabs button").count() == 4
    assert page.locator(".pos").count() == 5
    assert "A マイナー・ペンタトニック" in page.locator(".poscol h2").text_content()
    page.click('[data-act="pos-t"][data-v="major"]')
    page.click('[data-act="pos-k"][data-v="0"]')
    assert "C メジャー・スケール" in page.locator(".poscol h2").text_content()
    assert page.locator(".pos svg.fb .mk.add").count() > 0
    page.click('[data-act="pos-l"][data-v="name"]')
    assert page.locator(".pos svg.fb .mk text", has_text="F").count() > 0
    shot(page, "95_scale_positions", full=True)
    # スケール練習から開く: 問題のスケールとキーで開き, 閉じると同じ問題に戻る
    goto(page, "scale")
    prompt = page.locator(".prompt").text_content()
    page.click('[data-act="column"]')
    page.wait_for_selector(".posov .poscol")
    key = prompt.split(" ")[0]
    assert page.locator(".posov h2").text_content().startswith(key)
    page.click('[data-act="pos-close"]')
    assert page.locator(".posov").count() == 0
    assert page.locator(".prompt").text_content() == prompt
    page.click('[data-act="column"]')
    page.keyboard.press("Escape")
    assert page.locator(".posov").count() == 0
    # 教本からリンクで開ける
    goto(page, "book?m=scale")
    assert page.locator('.bkcard a[href^="#/positions"]').count() == 1


def test_score_page_waits_for_last_notes(page):
    """リズム譜は次の2小節を見せておき, ページの音符を弾き終えて次のページに入ってからスライドする."""
    goto(page)
    res = page.evaluate(
        """async () => {
            const r = await import('./js/rhythm.js');
            const spb = 0.5;
            const tg = { t: 7.75 * spb, win: 0.15, d: null };           // 2小節目の4拍目の最後の16分
            const rel = { t: 8 * spb, done: false };                     // 小節線まで伸ばすタイの終わり
            const s = { segs: [{ playStart: 0, spb, score: [[], [], [], [], []] }], tmap: new Map([['0-1-3', tg]]), relmap: new Map() };
            const out = {};
            out.lastBeat = r.scorePageAt(s, 0, 7.5 * spb);               // 最後の拍：まだスライドしない
            out.lateWin = r.scorePageAt(s, 0, 8 * spb + 0.01);           // 次の小節に入ったが，遅れて叩ける窓の中
            out.missed = r.scorePageAt(s, 0, 7.75 * spb + 0.2);          // 叩かずに窓を過ぎた
            tg.d = 0;
            out.hit = r.scorePageAt(s, 0, 8 * spb + 0.01);               // 叩いた後に次の小節へ
            s.tmap = new Map(); s.relmap = new Map([['0-1-4', rel]]);
            out.tie = r.scorePageAt(s, 0, 8 * spb + 0.1);                // タイを離す前
            rel.done = true;
            out.released = r.scorePageAt(s, 0, 8 * spb + 0.1);           // 離した後
            s.relmap = new Map();
            out.before = r.scorePageAt(s, 0, -1);                        // カウント中
            out.page3 = r.scorePageAt(s, 0, 16.5 * spb);                 // 5小節目（最後のページ）
            out.after = r.scorePageAt(s, 0, 21 * spb);                   // 終わった後
            return out;
        }"""
    )
    assert res == {"lastBeat": 0, "lateWin": 0, "missed": 1, "hit": 1, "tie": 0, "released": 1,
                   "before": 0, "page3": 2, "after": 2}, res


def test_score_window_slides(page):
    """演奏中のリズム譜は4段（今の2小節と次の2小節）を見せ, ページが進むと上へスライドする."""
    goto(page)
    set_settings(page, bpm=200, bars=4, pattern="score", rLevel=1, rRandom=False)
    goto(page, "score")
    page.click('[data-act="rstart"]')
    page.wait_for_selector(".scorewin svg.score")
    info = page.evaluate("""() => {
        const w = document.querySelector('.scorewin').getBoundingClientRect();
        const svg = document.querySelector('.scoreslide svg').getBoundingClientRect();
        return { win: w.height, svg: svg.height, rows: document.querySelectorAll('.scoreslide svg .bar, .scoreslide svg g[data-bar]').length };
    }""")
    assert abs(info["svg"] - info["win"]) < 2, info          # 4小節すべてが4段の窓にちょうど収まる
    shot(page, "97_score_window")
    page.wait_for_function(
        "() => (document.querySelector('.scoreslide').style.transform || '').includes('-50%')", timeout=15000)
    shot(page, "98_score_window_slid")



def test_natural_only_keeps_button_layout(page):
    """幹音のみでも音名ボタンは12音の同じ配置で, 幹音以外は暗く押せない."""
    for mode in ("note", "interval-note"):
        goto(page)
        set_settings(page, naturalOnly=False)
        goto(page, mode)
        full = page.locator(".ans").evaluate_all("bs => bs.map(b => b.dataset.v)")
        goto(page)
        set_settings(page, naturalOnly=True)
        goto(page, mode)
        nat = page.locator(".ans").evaluate_all("bs => bs.map(b => b.dataset.v)")
        assert full == nat == [str(i) for i in range(12)], mode
        off = page.locator(".ans.off").evaluate_all("bs => bs.map(b => [b.dataset.v, b.disabled])")
        assert off == [[v, True] for v in ("1", "3", "6", "8", "10")], mode
        page.locator(".ans.off").first.click(force=True)
        assert page.locator(".fbmsg.ok, .fbmsg.ng").count() == 0, mode
        if mode == "note":
            shot(page, "96_natural_only_layout")


def test_cutout_boards_mark_string2(page):
    """指板を切り抜いた図（教本, ポジション表, 問題の形）では2弦をオレンジにし, 出題の指板では変えない."""
    goto(page, "book?m=scale")
    page.wait_for_selector(".bkcard svg.fb")
    assert page.locator(".bkcard svg.fb .str.b2").count() >= 1
    goto(page, "positions?t=pmin&k=9")
    assert page.locator(".pos svg.fb .str.b2").count() == 5
    assert page.locator(".posall svg.fb .str.b2").count() == 0
    color = page.evaluate("getComputedStyle(document.querySelector('.pos svg.fb .str.b2')).stroke")
    assert color == "rgb(255, 154, 60)", color
    goto(page, "interval")
    assert page.locator("svg.fb .str.b2").count() == 0
    page.click(".hintbtn")
    page.wait_for_selector(".explain svg.qshape")
    rows = page.locator(".explain svg.qshape .mc").all_text_contents()
    b2 = page.locator(".explain svg.qshape .mc.b2").all_text_contents()
    assert b2 == (["2弦"] if "2弦" in rows else []), (rows, b2)


def test_ear_explain_plays_sound(page):
    """耳で度数の解説で, 正解と選んだ音程を順に・同時に鳴らせ, 半音の帯のマスでも鳴らせる. 鳴らすと自動で次へ進まない."""
    goto(page)
    set_settings(page, explain=True, sound=True)
    goto(page, "ear")
    page.evaluate("""() => {
        window.__src = 0;
        const orig = AudioContext.prototype.createBufferSource;
        AudioContext.prototype.createBufferSource = function () { window.__src++; return orig.call(this); };
    }""")
    # 正解でないボタンを押す（正解すると解説は出ない）
    btns = page.locator(".ans")
    for i in range(btns.count()):
        page.locator(".ans").nth(i).click()
        page.wait_for_selector(".fbmsg.ok, .fbmsg.ng")
        if page.locator(".fbmsg.ng").count():
            break
        page.wait_for_selector(".fbmsg.ok", state="detached", timeout=3000)
    page.wait_for_selector(".explain .sndbox")
    assert page.locator(".sndrow.ok .sndbtn").count() == 2
    assert page.locator(".sndrow.ng .sndbtn").count() == 2
    n0 = page.evaluate("window.__src")
    page.locator('.sndrow.ok [data-snd^="harm:"]').click()
    page.locator('.sndrow.ng [data-snd^="seq:"]').click()
    page.locator('svg.strip g.snd').nth(6).click()
    assert page.evaluate("window.__src") - n0 == 6
    shot(page, "99_ear_sound_explain", full=True)
    page.wait_for_timeout(4500)                       # 解説の最短の待ち時間を過ぎても次へ進まない
    assert page.locator(".explain .sndbox").count() == 1
    page.click('[data-act="next"]')
    page.wait_for_selector(".explain", state="detached")


def test_interval_inversion_rule(page):
    """度数当ての解説と教本に, 9の法則（度数の和9, 半音の和12）を12音の円の図で示す."""
    goto(page)
    res = page.evaluate("""async () => {
        const f = await import('./js/figures.js');
        const out = [];
        for (let iv = 1; iv < 12; iv++) { const x = f.inversionOf(iv); out.push([x.k, x.inv.k, x.deg + x.inv.deg]); }
        return { out, m3: f.inversionText(4), tt: f.inversionText(6), oct: f.inversionText(0), fig: f.inversionFigure(4), none: f.inversionFigure(0) };
    }""")
    assert all(s == 9 for _, _, s in res["out"]), res["out"]
    assert [a + "↔" + b for a, b, _ in res["out"]] == [
        "m2↔M7", "M2↔m7", "m3↔M6", "M3↔m6", "P4↔P5", "♭5↔♯4", "P5↔P4", "m6↔M3", "M6↔m3", "m7↔M2", "M7↔m2"]
    assert "C→E は M3（長3度），E→上の C は m6（短6度）" in res["m3"] and "4＋8＝12" in res["m3"] and "長⇄短" in res["m3"]
    assert "増4度" in res["tt"] and "減⇄増" in res["tt"]
    assert "8＋1＝9" in res["oct"]
    assert "3 ＋ 6 ＝ 9" in res["fig"] and res["none"] == ""
    goto(page, "interval")
    page.click(".hintbtn")
    page.wait_for_selector(".explain")
    assert "9の法則" in page.locator(".explain").text_content()
    goto(page, "book?m=interval")
    assert page.locator(".bkcard svg.invfig").count() == 1


def test_interval_note_down_circle(page):
    """度数で音名の「〜度下」の解説には, 基準の音から始まる9の法則の円が付く（上の問題には付かない）."""
    goto(page)
    res = page.evaluate("""async () => {
        const m = await import('./js/modes/interval.js');
        const down = { root: [6, 0], iv: 4, dir: -1, t: m.intervalTarget([6, 0], 4, -1) };   // B の長3度下 = G
        const up = { root: [0, 0], iv: 4, dir: 1, t: m.intervalTarget([0, 0], 4, 1) };
        return { text: m.intervalNote.explain(down), fig: m.intervalNote.figure(down, down.t.pc), upFig: m.intervalNote.figure(up, up.t.pc) };
    }""")
    assert "9の法則：B の長3度下＝B の短6度上" in res["text"] and "3＋6＝9" in res["text"]
    assert "invfig" in res["fig"] and ">B<" in res["fig"] and ">G<" in res["fig"] and "6 ＋ 3 ＝ 9" in res["fig"]
    assert "invfig" not in res["upFig"]


def test_natural_only_in_more_modes(page):
    """幹音のみは度数・耳・コード・理論のモードでも設定でき, R・ルート・キーが幹音になる."""
    from_modes = ["interval", "interval-find", "ear", "chord", "chord-tones", "chord-degree", "diatonic", "analysis", "circle"]
    goto(page)
    keys = page.evaluate("async () => { const m = await import('./js/modes/index.js'); const ids = %s; return ids.map(id => m.settingKeys(id).includes('naturalOnly')); }" % from_modes)
    assert all(keys), keys
    set_settings(page, naturalOnly=True)
    res = page.evaluate("""async () => {
        const M = (await import('./js/modes/index.js')).MODES;
        const { midi } = await import('./js/music.js');
        const nat = pc => [0, 2, 4, 5, 7, 9, 11].includes(((pc % 12) + 12) % 12);
        const out = {};
        for (let i = 0; i < 60; i++) {
            const a = M.interval.gen(null);
            out.interval = (out.interval ?? true) && nat(midi(a.r.s, a.r.f)) && nat(midi(a.t.s, a.t.f));
            const e = M.ear.gen(null);
            out.ear = (out.ear ?? true) && nat(e.base) && nat(e.base + (e.iv || 12));
            out.chord = (out.chord ?? true) && nat(M.chord.gen(null).v.rootPc);
            out.tones = (out.tones ?? true) && nat(M['chord-tones'].gen(null).pc);
            out.degree = (out.degree ?? true) && nat(M['chord-degree'].gen(null).v.rootPc);
            out.diatonic = (out.diatonic ?? true) && nat(M.diatonic.gen(null).k);
            out.analysis = (out.analysis ?? true) && nat(M.analysis.gen(null).k);
            out.circle = (out.circle ?? true) && nat(M.circle.gen(null).root);
        }
        return out;
    }""")
    assert all(res.values()), res
    goto(page, "settings?m=chord")
    assert "ルートを幹音に" in page.locator("#view").text_content()
