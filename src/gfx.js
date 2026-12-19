/* VoxStrike graphics (Settings > VIDEO).
 *
 *   Quality preset      Low / Medium / High / Ultra (or Custom once you change a single option)
 *   Anti-aliasing       MSAA 4x | FXAA | MSAA 4x + FXAA
 *   Anisotropic filter  1x..16x (capped by the GPU)
 *   Sharpening          contrast-adaptive sharpen
 *   Bloom, color grading
 *   Lightmap filtering  bilinear (original) | bicubic: smooth baked shadows instead of 16-unit blocks
 *   Ambient occlusion   screen-space AO (contact shadows in corners, under props, around players)
 *   Dynamic shadows     the original "Shadow quality" row did nothing on the baked map; it now
 *                       drives real-time sun shadows of players, bots, dropped guns and the bomb
 *   Effects quality     particle counts for smoke / fire / explosions
 *   Performance overlay frame rate, 1% low, frame time, draw calls, triangles, resolution
 *
 * Frame (when any post effect is on; the original single pass otherwise):
 *   shadow map of dynamic casters -> world (sky + map + players) into an HDR target with depth
 *   -> AO (half resolution, bilateral blur) multiplied in -> bloom -> final pass to the screen
 *   (highlight shoulder, FXAA, sharpen, grade) -> the weapon drawn on top with the original
 *   tone mapping and the canvas MSAA, so the gun stays crisp.
 */
const VXGFX = (() => {
  const T = Sb;
  const PRESETS = {
    low:    { resolutionScale: 0.8, aa: "fxaa", aniso: 2,  sharpen: 0.35, bloom: false, grade: false, lmFilter: "bilinear", ssao: "off",    shadows: "off",    fxq: "low" },
    medium: { resolutionScale: 1,   aa: "msaa", aniso: 4,  sharpen: 0.2,  bloom: false, grade: true,  lmFilter: "bicubic",  ssao: "off",    shadows: "low",    fxq: "high" },
    high:   { resolutionScale: 1,   aa: "msaa", aniso: 8,  sharpen: 0.2,  bloom: true,  grade: true,  lmFilter: "bicubic",  ssao: "medium", shadows: "medium", fxq: "high" },
    ultra:  { resolutionScale: 1,   aa: "both", aniso: 16, sharpen: 0.25, bloom: true,  grade: true,  lmFilter: "bicubic",  ssao: "high",   shadows: "high",   fxq: "high" },
  };
  const DEF = { preset: "high", aa: "msaa", aniso: 8, sharpen: 0.2, bloom: true, grade: true, fxq: "high", lmFilter: "bicubic", ssao: "medium", perfHud: false, adaptive: true };
  // the settings store drops keys it does not know, so teach it ours and re-read them
  Object.assign(ru.video, DEF);
  let firstRun = false;
  try {
    const raw = JSON.parse(localStorage.getItem(np) || "null");
    const v = (raw && raw.video) || {};
    firstRun = v.preset === undefined;
    for (const k of Object.keys(DEF)) ue.data.video[k] = typeof v[k] === typeof DEF[k] ? v[k] : DEF[k];
  } catch {
    firstRun = true;
    for (const k of Object.keys(DEF)) if (ue.data.video[k] === undefined) ue.data.video[k] = DEF[k];
  }
  const V = () => ue.get("video");

  const pct = (r) => Math.round(r * 100) + "%";
  const rows = [
    ["aa", "Anti-aliasing", "select", { options: [["msaa", "MSAA 4x"], ["fxaa", "FXAA"], ["both", "MSAA 4x + FXAA"]], desc: "FXAA also smooths edges MSAA misses (foliage, fences); FXAA alone is the lightest." }],
    ["aniso", "Anisotropic filtering", "select", { options: [[1, "Off"], [2, "2x"], [4, "4x"], [8, "8x"], [16, "16x"]], desc: "Sharper floors and walls at shallow angles." }],
    ["sharpen", "Sharpening", "range", { min: 0, max: 1, step: 0.05, fmt: pct, desc: "Used when any post effect is on." }],
    ["bloom", "Bloom", "toggle", { desc: "Glow around bright light, fire and explosions." }],
    ["grade", "Color grading", "toggle", { desc: "Slightly punchier contrast and color, light vignette." }],
    ["lmFilter", "Lightmap filtering", "select", { options: [["bilinear", "Bilinear"], ["bicubic", "Bicubic"]], desc: "Bicubic gives the map's baked shadows smooth edges instead of blocks." }],
    ["ssao", "Ambient occlusion", "select", { options: [["off", "Off"], ["medium", "Medium"], ["high", "High"]], desc: "Contact shadows in corners, under props and around players." }],
    ["fxq", "Effects quality", "select", { options: [["low", "Low"], ["high", "High"]], desc: "Smoke, fire and explosion particle counts." }],
    ["adaptive", "Adaptive resolution", "toggle", { desc: "Lowers the render resolution on its own when the frame rate stays under about 45 FPS, and raises it again when there is room." }],
    ["perfHud", "Performance overlay", "toggle", { desc: "Frame rate, 1% low, frame time, draw calls and triangles." }],
  ];
  const at = ZS.video.findIndex((r) => r[0] === "motionBlur");
  ZS.video.splice(at < 0 ? ZS.video.length : at, 0, ...rows);
  ZS.video.unshift(["preset", "Quality preset", "select", { options: [["low", "Low"], ["medium", "Medium"], ["high", "High"], ["ultra", "Ultra"], ["custom", "Custom"]],
    desc: "Sets everything below. Ultra adds MSAA + FXAA, high-quality AO and sharper player shadows." }]);
  const sh = ZS.video.find((r) => r[0] === "shadows");
  if (sh) { sh[1] = "Dynamic shadows"; sh[3] = Object.assign({}, sh[3], { desc: "Sun shadows of players, dropped weapons and the bomb on the map." }); }

  // ------------------------------------------------------------ presets
  let applying = false;
  function refreshPanel() {
    const b = document.querySelector('[data-tab="video"].active');
    if (b && b.offsetParent !== null) b.click();
  }
  function applyPreset(name) {
    const P = PRESETS[name];
    if (!P) return;
    applying = true;
    try {
      for (const [k, v] of Object.entries(P)) if (V()[k] !== v) ue.set("video", k, v);
      if (V().preset !== name) ue.set("video", "preset", name);
    } finally { applying = false; }
    refreshPanel();
  }
  if (firstRun) {
    // a fresh install, or the first start of this version: start from a coherent preset
    // Chromebooks and 4-core-or-fewer machines start one step lower; adaptive resolution covers the rest
    const name = (typeof ip !== "undefined" && ip) ? "medium" : DEF.preset;
    for (const [k, v] of Object.entries(PRESETS[name])) ue.data.video[k] = v;
    ue.data.video.preset = name;
    // save after every add-on module has taught the store its keys (saving now would drop theirs)
    setTimeout(() => { try { ue.save && ue.save(); } catch {} }, 0);
  }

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

  // ------------------------------------------------------------ world shader: lightmap filter + dynamic shadows
  const SHADOW = { low: [1024, 11], medium: [1536, 14], high: [2048, 17] };     // map size, half-extent (m)
  const WU = {
    vxLmSize: { value: new T.Vector2(1, 1) }, vxShadowMap: { value: null }, vxShadowMat: { value: new T.Matrix4() },
    vxShadowOn: { value: 0 }, vxShadowTexel: { value: 1 / 1024 }, vxShadowK: { value: 0.62 },
  };
  const shadowsOn = () => SHADOW[V().shadows] !== undefined;
  const WORLD_HEAD = `
    uniform vec2 vxLmSize; uniform sampler2D vxShadowMap; uniform mat4 vxShadowMat;
    uniform float vxShadowOn, vxShadowTexel, vxShadowK;
    varying vec3 vxWP;
    vec4 vxCubic(float v) {
      vec4 n = vec4(1.0, 2.0, 3.0, 4.0) - v; vec4 s = n * n * n;
      float x = s.x, y = s.y - 4.0 * s.x, z = s.z - 4.0 * s.y + 6.0 * s.x, w = 6.0 - x - y - z;
      return vec4(x, y, z, w) * (1.0 / 6.0);
    }
    vec4 vxLightmap(vec2 uv) {
    #ifdef VX_BICUBIC
      vec2 inv = 1.0 / vxLmSize; vec2 p = uv * vxLmSize - 0.5; vec2 f = fract(p); p -= f;
      vec4 xc = vxCubic(f.x), yc = vxCubic(f.y);
      vec4 c = p.xxyy + vec2(-0.5, 1.5).xyxy;
      vec4 s = vec4(xc.xz + xc.yw, yc.xz + yc.yw);
      vec4 o = (c + vec4(xc.yw, yc.yw) / s) * inv.xxyy;
      vec4 s0 = texture2D(lightMap, o.xz), s1 = texture2D(lightMap, o.yz), s2 = texture2D(lightMap, o.xw), s3 = texture2D(lightMap, o.yw);
      float sx = s.x / (s.x + s.y), sy = s.z / (s.z + s.w);
      vec4 bic = mix(mix(s3, s2, sx), mix(s1, s0, sx), sy);
      // keep crisp texels where neighbours belong to another face of the atlas (avoids seams)
      vec4 lin = texture2D(lightMap, uv);
      float d = max(max(abs(bic.r - lin.r), abs(bic.g - lin.g)), abs(bic.b - lin.b));
      return mix(bic, lin, smoothstep(0.18, 0.4, d));
    #else
      return texture2D(lightMap, uv);
    #endif
    }
    float vxShadow(vec3 lm) {
    #ifdef VX_DYNSHADOW
      if (vxShadowOn < 0.5) return 1.0;
      vec4 sc = vxShadowMat * vec4(vxWP, 1.0);
      vec3 p = sc.xyz / sc.w;
      if (p.x <= 0.0 || p.x >= 1.0 || p.y <= 0.0 || p.y >= 1.0 || p.z >= 1.0) return 1.0;
      float z = p.z - 0.0008, lit = 0.0;
      for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++)
        lit += step(z, texture2D(vxShadowMap, p.xy + vec2(float(i), float(j)) * vxShadowTexel).r);
      lit /= 9.0;
      float lum = dot(lm, vec3(0.2126, 0.7152, 0.0722));
      float sun = smoothstep(0.17, 0.36, lum);            // only where the baked light says the sun reaches
      vec2 e = min(p.xy, 1.0 - p.xy);
      float edge = smoothstep(0.0, 0.1, min(e.x, e.y));
      return 1.0 - vxShadowK * sun * (1.0 - lit) * edge;
    #else
      return 1.0;
    #endif
    }
  `;
  const worldMats = new Set();
  let worldKey = "";
  const worldFlags = () => (V().lmFilter === "bicubic" ? "B" : "b") + (shadowsOn() ? "S" : "s");
  function patchWorldMaterial(m) {
    if (m.userData.vxWorld) return;
    m.userData.vxWorld = true;
    worldMats.add(m);
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, WU);
      const f = worldFlags();
      const defs = (f[0] === "B" ? "#define VX_BICUBIC\n" : "") + (f[1] === "S" ? "#define VX_DYNSHADOW\n" : "");
      s.vertexShader = s.vertexShader.replace("void main() {", "varying vec3 vxWP;\nvoid main() {")
        .replace("#include <project_vertex>", "#include <project_vertex>\n  vxWP = (modelMatrix * vec4(transformed, 1.0)).xyz;");
      s.fragmentShader = defs + s.fragmentShader.replace("void main() {", WORLD_HEAD + "\nvoid main() {")
        .replace("vec4 lightMapTexel = texture2D( lightMap, vLightMapUv );",
                 "vec4 lightMapTexel = vxLightmap( vLightMapUv );\n\t\tlightMapTexel.rgb *= vxShadow( lightMapTexel.rgb );");
    };
    m.customProgramCacheKey = () => "vxworld" + worldFlags();
    m.needsUpdate = true;
  }
  let patchedMap = null;
  function patchWorld(game) {
    const map = game.map;
    if (!map || !map.group || patchedMap === map) return;
    patchedMap = map;
    worldMats.clear();
    map.group.traverse((o) => {
      if (!o.isMesh) return;
      for (const m of [].concat(o.material)) if (m && m.isMeshBasicMaterial && m.lightMap) {
        patchWorldMaterial(m);
        const img = m.lightMap.image;
        if (img && img.width) WU.vxLmSize.value.set(img.width, img.height);
      }
    });
    worldKey = worldFlags();
  }
  function refreshWorld() {
    const k = worldFlags();
    if (k === worldKey) return;
    worldKey = k;
    for (const m of worldMats) m.needsUpdate = true;
  }

  // ------------------------------------------------------------ dynamic shadow pass
  const SH_LAYER = 7;
  const shadowCam = new T.OrthographicCamera(-10, 10, 10, -10, 0.5, 160);
  shadowCam.layers.set(SH_LAYER);
  const depthMat = new T.MeshBasicMaterial({ colorWrite: false, side: T.DoubleSide });
  let shadowRT = null, shadowSize = 0, lastScan = 0;
  const sunDir = new T.Vector3(-0.42, 0.75, 0.35).normalize();
  const bias = new T.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  const tmpV = new T.Vector3(), right = new T.Vector3(), up = new T.Vector3(), fwd = new T.Vector3();
  function scanCasters(game) {
    for (const c of game.scene.children) {
      if (!c || (c.name && c.name.startsWith("map:"))) continue;
      c.traverse((o) => {
        if (!o.isMesh || o.isSprite || o.isPoints || o.isLine) return;
        const m = Array.isArray(o.material) ? o.material[0] : o.material;
        if (!m || m.transparent || m.visible === false) return;
        o.layers.enable(SH_LAYER);
      });
    }
  }
  function renderShadows(game, r) {
    const q = SHADOW[V().shadows];
    if (!q || !game.map || game.state !== "playing") { WU.vxShadowOn.value = 0; return; }
    const [size, half] = q;
    if (!shadowRT || shadowSize !== size) {
      shadowRT && shadowRT.dispose();
      shadowRT = new T.WebGLRenderTarget(size, size, { depthBuffer: true, stencilBuffer: false });
      shadowRT.depthTexture = new T.DepthTexture(size, size, T.UnsignedIntType);
      shadowSize = size;
    }
    const now = performance.now();
    if (now - lastScan > 300) { lastScan = now; scanCasters(game); }
    if (game.map.sun && game.map.sun.position.lengthSq() > 0) sunDir.copy(game.map.sun.position).normalize();
    // centre a little ahead of the camera, snapped to shadow texels so edges do not crawl
    const cam = game.camera;
    cam.getWorldDirection(tmpV); tmpV.y = 0;
    if (tmpV.lengthSq() > 1e-6) tmpV.normalize();
    const centre = cam.getWorldPosition(new T.Vector3()).addScaledVector(tmpV, half * 0.45);
    fwd.copy(sunDir).negate();
    right.crossVectors(fwd, Math.abs(fwd.y) > 0.99 ? new T.Vector3(1, 0, 0) : new T.Vector3(0, 1, 0)).normalize();
    up.crossVectors(right, fwd).normalize();
    const texel = (2 * half) / size;
    const cx = Math.round(centre.dot(right) / texel) * texel, cy = Math.round(centre.dot(up) / texel) * texel, cz = centre.dot(fwd);
    centre.copy(right).multiplyScalar(cx).addScaledVector(up, cy).addScaledVector(fwd, cz);
    shadowCam.left = -half; shadowCam.right = half; shadowCam.top = half; shadowCam.bottom = -half;
    shadowCam.near = 1; shadowCam.far = 140;
    shadowCam.up.copy(up);
    shadowCam.position.copy(centre).addScaledVector(sunDir, 70);
    shadowCam.lookAt(centre);
    shadowCam.updateProjectionMatrix(); shadowCam.updateMatrixWorld(true);
    const sc = game.scene, ov = sc.overrideMaterial, bg = sc.background, fog = sc.fog;
    const prev = r.getRenderTarget();
    sc.overrideMaterial = depthMat; sc.background = null; sc.fog = null;
    try {
      r.setRenderTarget(shadowRT);
      r.clear(false, true, false);
      r.render(sc, shadowCam);
    } finally {
      sc.overrideMaterial = ov; sc.background = bg; sc.fog = fog;
      r.setRenderTarget(prev);
    }
    WU.vxShadowMat.value.multiplyMatrices(bias, shadowCam.projectionMatrix).multiply(shadowCam.matrixWorldInverse);
    WU.vxShadowMap.value = shadowRT.depthTexture;
    WU.vxShadowTexel.value = 1 / size;
    WU.vxShadowOn.value = 1;
  }

  // ------------------------------------------------------------ post pass
  const quadCam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quadGeo = new T.PlaneGeometry(2, 2);
  const VS = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";
  const SRGB = `
    vec3 enc(vec3 c){ c = clamp(c, 0.0, 1.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0/2.4)) - 0.055, step(0.0031308, c)); }
    // identity below 0.8, then a soft shoulder: highlights roll off instead of clipping
    vec3 shoulder(vec3 c){ vec3 t = max(c - 0.8, 0.0); return min(c, 0.8) + 0.2 * (1.0 - exp(-t / 0.2)); }`;
  const brightMat = new T.ShaderMaterial({
    uniforms: { tSrc: { value: null }, texel: { value: new T.Vector2() } },
    vertexShader: VS, depthTest: false, depthWrite: false,
    fragmentShader: `uniform sampler2D tSrc; uniform vec2 texel; varying vec2 vUv;
      void main(){ vec3 c = vec3(0.0);
        c += texture2D(tSrc, vUv + texel * vec2(-1.0,-1.0)).rgb; c += texture2D(tSrc, vUv + texel * vec2(1.0,-1.0)).rgb;
        c += texture2D(tSrc, vUv + texel * vec2(-1.0, 1.0)).rgb; c += texture2D(tSrc, vUv + texel * vec2(1.0, 1.0)).rgb;
        c *= 0.25; float l = max(c.r, max(c.g, c.b));
        gl_FragColor = vec4(c * smoothstep(1.0, 1.9, l), 1.0); }`,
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
  // Scalable ambient obscurance (McGuire et al.) from depth only; normals rebuilt from neighbours.
  const aoMat = new T.ShaderMaterial({
    defines: { NS: 12 },
    uniforms: { tDepth: { value: null }, res: { value: new T.Vector2() }, projInv: { value: new T.Matrix4() },
      radius: { value: 0.75 }, intensity: { value: 1.0 }, projScale: { value: 500 }, fadeFar: { value: 45 } },
    vertexShader: VS, depthTest: false, depthWrite: false,
    fragmentShader: `uniform sampler2D tDepth; uniform vec2 res; uniform mat4 projInv;
      uniform float radius, intensity, projScale, fadeFar; varying vec2 vUv;
      vec3 vpos(vec2 uv){ float d = texture2D(tDepth, uv).x; vec4 v = projInv * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); return v.xyz / v.w; }
      void main(){
        float d0 = texture2D(tDepth, vUv).x;
        if (d0 >= 0.99999) { gl_FragColor = vec4(1.0); return; }
        vec2 px = 1.0 / res;
        vec3 P = vpos(vUv);
        vec3 Pr = vpos(vUv + vec2(px.x, 0.0)), Pl = vpos(vUv - vec2(px.x, 0.0));
        vec3 Pu = vpos(vUv + vec2(0.0, px.y)), Pd = vpos(vUv - vec2(0.0, px.y));
        vec3 dx = abs(Pr.z - P.z) < abs(P.z - Pl.z) ? Pr - P : P - Pl;
        vec3 dy = abs(Pu.z - P.z) < abs(P.z - Pd.z) ? Pu - P : P - Pd;
        vec3 N = normalize(cross(dx, dy));
        float rpx = min(radius * projScale / -P.z, 70.0);
        float rnd = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        float r2 = radius * radius, sum = 0.0;
        for (int i = 0; i < NS; i++) {
          float t = (float(i) + 0.5) / float(NS);
          float a = (t * 7.0 + rnd) * 6.2831853;
          vec2 uv = vUv + vec2(cos(a), sin(a)) * (t * rpx) * px;
          vec3 v = vpos(uv) - P;
          float vv = dot(v, v), vn = dot(v, N);
          float f = max(r2 - vv, 0.0);
          sum += f * f * f * max((vn - 0.015) / (0.01 + vv), 0.0);
        }
        float ao = max(0.0, 1.0 - sum * intensity * (5.0 / float(NS)) / (r2 * r2 * r2));
        ao = mix(1.0, ao, smoothstep(fadeFar, fadeFar * 0.6, -P.z));
        gl_FragColor = vec4(ao, ao, ao, 1.0);
      }`,
  });
  const aoBlurMat = new T.ShaderMaterial({
    uniforms: { tAO: { value: null }, tDepth: { value: null }, dir: { value: new T.Vector2() }, near: { value: 0.03 }, far: { value: 1000 } },
    vertexShader: VS, depthTest: false, depthWrite: false,
    fragmentShader: `uniform sampler2D tAO, tDepth; uniform vec2 dir; uniform float near, far; varying vec2 vUv;
      float lz(vec2 uv){ float d = texture2D(tDepth, uv).x * 2.0 - 1.0; return 2.0 * near * far / (far + near - d * (far - near)); }
      void main(){
        float z0 = lz(vUv), wsum = 0.0, s = 0.0;
        for (int i = -4; i <= 4; i++) {
          vec2 uv = vUv + dir * float(i);
          float w = exp(-float(i * i) / 8.0) * max(0.0, 1.0 - abs(lz(uv) - z0) / (0.05 * z0 + 0.05));
          s += texture2D(tAO, uv).r * w; wsum += w;
        }
        float ao = s / max(wsum, 1e-4);
        gl_FragColor = vec4(ao, ao, ao, 1.0);
      }`,
  });
  const aoApplyMat = new T.ShaderMaterial({
    uniforms: { tAO: { value: null }, strength: { value: 1 } },
    vertexShader: VS, depthTest: false, depthWrite: false, transparent: true,
    blending: T.CustomBlending, blendEquation: T.AddEquation, blendSrc: T.DstColorFactor, blendDst: T.ZeroFactor,
    fragmentShader: `uniform sampler2D tAO; uniform float strength; varying vec2 vUv;
      void main(){ float ao = mix(1.0, texture2D(tAO, vUv).r, strength); gl_FragColor = vec4(vec3(ao), 1.0); }`,
  });
  const finalMat = new T.ShaderMaterial({
    uniforms: { tSrc: { value: null }, tBloom: { value: null }, rcp: { value: new T.Vector2() },
      useFxaa: { value: 0 }, sharp: { value: 0 }, bloomK: { value: 0 }, grade: { value: 0 } },
    vertexShader: VS, depthTest: false, depthWrite: false, toneMapped: false,
    fragmentShader: `uniform sampler2D tSrc; uniform sampler2D tBloom; uniform vec2 rcp;
      uniform float useFxaa; uniform float sharp; uniform float bloomK; uniform float grade; varying vec2 vUv;
      ${SRGB}
      vec3 F(vec2 uv){ vec3 c = texture2D(tSrc, uv).rgb; if (bloomK > 0.0) c += texture2D(tBloom, uv).rgb * bloomK; return enc(shoulder(c)); }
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

  let rtMain = null, rtA = null, rtB = null, rtAO = null, rtAO2 = null, rtKey = "";
  const size = new T.Vector2();
  function ensureTargets(samples, w, h, ao) {
    const key = [samples, w, h, ao].join(":");
    if (key === rtKey) return;
    rtKey = key;
    for (const t of [rtMain, rtA, rtB, rtAO, rtAO2]) t && t.dispose();
    const o = { type: T.HalfFloatType, minFilter: T.LinearFilter, magFilter: T.LinearFilter, depthBuffer: true, stencilBuffer: false };
    rtMain = new T.WebGLRenderTarget(w, h, { ...o, samples });
    rtMain.depthTexture = new T.DepthTexture(w, h, T.UnsignedIntType);
    const bw = Math.max(1, w >> 2), bh = Math.max(1, h >> 2);
    rtA = new T.WebGLRenderTarget(bw, bh, { ...o, depthBuffer: false });
    rtB = new T.WebGLRenderTarget(bw, bh, { ...o, depthBuffer: false });
    rtAO = rtAO2 = null;
    if (ao) {
      const aw = Math.max(1, w >> 1), ah = Math.max(1, h >> 1);
      const ao8 = { type: T.UnsignedByteType, minFilter: T.LinearFilter, magFilter: T.LinearFilter, depthBuffer: false, stencilBuffer: false };
      rtAO = new T.WebGLRenderTarget(aw, ah, ao8);
      rtAO2 = new T.WebGLRenderTarget(aw, ah, ao8);
    }
  }
  const pass = (r, mat, target) => { quad.material = mat; r.setRenderTarget(target); r.render(quadScene, quadCam); };

  let failed = false;
  const aoOn = (v) => v.ssao === "medium" || v.ssao === "high";
  const wanted = (v) => v.aa === "fxaa" || v.aa === "both" || v.bloom || v.grade || aoOn(v);
  const render = EI.prototype.renderWorld;
  const camPos = new T.Vector3();
  EI.prototype.renderWorld = function (e) {
    const v = V(), r = this.renderer;
    try { patchWorld(this); refreshWorld(); } catch (err) { console.warn("[gfx] world shader", err); }
    try { if (!this.mblur) renderShadows(this, r); } catch (err) { WU.vxShadowOn.value = 0; console.warn("[gfx] shadows", err); }
    if (failed || this.mblur || !wanted(v)) return render.call(this, e);
    try {
      r.getDrawingBufferSize(size);
      const caps = r.capabilities;
      const samples = (v.aa === "both" || v.aa === "msaa") && caps.isWebGL2 ? Math.min(4, caps.maxSamples || 4) : 0;
      const ao = aoOn(v);
      ensureTargets(samples, size.x, size.y, ao);
      const prevTarget = r.getRenderTarget();
      // 1) the world (sky + map + players), without the weapon
      r.setRenderTarget(rtMain);
      render.call(this, false);
      // 2) ambient occlusion from the world depth
      if (ao && rtAO) {
        const cam = this.camera, hi = v.ssao === "high";
        aoMat.defines.NS = hi ? 16 : 10; aoMat.needsUpdate = aoMat.userData.ns !== aoMat.defines.NS; aoMat.userData.ns = aoMat.defines.NS;
        const u = aoMat.uniforms;
        u.tDepth.value = rtMain.depthTexture; u.res.value.set(rtAO.width, rtAO.height);
        u.projInv.value.copy(cam.projectionMatrixInverse);
        u.projScale.value = rtAO.height / (2 * Math.tan((cam.fov * Math.PI) / 360));
        u.radius.value = hi ? 0.8 : 0.7; u.intensity.value = hi ? 1.05 : 0.95;
        pass(r, aoMat, rtAO);
        const b = aoBlurMat.uniforms;
        b.tDepth.value = rtMain.depthTexture; b.near.value = cam.near; b.far.value = cam.far;
        b.tAO.value = rtAO.texture; b.dir.value.set(1 / rtAO.width, 0); pass(r, aoBlurMat, rtAO2);
        b.tAO.value = rtAO2.texture; b.dir.value.set(0, 1 / rtAO.height); pass(r, aoBlurMat, rtAO);
        aoApplyMat.uniforms.tAO.value = rtAO.texture; aoApplyMat.uniforms.strength.value = hi ? 1 : 0.9;
        pass(r, aoApplyMat, rtMain);
      }
      // 3) bloom
      if (v.bloom) {
        brightMat.uniforms.tSrc.value = rtMain.texture; brightMat.uniforms.texel.value.set(1 / size.x, 1 / size.y);
        pass(r, brightMat, rtA);
        for (let i = 0; i < 2; i++) {
          blurMat.uniforms.tSrc.value = rtA.texture; blurMat.uniforms.dir.value.set((1 + i) / rtA.width, 0); pass(r, blurMat, rtB);
          blurMat.uniforms.tSrc.value = rtB.texture; blurMat.uniforms.dir.value.set(0, (1 + i) / rtA.height); pass(r, blurMat, rtA);
        }
      }
      // 4) to the screen
      const u = finalMat.uniforms;
      u.tSrc.value = rtMain.texture; u.tBloom.value = rtA.texture;
      u.rcp.value.set(1 / size.x, 1 / size.y);
      u.useFxaa.value = v.aa === "fxaa" || v.aa === "both" ? 1 : 0;
      u.sharp.value = Number(v.sharpen) || 0;
      u.bloomK.value = v.bloom ? 0.5 : 0;
      u.grade.value = v.grade ? 1 : 0;
      pass(r, finalMat, prevTarget);
      // 5) the weapon on top, crisp, with the original tone mapping
      if (e) { r.setRenderTarget(prevTarget); r.clearDepth(); r.render(this.vmScene, this.vmCamera); }
    } catch (err) {
      failed = true;                       // never leave the player with a black screen
      console.warn("[gfx] post-processing disabled:", err);
      r.setRenderTarget(null);
      return render.call(this, e);
    }
  };

  // ------------------------------------------------------------ weapon lighting follows the world
  // The viewmodel has its own two lights.  Like CS2, the gun now darkens in the shade and indoors,
  // and in the sun its key light comes from the real sun direction (seen from the camera).
  const vmL = { dir: null, hemi: null, dirBase: 0, hemiBase: 0, home: new T.Vector3(), sun: 1, sky: 1, last: 0, scene: null };
  const qInv = new T.Quaternion(), sunCam = new T.Vector3();
  function vmLighting(game, dt) {
    const sc = game.vmScene;
    if (!sc) return;
    if (vmL.scene !== sc) {
      vmL.scene = sc; vmL.dir = vmL.hemi = null;
      for (const c of sc.children) {
        if (c.isDirectionalLight && !vmL.dir) { vmL.dir = c; vmL.dirBase = c.intensity; vmL.home.copy(c.position); }
        if (c.isHemisphereLight && !vmL.hemi) { vmL.hemi = c; vmL.hemiBase = c.intensity; }
      }
    }
    if (!vmL.dir || !vmL.hemi) return;
    if (game.map && game.map.sun && game.map.sun.position.lengthSq() > 0) sunDir.copy(game.map.sun.position).normalize();
    const world = game.map && game.map.world;
    const now = performance.now();
    if (world && game.state === "playing" && now - vmL.last > 90) {
      vmL.last = now;
      const o = game.camera.getWorldPosition(tmpV).toArray();
      let lit = 1, open = 1;
      try {
        lit = world.raycast(o, [sunDir.x, sunDir.y, sunDir.z], 80) ? 0 : 1;
        const upHit = world.raycast(o, [0, 1, 0], 8);
        open = upHit ? 0 : 1;
      } catch {}
      vmL.tSun = lit; vmL.tSky = open;
    }
    const k = 1 - Math.exp(-6 * Math.min(0.1, dt || 0.016));
    vmL.sun += ((vmL.tSun ?? 1) - vmL.sun) * k;
    vmL.sky += ((vmL.tSky ?? 1) - vmL.sky) * k;
    qInv.copy(game.camera.quaternion).invert();
    sunCam.copy(sunDir).applyQuaternion(qInv).multiplyScalar(0.75).addScaledVector(tmpV.copy(vmL.home).normalize(), 0.45).normalize();
    vmL.dir.position.copy(vmL.home).normalize().lerp(sunCam, vmL.sun).normalize().multiplyScalar(vmL.home.length() || 1);
    vmL.dir.intensity = vmL.dirBase * (0.3 + 0.75 * vmL.sun);
    vmL.hemi.intensity = vmL.hemiBase * (0.7 + 0.2 * vmL.sky + 0.1 * vmL.sun);
  }

  // ------------------------------------------------------------ performance overlay
  const hud = document.createElement("div");
  hud.id = "vx-perf-gfx";
  hud.style.cssText = "position:fixed;left:8px;bottom:28px;z-index:60;font:600 11px/1.35 ui-monospace,Menlo,Consolas,monospace;color:#e8eef2;" +
    "background:#0b0f14b8;padding:6px 8px;border:1px solid #ffffff22;pointer-events:none;white-space:pre;display:none";
  document.body.appendChild(hud);
  const ft = [];
  let lastT = 0, lastDraw = 0, calls = 0, tris = 0, gameRef = null;
  function perfTick(game) {
    const now = performance.now();
    if (lastT) { ft.push(now - lastT); if (ft.length > 240) ft.shift(); }
    lastT = now;
    const info = game.renderer.info;
    calls = info.render.calls; tris = info.render.triangles;
    // the Phase 0 overlay (src/perf.js) resets the counters itself, after the frame
    if (!(ZS.debug && ZS.debug.some((r) => r[0] === "perfOverlay"))) info.reset();
    if (!V().perfHud || game.state !== "playing") { hud.style.display = "none"; return; }
    if (now - lastDraw < 250 || ft.length < 10) return;
    lastDraw = now;
    const s = [...ft].sort((a, b) => a - b), avg = ft.reduce((a, b) => a + b, 0) / ft.length;
    const low = s.slice(Math.floor(s.length * 0.99)).reduce((a, b) => a + b, 0) / Math.max(1, s.length - Math.floor(s.length * 0.99));
    game.renderer.getDrawingBufferSize(size);
    const v = V();
    hud.textContent = `${Math.round(1000 / avg)} FPS   1% low ${Math.round(1000 / low)}   ${avg.toFixed(1)} ms\n` +
      `draw calls ${calls}   triangles ${(tris / 1000).toFixed(0)}k\n` +
      `${size.x}x${size.y}${AD.s < 0.999 ? " (adaptive " + Math.round(AD.s * 100) + "%)" : ""}   ${String(v.preset).toUpperCase()}   AO ${v.ssao}   shadows ${v.shadows}   ${v.aa.toUpperCase()}`;
    hud.style.display = "block";
  }
  // ------------------------------------------------------------ adaptive resolution
  const AD = { s: 1, last: 0, lastDown: 0, wait: 30000, probing: false, probeAt: 0, floor: 0.55 };
  const resize0 = EI.prototype.resize;
  EI.prototype.resize = function () {
    const vd = ue.data && ue.data.video;
    if (!vd || AD.s >= 0.999) return resize0.apply(this, arguments);
    const keep = vd.resolutionScale;
    vd.resolutionScale = Math.max(0.3, keep * AD.s);
    try { return resize0.apply(this, arguments); } finally { vd.resolutionScale = keep; }
  };
  function adaptTick(game) {
    const now = performance.now();
    if (!V().adaptive) { if (AD.s !== 1) { AD.s = 1; try { game.resize(); } catch {} } return; }
    if (game.state !== "playing" || document.hidden || ft.length < 30 || now - AD.last < 1500) return;
    AD.last = now;
    const s = ft.slice(-90).sort((a, b) => a - b), med = s[s.length >> 1];
    if (med > 22 && AD.s > AD.floor + 0.001) {
      AD.s = Math.max(AD.floor, +(AD.s - 0.1).toFixed(2));
      if (AD.probing) AD.wait = Math.min(240000, AD.wait * 2);   // the probe up failed: back off longer
      AD.probing = false; AD.lastDown = now; ft.length = 0;
      try { game.resize(); } catch {}
    } else if (AD.probing && now - AD.probeAt > 4000) {
      AD.probing = false; AD.wait = Math.max(30000, AD.wait / 2);   // the probe held: keep it
    } else if (AD.s < 1 && med < 22 && now - AD.lastDown > AD.wait && !AD.probing) {
      AD.s = Math.min(1, +(AD.s + 0.05).toFixed(2));
      AD.probing = true; AD.probeAt = now; AD.lastDown = now; ft.length = 0;
      try { game.resize(); } catch {}
    }
  }
  const frame = EI.prototype.frame;
  EI.prototype.frame = function (dt) {
    const r = frame.call(this, dt);
    try { if (this.renderer) { this.renderer.info.autoReset = false; perfTick(this); adaptTick(this); } } catch {}
    try { vmLighting(this, this._dt || dt); } catch {}
    return r;
  };

  // ------------------------------------------------------------ wiring
  let game = null;
  const bindUI = EI.prototype.bindUI;
  EI.prototype.bindUI = function () {
    const out = bindUI.call(this);
    game = gameRef = this;
    try { maxAniso = this.renderer.capabilities.getMaxAnisotropy() || 1; } catch {}
    applyAniso(this, true);
    return out;
  };
  ue.onChange((sec, key) => {
    if (sec !== "video") return;
    if (key === "preset") { if (!applying && PRESETS[V().preset]) applyPreset(V().preset); return; }
    if (key == null && !applying && PRESETS[V().preset]) { applyPreset(V().preset); return; }   // "reset to defaults"
    if (!applying && key && key in PRESETS.high && V().preset !== "custom") {
      applying = true; try { ue.set("video", "preset", "custom"); } finally { applying = false; }
      refreshPanel();
    }
    if (key === "aniso" || key == null) applyAniso(game, true);
    if (key === "lmFilter" || key === "shadows" || key == null) refreshWorld();
  });
  // textures that arrive with a newly loaded map, weapon or player model
  let lastMap = null;
  setInterval(() => { if (game && game.map && game.map !== lastMap) { lastMap = game.map; applyAniso(game, true); } }, 2000);
  applyAniso(null, false);

  const api = {
    DEF, PRESETS, presets: PRESETS, applyPreset, quality: () => V().fxq || "high", get failed() { return failed; }, get adapt() { return AD.s; },
    set: (k, v) => ue.set("video", k, v), uniforms: WU, shadowCam,
  };
  window.__vxgfx = api; window.__vxgfxSet = api.set; window.VXGFX = api;
  return api;
})();
