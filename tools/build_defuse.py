#!/usr/bin/env python3
"""Build voxstrike-lan/voxstrike-lan.html = base/voxstrike-lan.html + Defuse mode.

The game is one Vite-minified module script.  Defuse is added by appending the
modules in src/ just before the end of that script; they patch the game's
classes by prototype.  The minified code itself is edited only where SUBST says
(a stub binding that must become replaceable).  Always builds from the pristine
base, so running it twice gives the same file.

    python3 -I tools/build_defuse.py
"""
import datetime
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BASE = ROOT / "base" / "voxstrike-lan.html"
OUT = ROOT / "voxstrike-lan" / "voxstrike-lan.html"
RULES = ROOT / "src" / "rules" / "defuse-rules.mjs"
MODULES = ["physics-fix.js", "cs-data.js", "gfx.js", "host.js", "nav-fix.js", "bots.js", "bot-tactics.js", "client-fx.js", "grenades-host.js", "fx-particles.js",
           "grenades-client.js", "client.js", "spectate.js", "menu.js", "lobby.js", "skins-data.js", "skins.js",
           "bench-stats.js", "perf.js", "timedemo.js", "nav-check.js"]
# The LAN build stubbed the equipped-skin lookups as consts; make them assignable so
# src/skins.js can restore them (each pattern must occur exactly once).
SUBST = [
    ("const cs=r=>0,pu=()=>({});", "let cs=r=>0,pu=()=>({});"),
]
MARK = "/*VXDEFUSE-BEGIN*/"
END = "/*VXDEFUSE-END*/"


def rules_block() -> str:
    src = RULES.read_text()
    src = re.sub(r"^export\s+", "", src, flags=re.M)
    names = ["CS", "KILL_REWARD", "GRENADES", "MIRAGE_SITES", "siteAt", "DefuseMatch"]
    for n in names:
        if not re.search(rf"^(?:const|function|class)\s+{n}\b", src, flags=re.M):
            sys.exit(f"rules engine no longer defines {n}")
    return "const VXD = (() => {\n" + src + f"\nreturn {{ {', '.join(names)} }};\n}})();\n"


def build_info() -> str:
    """Version stamp shown in the debug report and timedemo results: git commit + build date."""
    try:
        commit = subprocess.run(["git", "-C", str(ROOT), "rev-parse", "--short", "HEAD"], capture_output=True, text=True, timeout=10).stdout.strip()
        dirty = subprocess.run(["git", "-C", str(ROOT), "status", "--porcelain", "--", "src", "base"], capture_output=True, text=True, timeout=10).stdout.strip()
    except Exception:
        commit, dirty = "", ""
    commit = (commit or "unknown") + ("+changes" if dirty else "")
    built = datetime.date.today().isoformat()
    return f'const VX_BUILD = Object.freeze({{ commit: "{commit}", built: "{built}" }});\n'


def main() -> None:
    html = BASE.read_text()
    if MARK in html:
        sys.exit("base already contains Defuse; it must be the pristine LAN build")
    for old, new in SUBST:
        if html.count(old) != 1:
            sys.exit(f"SUBST pattern not found exactly once: {old}")
        html = html.replace(old, new)
    # Anchor: the module ends with the FI namespace object followed by </script>.
    tail = re.search(r"const FI=Object\.freeze\([^\n]*?\);\s*</script>", html)
    if not tail:
        sys.exit("cannot find the end of the game module")
    cut = tail.end() - len("</script>")
    parts = [MARK, build_info(), rules_block()]
    for m in MODULES:
        p = ROOT / "src" / m
        if p.exists():
            parts.append(f"/* ---- {m} ---- */\n" + p.read_text())
    parts.append(END)
    body = "\n".join(parts)
    if "</script" in body.lower():
        sys.exit("injected code contains a closing script tag")
    # Run in a try/catch so a bug in Defuse can never stop the base game booting.
    wrapped = ("\ntry{\n" + body + "\n}catch(e){console.error('[defuse] failed to start:',e);window.__defuseError=String(e&&e.stack||e)}\n")
    out = html[:cut] + wrapped + html[cut:]
    OUT.write_text(out)
    print(f"wrote {OUT.relative_to(ROOT)}  (+{len(wrapped)//1024} KB)")


if __name__ == "__main__":
    main()
