/* VoxStrike: optional graphics settings (Settings > VIDEO).
 *   Anti-aliasing      MSAA 4x (the original renderer) | FXAA | MSAA 4x + FXAA
 *   Anisotropic filter 1x..16x (capped by the GPU)
 *   Sharpening         contrast-adaptive sharpen, 0..100 %
 *   Bloom              soft glow on bright things (sun, fire, explosions)
 *   Color grading      a little contrast / saturation / vignette
 *   Effects quality    particle counts for smoke / fire / explosions (read by the grenade code)
 * FXAA, sharpen, bloom and grading share ONE extra full-screen pass, used only when any of
 * them is on (and not while the original motion-blur option, which has its own FXAA, is on).
 */
const VXGFX = (() => {
  const T = Sb;
  const DEF = { aa: "msaa", aniso: 8, sharpen: 0.3, bloom: false, grade: false, fxq: "high" };
  // the settings store drops keys it does not know, so teach it ours and re-read them
  Object.assign(ru.video, DEF);
  try {
    const raw = JSON.parse(localStorage.getItem(np) || "null");
    const v = (raw && raw.video) || {};
    for (const k of Object.keys(DEF)) ue.data.video[k] = typeof v[k] === typeof DEF[k] ? v[k] : DEF[k];
  } catch { for (const k of Object.keys(DEF)) if (ue.data.video[k] === undefined) ue.data.video[k] = DEF[k]; }
  const V = () => ue.get("video");

  const pct = (r) => Math.round(r * 100) + "%";
  const rows = [
    ["aa", "Anti-aliasing", "select", { options: [["msaa", "MSAA 4x"], ["fxaa", "FXAA"], ["both", "MSAA 4x + FXAA"]], desc: "FXAA smooths edges MSAA misses (foliage, fences, scopes); FXAA alone is the lightest on a Chromebook." }],
    ["aniso", "Anisotropic filtering", "select", { options: [[1, "Off"], [2, "2x"], [4, "4x"], [8, "8x"], [16, "16x"]], desc: "Sharper floors and walls at shallow angles." }],
    ["sharpen", "Sharpening", "range", { min: 0, max: 1, step: 0.05, fmt: pct, desc: "Used with FXAA, bloom or color grading." }],
    ["bloom", "Bloom", "toggle", { desc: "Glow around bright light, fire and explosions." }],
    ["grade", "Color grading", "toggle", { desc: "Slightly punchier contrast and color, light vignette." }],
    ["fxq", "Effects quality", "select", { options: [["low", "Low"], ["high", "High"]], desc: "Smoke, fire and explosion particle counts." }],
  ];
  const at = ZS.video.findIndex((r) => r[0] === "motionBlur");
  ZS.video.splice(at < 0 ? ZS.video.length : at, 0, ...rows);

  // ------------------------------------------------------------ anisotropy
  let maxAniso = 16;
  const MAP_KEYS = ["map", "normalMap", "roughnessMap", "metalnessMap", "aoMap", "emissiveMap", "bumpMap", "alphaMap", "specularMap"];
  function applyAniso(game, all) {
    const n = Math.max(1, Math.min(maxAniso, Number(V().aniso) || 1));
    T.Texture.DEFAULT_ANISOTROPY = n;
    if (!all || !game) return;
    const seen = new Set();
    for (const sc of [game.scene, game.vmScene]) sc && sc.traverse((o) => {
      if (!o.material) return;
      for (const m of [].concat(o.material)) for (const k of MAP_KEYS) {
        const t = m[k];
        if (t && t.isTexture && !seen.has(t) && t.anisotropy !== n) { seen.add(t); t.anisotropy = n; t.needsUpdate = true; }
      }
    });
  }

  // ------------------------------------------------------------ post pass
  const quadCam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quadGeo = new T.PlaneGeometry(2, 2);
  const VS = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";
  const SRGB = `
    vec3 enc(vec3 c){ c = clamp(c, 0.0, 1.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0/2.4)) - 0.055, step(0.0031308, c)); }`;
  const brightMat = new T.ShaderMaterial({
    uniforms: { tSrc: { value: null }, texel: { value: new T.Vector2() } },
    vertexShader: VS, depthTest: false, depthWrite: false,
    fragmentShader: `uniform sampler2D tSrc; uniform vec2 texel; varying vec2 vUv;
      void main(){ vec3 c = vec3(0.0);
        c += texture2D(tSrc, vUv + texel * vec2(-1.0,-1.0)).rgb; c += texture2D(tSrc, vUv + texel * vec2(1.0,-1.0)).rgb;
        c += texture2D(tSrc, vUv + texel * vec2(-1.0, 1.0)).rgb; c += texture2D(tSrc, vUv + texel * vec2(1.0, 1.0)).rgb;
        c *= 0.25; float l = max(c.r, max(c.g, c.b));
        gl_FragColor = vec4(c * smoothstep(0.93, 1.6, l), 1.0); }`,
  });
  const blurMat = new T.ShaderMaterial({
    uniforms: { tSrc: { value: null }, dir: { value: new T.Vector2() } },
    vertexShader: VS, depthTest: false, depthWrite: false,
    fragmentShader: `uniform sampler2D tSrc; uniform vec2 dir; varying vec2 vUv;
      void main(){ vec3 c = texture2D(tSrc, vUv).rgb * 0.227027;
        c += (texture2D(tSrc, vUv + dir * 1.3846).rgb + texture2D(tSrc, vUv - dir * 1.3846).rgb) * 0.316216;
        c += (texture2D(tSrc, vUv + dir * 3.2308).rgb + texture2D(tSrc, vUv - dir * 3.2308).rgb) * 0.070270;
        gl_FragColor = vec4(c, 1.0); }`,
  });
  const finalMat = new T.ShaderMaterial({
    uniforms: { tSrc: { value: null }, tBloom: { value: null }, rcp: { value: new T.Vector2() },
      useFxaa: { value: 0 }, sharp: { value: 0 }, bloomK: { value: 0 }, grade: { value: 0 } },
    vertexShader: VS, depthTest: false, depthWrite: false, toneMapped: false,
    fragmentShader: `uniform sampler2D tSrc; uniform sampler2D tBloom; uniform vec2 rcp;
      uniform float useFxaa; uniform float sharp; uniform float bloomK; uniform float grade; varying vec2 vUv;
      ${SRGB}
      vec3 F(vec2 uv){ vec3 c = texture2D(tSrc, uv).rgb; if (bloomK > 0.0) c += texture2D(tBloom, uv).rgb * bloomK; return enc(c); }
      float L(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }
      vec3 fxaa(vec2 uv){                       // FXAA (Lottes), PC "lite" variant
        vec3 nw = F(uv + vec2(-1.0,-1.0) * rcp), ne = F(uv + vec2(1.0,-1.0) * rcp);
        vec3 sw = F(uv + vec2(-1.0, 1.0) * rcp), se = F(uv + vec2(1.0, 1.0) * rcp), m = F(uv);
        float lnw = L(nw), lne = L(ne), lsw = L(sw), lse = L(se), lm = L(m);
        float lmin = min(lm, min(min(lnw, lne), min(lsw, lse))), lmax = max(lm, max(max(lnw, lne), max(lsw, lse)));
        if (lmax - lmin < max(0.0312, lmax * 0.125)) return m;
        vec2 d = vec2(-((lnw + lne) - (lsw + lse)), ((lnw + lsw) - (lne + lse)));
        float red = max((lnw + lne + lsw + lse) * 0.03125, 1.0 / 128.0);
        float rmin = 1.0 / (min(abs(d.x), abs(d.y)) + red);
        d = clamp(d * rmin, vec2(-8.0), vec2(8.0)) * rcp;
        vec3 a = 0.5 * (F(uv + d * (1.0/3.0 - 0.5)) + F(uv + d * (2.0/3.0 - 0.5)));
        vec3 b = a * 0.5 + 0.25 * (F(uv + d * -0.5) + F(uv + d * 0.5));
        float lb = L(b);
        return (lb < lmin || lb > lmax) ? a : b;
      }
      void main(){
        vec3 c = useFxaa > 0.5 ? fxaa(vUv) : F(vUv);
        if (sharp > 0.0) {                      // contrast-adaptive sharpen
          vec3 n = F(vUv + vec2(0.0, -rcp.y)), s = F(vUv + vec2(0.0, rcp.y));
          vec3 e = F(vUv + vec2(rcp.x, 0.0)), w = F(vUv + vec2(-rcp.x, 0.0));
          vec3 mn = min(c, min(min(n, s), min(e, w))), mx = max(c, max(max(n, s), max(e, w)));
          vec3 amp = sqrt(clamp(min(mn, 1.0 - mx) / max(mx, 1e-4), 0.0, 1.0));
          vec3 k = -amp * mix(0.125, 0.2, sharp) * sharp;
          c = clamp((c + (n + s + e + w) * k) / (1.0 + 4.0 * k), 0.0, 1.0);
        }
        if (grade > 0.5) {
          float l = L(c);
          c = mix(vec3(l), c, 1.12);                                   // saturation
          c = clamp((c - 0.5) * 1.08 + 0.5 + 0.01, 0.0, 1.0);          // contrast
          vec2 q = vUv - 0.5; c *= 1.0 - dot(q, q) * 0.55;             // vignette
        }
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const quad = new T.Mesh(quadGeo, finalMat);
  quad.frustumCulled = false;
  const quadScene = new T.Scene(); quadScene.add(quad);

  let rtMain = null, rtA = null, rtB = null, rtSamples = -1;
  const size = new T.Vector2();
  function ensureTargets(r, samples, w, h) {
    if (rtMain && rtMain.width === w && rtMain.height === h && rtSamples === samples) return;
    rtMain && rtMain.dispose(); rtA && rtA.dispose(); rtB && rtB.dispose();
    const o = { type: T.HalfFloatType, minFilter: T.LinearFilter, magFilter: T.LinearFilter, depthBuffer: true, stencilBuffer: false };
    rtMain = new T.WebGLRenderTarget(w, h, { ...o, samples });
    const bw = Math.max(1, w >> 2), bh = Math.max(1, h >> 2);
    rtA = new T.WebGLRenderTarget(bw, bh, { ...o, depthBuffer: false });
    rtB = new T.WebGLRenderTarget(bw, bh, { ...o, depthBuffer: false });
    rtSamples = samples;
  }
  const pass = (r, mat, target) => { quad.material = mat; r.setRenderTarget(target); r.render(quadScene, quadCam); };

  let failed = false;
  const wanted = (v) => v.aa === "fxaa" || v.aa === "both" || v.bloom || v.grade;
  const render = EI.prototype.renderWorld;
  EI.prototype.renderWorld = function (e) {
    const v = V();
    if (failed || this.mblur || !wanted(v)) return render.call(this, e);
    const r = this.renderer;
    try {
      r.getDrawingBufferSize(size);
      const caps = r.capabilities;
      const samples = v.aa === "both" && caps.isWebGL2 ? Math.min(4, caps.maxSamples || 4) : 0;
      ensureTargets(r, samples, size.x, size.y);
      const prevTarget = r.getRenderTarget(), prevAuto = r.autoClear;
      r.setRenderTarget(rtMain);
      render.call(this, e);
      r.autoClear = false;
      if (v.bloom) {
        brightMat.uniforms.tSrc.value = rtMain.texture; brightMat.uniforms.texel.value.set(1 / size.x, 1 / size.y);
        pass(r, brightMat, rtA);
        for (let i = 0; i < 2; i++) {
          blurMat.uniforms.tSrc.value = rtA.texture; blurMat.uniforms.dir.value.set((1 + i) / rtA.width, 0); pass(r, blurMat, rtB);
          blurMat.uniforms.tSrc.value = rtB.texture; blurMat.uniforms.dir.value.set(0, (1 + i) / rtA.height); pass(r, blurMat, rtA);
        }
      }
      const u = finalMat.uniforms;
      u.tSrc.value = rtMain.texture; u.tBloom.value = rtA.texture;
      u.rcp.value.set(1 / size.x, 1 / size.y);
      u.useFxaa.value = v.aa === "fxaa" || v.aa === "both" ? 1 : 0;
      u.sharp.value = Number(v.sharpen) || 0;
      u.bloomK.value = v.bloom ? 0.6 : 0;
      u.grade.value = v.grade ? 1 : 0;
      pass(r, finalMat, prevTarget);
      r.autoClear = prevAuto;
    } catch (err) {
      failed = true;                       // never leave the player with a black screen
      console.warn("[gfx] post-processing disabled:", err);
      r.setRenderTarget(null);
      return render.call(this, e);
    }
  };

  // ------------------------------------------------------------ wiring
  let game = null;
  const bindUI = EI.prototype.bindUI;
  EI.prototype.bindUI = function () {
    const out = bindUI.call(this);
    game = this;
    try { maxAniso = this.renderer.capabilities.getMaxAnisotropy() || 1; } catch {}
    applyAniso(this, true);
    return out;
  };
  ue.onChange((sec, key) => {
    if (sec !== "video") return;
    if (key === "aniso" || key == null) applyAniso(game, true);
  });
  // textures that arrive with a newly loaded map, weapon or player model
  let lastMap = null;
  setInterval(() => { if (game && game.map && game.map !== lastMap) { lastMap = game.map; applyAniso(game, true); } }, 2000);
  applyAniso(null, false);

  const api = { DEF, quality: () => V().fxq || "high", get failed() { return failed; }, set: (k, v) => ue.set("video", k, v) };
  window.__vxgfx = api; window.__vxgfxSet = api.set;     // test hooks
  return api;
})();
