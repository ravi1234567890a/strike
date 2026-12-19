/* VoxStrike: weapon numbers that differ between the shipped config and current CS2.
 * Checked against weapons.vdata extractions (cs2.gs build 1.42, memorin.app) and Valve release notes:
 *   FAMAS   $2,050 -> $1,950 (price cut in CS2)
 *   MP7     $1,500 -> $1,400
 * Everything else in the weapon table (damage, armour penetration, range modifier, fire rate,
 * magazine, run speed, prices) already matches. */
const VXCSDATA = (() => {
  const FIX = { "famas-f1": { price: 1950 }, "mp7": { price: 1400 } };
  const apply = (list) => { for (const w of list || []) if (w && FIX[w.id]) Object.assign(w, FIX[w.id]); };
  apply(Ub);
  try { apply(_l && _l.weapons); } catch {}
  const bind = EI.prototype.bindUI;
  EI.prototype.bindUI = function () {
    try { apply(Ke.config && Ke.config.weapons); } catch {}
    return bind.call(this);
  };
  return { FIX, apply };
})();
