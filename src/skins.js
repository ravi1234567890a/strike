/* VoxStrike: weapon skins.
 *
 * The original game had a CS-style skin system: the paint shader (fd / Y1, CS paint styles with
 * four colours, pattern, wear and grunge), the SKINS tab of the inventory with rendered thumbnails,
 * and per-player skins sent to the host so everyone sees your finish on your world weapon.  The LAN
 * build shipped it without a catalogue and with the "equipped" lookups stubbed out.  This restores it:
 *   catalogue  src/skins-data.js   CS names, rarities, float ranges, StatTrak (ByMykel CSGO-API data)
 *   textures   assets/skins/       finish patterns + wear/grunge noise, made by tools/make_skins.py
 *              (the finishes are recreated from each skin's colours and pattern style, not Valve's art)
 *   wear       FN / MW / FT / WW / BS per weapon, limited to the finish's float range like in CS;
 *              other players receive finish + wear (encoded as base + 10000 * tier).
 */
const VXSK = (() => {
  const D = VXSKINDATA;
  const WEAR = [["Factory New", "FN", 0, 0.07], ["Minimal Wear", "MW", 0.07, 0.15], ["Field-Tested", "FT", 0.15, 0.38],
                ["Well-Worn", "WW", 0.38, 0.45], ["Battle-Scarred", "BS", 0.45, 1]];
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const tiersFor = (s) => WEAR.map((_, i) => i).filter((i) => WEAR[i][3] > s.fmin + 1e-6 && WEAR[i][2] < s.fmax - 1e-6);
  const floatFor = (s, t) => {
    const lo = clamp(WEAR[t][2], s.fmin, s.fmax), hi = clamp(WEAR[t][3], s.fmin, s.fmax);
    return lo + (hi - lo) * 0.35;
  };
  // the shader keeps paint where the wear noise is above `wa`; FN ~ untouched, BS ~ half chipped
  const wearAmount = (f) => Math.min(0.72, Math.pow(f, 1.25) * 0.85);

  const VAR = new Map();
  function variant(s, t) {
    const k = s.i * 8 + t;
    let v = VAR.get(k);
    if (!v) {
      const f = floatFor(s, t);
      v = Object.assign({}, s, { i: s.i + 10000 * t, base: s.i, wear: t, f, wa: wearAmount(f) });
      VAR.set(k, v);
    }
    return v;
  }
  class SkinList extends Array {
    // Players send base + 10000 * wearTier; anything else that searches the list gets the plain entries.
    find(pred, self) {
      for (let i = 0; i < this.length; i++) if (pred.call(self, this[i], i, this)) return this[i];
      for (let i = 0; i < this.length; i++) for (let t = 0; t < 5; t++) {
        const v = variant(this[i], t);
        if (pred.call(self, v, i, this)) return v;
      }
      return undefined;
    }
  }

  const LIST = new SkinList(), BY = new Map();
  D.rows.forEach((row, k) => {
    const [w, n, r, star, tr, p, pal, st, br, tp, sc, fmin, fmax] = row;
    const s = { i: k + 1, w, n, r, star: !!star, tr: !!tr, p, c: D.pal[pal], x: [sc, 0, 0, 0, 0, sc, 0, 0], wx: [2, 0, 0, 0, 0, 2, 0, 0],
                st, br, tp, fmin, fmax };
    const t0 = tiersFor(s)[0] ?? 0;
    s.base = s.i; s.wear = t0; s.f = floatFor(s, t0); s.wa = wearAmount(s.f);
    LIST.push(s);
    if (!BY.has(w)) BY.set(w, new SkinList());
    BY.get(w).push(s);
  });
  for (const l of BY.values()) l.sort((a, b) => b.r - a.r || a.n.localeCompare(b.n));

  // ---------------------------------------------------------------- restore the stubs
  uc = function () { Op = LIST; nl = BY; return Promise.resolve(Op); };
  uc();

  const WEAR_KEY = "voxstrike.skinwear.v1";
  let wearMap = null;
  const wears = () => {
    if (!wearMap) { try { wearMap = JSON.parse(localStorage.getItem(WEAR_KEY) || "{}") || {}; } catch { wearMap = {}; } }
    return wearMap;
  };
  function setWear(id, t) {
    wears()[id] = t;
    try { localStorage.setItem(WEAR_KEY, JSON.stringify(wearMap)); } catch {}
    for (const n of fu) { try { n(id); } catch (e) { console.warn("[skins]", e); } }
  }
  const baseOf = (id) => ((W1()[id] | 0) % 10000);
  function skinFor(id) {
    const b = baseOf(id);
    if (!b) return null;
    const list = BY.get(id);
    let s = null;
    if (list) for (const x of list) if (x.i === b) { s = x; break; }
    if (!s) return null;
    const t = wears()[id];
    return t == null || !tiersFor(s).includes(t) ? s : variant(s, t);
  }
  cs = (r) => baseOf(r != null ? r : pt && pt.id);
  pu = () => {
    const out = {};
    for (const id of Object.keys(W1())) { const s = skinFor(id); if (s) out[id] = s.i; }
    return out;
  };

  Au = async function (vm, id) {
    if (!vm || !vm.gunMeshes) return;
    const tok = vm.skinToken = (vm.skinToken || 0) + 1;
    if (!id && vm.mount && vm.mount.name) id = vm.mount.name.slice(vm.mount.name.indexOf(":") + 1);
    let mat = vm.gunMaterial;
    try {
      const s = id && skinFor(id);
      if (s) mat = await fd(s, vm.gunMaterial.map, pd(vm.gunMeshes));
    } catch (e) {
      console.warn("[skins] could not apply", id, e && e.message);
      mat = vm.gunMaterial;
    }
    if (tok === vm.skinToken) for (const m of vm.gunMeshes) m.material = mat;
  };

  // ---------------------------------------------------------------- wear picker in the skin browser
  const css = document.createElement("style");
  css.textContent = `
.vx-wear{display:flex;align-items:center;gap:6px;padding:6px 14px;background:#ffffff08;border:1px solid var(--edge,#ffffff22);border-top:0;font-size:12px}
.vx-wear.hidden{display:none}
.vx-wear-l{letter-spacing:.12em;color:var(--dim,#9aa3ad);font-weight:700;margin-right:4px}
.vx-wear-b{font:inherit;font-weight:700;min-width:38px;padding:4px 8px;border:1px solid #ffffff2e;background:#ffffff0d;color:#fff;cursor:pointer}
.vx-wear-b:hover{background:#ffffff1f}
.vx-wear-b.on{background:#e8b04a;border-color:#e8b04a;color:#111}
.vx-wear-f{margin-left:auto;color:var(--dim,#9aa3ad);font-variant-numeric:tabular-nums}`;
  document.head.appendChild(css);

  function wearRow(root) {
    const hero = root.querySelector(".sb-hero");
    if (!hero) return;
    const row = document.createElement("div");
    row.className = "vx-wear";
    hero.after(row);
    let off = null, obs = null;
    const draw = () => {
      if (!row.isConnected) { off && off(); obs && obs.disconnect(); return; }
      const id = pt.id, s = skinFor(id);
      row.textContent = "";
      row.classList.toggle("hidden", !s);
      if (!s) return;
      const base = (BY.get(id) || []).filter((x) => x.i === s.base)[0] || s;
      const l = document.createElement("span"); l.className = "vx-wear-l"; l.textContent = "WEAR"; row.append(l);
      for (const t of tiersFor(base)) {
        const b = document.createElement("button");
        b.type = "button"; b.className = "vx-wear-b" + (t === s.wear ? " on" : "");
        b.textContent = WEAR[t][1]; b.title = WEAR[t][0];
        b.onmouseenter = () => ye.uiHover();
        b.onclick = () => { if (t !== s.wear) { ye.uiClick(); setWear(id, t); } };
        row.append(b);
      }
      const f = document.createElement("span"); f.className = "vx-wear-f";
      f.textContent = `${WEAR[s.wear][0]} \u00b7 ${s.f.toFixed(4)}`;
      row.append(f);
    };
    off = Va(() => draw());
    obs = new MutationObserver(draw);
    obs.observe(hero, { childList: true, subtree: true, characterData: true });
    draw();
  }
  const NS0 = NS;
  NS = function (r, e) {
    NS0(r, e);
    try { wearRow(r); } catch (err) { console.warn("[skins] wear picker", err); }
  };

  const api = { list: LIST, by: BY, skinFor, setWear, tiersFor, WEAR, count: LIST.length };
  window.__vxskins = api;
  return api;
})();
