#!/usr/bin/env python3
"""わざと壊した物を作り、その部分の試験が落ちることを見る。落ちなければ、試験が何も見ていない。
使い方: NODE="podman run … node:22" test/mutate.py [名前の一部]   （EXCALIDRAW・SCRIPTS は test/real/run.sh と同じ）"""
import os, re, shutil, subprocess, sys, tempfile
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); MOD = os.environ["NODE_MODULES"]
C, L, V, M, S, A, P = "src/config.ts", "src/layout.ts", "src/view.ts", "src/main.ts", "styles.css", "src/actions.ts", "presets/excalidraw-ja.json"
CASES = [  # (どこを壊すか, ファイル, 元, 壊した物, 落ちるはずの試験（unit: か real:）)
 ("並びを逆回りに", L, "[Math.sin(a) * ring", "[-Math.sin(a) * ring", "unit:並び"),
 ("端に寄せない", L, "x: clamp(x, o + MARGIN, Math.max(o + MARGIN, width - o - MARGIN))", "x", "unit:端の寄せ"),
 ("狭い窓で縮めない", L, "const scale = Math.min(1,", "const scale = Math.max(1,", "unit:狭い窓"),
 ("項目の間をつめる", L, "const GAP = 4", "const GAP = -20", "unit:隣の項目"),
 ("動作の種類を確かめない", C, '(raw.type === "command" || raw.type === "menu") ?', "true ?", "unit:壊れた設定"),
 ("大きさを直さない", C, "Math.max(SIZE.min, Math.min(SIZE.max, size))", "size", "unit:壊れた設定"),
 ("足したメニューの行き先を直さない", C, "ids.get(i.action.id) ?? i.action.id", "i.action.id", "unit:足して"),
 ("Shift つきの文字を小文字で送る", C, "press.shiftKey ? main.toUpperCase() : low", "low", "unit:キーの読み取り"),
 ("見本の 1 つを違うコマンドに", P, "Excalidraw・ひし形", "Excalidraw・円", "real:図形 → ひし形"),
 ("キーを画面の外へ送る", A, "target.dispatchEvent(", "win.document.body.dispatchEvent(", "real:付箋|元に戻す|枠ロック"),
 ("外側のタップを絵に通す", S, "  touch-action: none;", "  pointer-events: none;", "real:点が描かれない"),
 ("フォーカスの移動を止めない", V, 'if (e.type === "mousedown" || ', "if (", "real:フォーカスは、|文字の選択"),
 ("描いている途中の線も止める", V, "private touched = false", "private touched = true", "real:線を引いている途中"),
 ("ペンの位置を覚えない", M, 'this.registerDomEvent(win, "pointermove", note, options);', "", "real:浮かせている"),
 ("端に寄せない（本物の画面）", L, "x: clamp(x, o + MARGIN, Math.max(o + MARGIN, width - o - MARGIN))", "x", "real:四隅|スマホ"),
 ("中央でいつも閉じる", V, "if (this.path.length < 2) return", "return", "real:下位メニューは"),
 ("もう一度押しても閉じない", M, "if (previous === id) return;", "void previous;", "real:2 回押し"),
 ("押しっぱなしで繰り返す", M, "name: t(\"open\", name),", "name: t(\"open\", name), repeatable: true,", "real:押しっぱなし"),
 ("矢印の向きを逆に", V, "this.step(1)", "this.step(-2)", "real:矢印"),
 ("どれだけずれてもタップ扱い", V, "const SLIP = 10", "const SLIP = 1e9", "real:ずらして離す"),
 ("無いコマンドを灰色にしない", A, 'if (!command) return t("missing", action.id);', "if (!command) return null;", "real:無いコマンド"),
 ("いつも元の窓に出す", M, "const win = activeWindow;", "const win = window;", "real:別窓"),
 ("click が来ないときの予備を外す・指の click を止める", V, 'e.type === "mousedown" ||', 'e.type.startsWith("touch") || e.type === "mousedown" ||', "real:指"),
 ("閉じても部品を残す", V, "this.overlay.remove();", "this.overlay.hide();", "real:閉じている間|項目: 基本 → ペン"),
 ("止めるときに片付けない", M, "this.view?.close();\n  }\n\n  async onExternal", "}\n\n  async onExternal", "real:開いたままプラグイン"),
 ("設定を保存しない", M, "await this.saveData(this.config);", "", "real:設定: メニュー"),
 ("消したメニューのコマンドを残す", M, "for (const id of this.commandIds) this.removeCommand(id);", "", "real:設定: メニュー"),
 ("読み込みの検査をしない", "src/settings.ts", "const read = readConfig(raw);", "const read = readConfig(raw) ?? { config: { version: 1 as const, size: 72, menus: [] }, skipped: 0 };", "real:設定: 書き出し"),
]
only = sys.argv[1] if len(sys.argv) > 1 else ""; bad = 0
for name, file, old, new, where in CASES:
    if only not in name: continue
    d = tempfile.mkdtemp(prefix="radial-mut-")
    try:
        for f in ("src", "presets", "test", "manifest.json", "styles.css", "package.json", "tsconfig.json", "esbuild.config.mjs"):
            (shutil.copytree if os.path.isdir(f"{ROOT}/{f}") else shutil.copy)(f"{ROOT}/{f}", f"{d}/{f}")
        s = open(f"{d}/{file}", encoding="utf-8").read(); assert s.count(old) >= 1, f"壊す所が見つからない: {name}"
        open(f"{d}/{file}", "w", encoding="utf-8").write(s.replace(old, new, 1))
        if "click が来ない" in name:
            v = open(f"{d}/{V}").read(); open(f"{d}/{V}", "w").write(v.replace("const CLICK_WAIT = 80", "const CLICK_WAIT = 1e9"))
        kind, pat = where.split(":", 1); node = ["podman", "run", "--rm", "--network", "none", "--name", f"radial-mut-{os.getpid()}", "--security-opt", "label=disable", "-v", f"{d}:/w", "-v", f"{MOD}:/w/node_modules:ro", "-w", "/w", "docker.io/library/node:22"]
        if kind == "unit": r = subprocess.run(node + ["node", "--test", "--test-reporter=tap", "--test-name-pattern", pat, "test/unit/pure.test.mjs"], capture_output=True, text=True); fails = re.findall(r"^not ok \d+ - (.*)", r.stdout, re.M)
        else:
            b = subprocess.run(node + ["node", "esbuild.config.mjs"], capture_output=True, text=True); assert b.returncode == 0, b.stderr
            r = subprocess.run([f"{d}/test/real/run.sh"], env={**os.environ, "ME": d, "ONLY": pat, "OUT": f"{d}/out"}, capture_output=True, text=True); fails = re.findall(r"^× (.*)", r.stdout, re.M)
        want = re.compile(pat); good = bool(fails) and all(want.search(f) for f in fails)
        print(("○ 落ちた  " if good else "× 落ちない "), name, "→", " / ".join(f[:110] for f in fails) or (r.stdout + r.stderr)[-300:], flush=True); bad += not good
    finally: shutil.rmtree(d, ignore_errors=True)
print("見逃し", bad); sys.exit(bad > 0)
