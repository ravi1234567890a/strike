#!/usr/bin/env python3
"""Syntax-check the module script inside the built HTML with node."""
import subprocess, sys, tempfile, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
s = (root / "voxstrike-lan" / "voxstrike-lan.html").read_text()
i = s.find('<script type="module">') + len('<script type="module">'); j = s.rfind('</script>')
with tempfile.TemporaryDirectory() as d:
    f = pathlib.Path(d) / "game.mjs"; f.write_text(s[i:j])
    r = subprocess.run(["node", "--check", str(f)], capture_output=True, text=True)
print("SYNTAX_OK" if r.returncode == 0 else r.stderr[:2000]); sys.exit(r.returncode)
