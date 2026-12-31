// "In the Spotlight": a dark stage, real Neesh screens, one camera that travels as you scroll.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { fetchLight, studioLight } from './studioLight.js';

const PICTURES = import.meta.glob('../../assets/landing3d/*.webp', { eager: true, import: 'default' });
const picture = (name) => PICTURES[`../../assets/landing3d/${name}.webp`];

// Pictures are unpacked away from the page's own thread. Some older browsers cannot flip them there, so test it once.
const canFlip = (async () => {
  const c = document.createElement('canvas'); c.width = 1; c.height = 2; const g = c.getContext('2d', { willReadFrequently: true }); g.fillRect(0, 0, 1, 1);
  const b = await createImageBitmap(c, { imageOrientation: 'flipY' }); g.clearRect(0, 0, 1, 2); g.drawImage(b, 0, 0); return g.getImageData(0, 1, 1, 1).data[3] > 0;
})().catch(() => false);

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t, ease = (t) => t * t * t * (t * (t * 6 - 15) + 10);

/**
 * Runs the 3D story inside the landing page. Returns a function that stops it and frees the graphics memory.
 * root needs .gl, .tips, .rail, .scene (one per view) and .after inside it.
 */
export function startStory(root) {
  let stop = () => {};
  const run = () => {
    stop();
    root.classList.remove('on', 'flat');
    const off = new AbortController(), clean = [];
    stop = () => { off.abort(); clean.splice(0).forEach((f) => f()); };
    // No 3D on this device: show plain pictures instead.
    const flat = (e) => { if (off.signal.aborted) return; stop(); if (e) console.warn('3D is off:', e.message); root.classList.add('flat'); };
    play(root, off.signal, clean, flat, run).catch(flat);
  };
  run();
  return () => stop();
}

async function play(root, signal, clean, flat, restart) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const scenes = [...root.querySelectorAll('.scene')], rail = root.querySelector('.rail');
  const canvas = document.createElement('canvas');
  root.querySelector('.gl').append(canvas); clean.push(() => canvas.remove());
  let W = innerWidth, H = innerHeight, small = W <= 860; const phoneView = small;
  // Each picture loads once. Phones get phone screens, so the words in them stay big enough to read.
  const asked = {}, fetchPicture = (n) => asked[n] ||= (async () => {
    const url = picture((small && { feed: 'mfeed', page: 'mpage', aud: 'maud' }[n]) || n);
    if (await canFlip) return { flipped: true, image: await new THREE.ImageBitmapLoader().setOptions({ imageOrientation: 'flipY', premultiplyAlpha: 'none' }).loadAsync(url) };
    return { image: await new THREE.ImageLoader().loadAsync(url) };
  })();
  // The first screen's pictures come in while the graphics card gets ready. Errors show up where they are used.
  fetchLight().catch(() => {});
  if (scrollY < innerHeight) for (const n of small ? ['feed'] : ['feed', 'msparks']) fetchPicture(n).catch(() => {});
  const gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  // Someone may leave while materials are being prepared: free the graphics card only when that step has ended.
  let preparing = Promise.resolve();
  const compile = async (group) => { signal.throwIfAborted(); await (preparing = gl.compileAsync(group, cam, scene)); signal.throwIfAborted(); };
  clean.push(() => { preparing.catch(() => {}).then(() => { gl.dispose(); gl.forceContextLoss(); }); });
  gl.debug.checkShaderErrors = import.meta.env.DEV; // the check makes the page wait for the graphics card
  // Prepare in small steps, so the page never freezes while people read or tap. Once a scene shows, use only spare time.
  let shown = false;
  const rest = async () => { await new Promise((r) => (shown && window.requestIdleCallback ? requestIdleCallback(r, { timeout: 250 }) : setTimeout(r))); signal.throwIfAborted(); };
  gl.toneMapping = THREE.ACESFilmicToneMapping; gl.toneMappingExposure = 1.15;
  const BG = new THREE.Color('#030713'), BLUE = '#1f86ff', LIME = '#94eb00';
  const scene = new THREE.Scene(); scene.background = BG; scene.fog = new THREE.Fog(BG, 11, 30);
  const cam = new THREE.PerspectiveCamera(32, 1, .1, 80); cam.layers.enable(1); // layer 1 = not in the floor reflection

  await fetchLight().catch(() => {}); signal.throwIfAborted();
  scene.environment = await studioLight(gl);
  await rest();

  const maxA = Math.min(small ? 4 : 8, gl.capabilities.getMaxAnisotropy());
  const load = async (n) => { const { image, flipped } = await fetchPicture(n), t = new THREE.Texture(image); if (flipped) t.flipY = false; t.needsUpdate = true; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = maxA; return t; };
  const got = {}, tex = (n) => got[n] ||= load(n);
  const drawing = {}, img = (n) => drawing[n] ||= new THREE.ImageLoader().loadAsync(picture(n)); // for drawing on a card
  const fonts = Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1500))]);

  const metal = new THREE.MeshPhysicalMaterial({ color: '#98a2b5', metalness: 1, roughness: .3 });
  const dark = new THREE.MeshPhysicalMaterial({ color: '#0a0d14', metalness: .6, roughness: .28, clearcoat: 1, clearcoatRoughness: .12 });
  const stage = new THREE.MeshStandardMaterial({ color: '#141a26', metalness: .85, roughness: .42, envMapIntensity: .55 });
  // Screens: four samples per pixel from a sharper copy of the picture, so small text stays crisp.
  const crisp = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `
    vec2 dx = dFdx(vMapUv), dy = dFdy(vMapUv);
    vec4 px = (texture2D(map, vMapUv + dx * .125 + dy * .375, -1.) + texture2D(map, vMapUv - dx * .125 - dy * .375, -1.) + texture2D(map, vMapUv + dx * .375 - dy * .125, -1.) + texture2D(map, vMapUv - dx * .375 + dy * .125, -1.)) * .25;
    diffuseColor *= px;`); };
  const lit = (map, o = {}) => { const m = new THREE.MeshBasicMaterial({ map, toneMapped: false, fog: false, ...o }); m.onBeforeCompile = crisp; return m; };
  const paint = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = maxA; return t; };
  const cover = (g, img, x, y, w, h, flip) => { const s = Math.max(w / img.width, h / img.height), a = w / s, b = h / s; g.save(); if (flip) { g.translate(2 * x + w, 0); g.scale(-1, 1); } g.drawImage(img, (img.width - a) / 2, (img.height - b) * .6, a, b, x, y, w, h); g.restore(); };
  const roundShape = (w, h, r) => { const s = new THREE.Shape(), x = -w / 2, y = -h / 2; s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h); s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y); return s; };
  const face = (w, h, r) => { const g = new THREE.ShapeGeometry(roundShape(w, h, r), 8), p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / w + .5, p.getY(i) / h + .5); return g; };
  const add = (g, geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); g.add(m); return m; };
  // Show a window of a taller picture; k = 0 top, 1 bottom.
  const pane = (t, ratio) => { const v = t.clone(); v.needsUpdate = true; const all = t.image.height / t.image.width, r = Math.min(1, ratio / all); v.repeat.set(1, r); v.to = (k) => { v.offset.y = (1 - r) * (1 - k); }; v.to(0); return v; };

  const glow = paint(256, 256, (g) => { const r = g.createRadialGradient(128, 128, 0, 128, 128, 128); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.25, 'rgba(255,255,255,.42)'); r.addColorStop(.6, 'rgba(255,255,255,.08)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 256, 256); });
  const halo = (g, c, s, x, y, z, o = .5) => { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: c, opacity: o, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); m.scale.set(...(Array.isArray(s) ? s : [s, s]), 1); m.position.set(x, y, z); g.add(m); return m; };

  // Floor: polished black, with a soft blurred reflection.
  const mirror = new Reflector(new THREE.PlaneGeometry(220, 60), { textureWidth: small ? 256 : 640, textureHeight: small ? 384 : 400, clipBias: .002, multisample: 0, shader: { name: 'Polished', uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, bg: { value: BG }, near: { value: 9 }, far: { value: 30 }, amt: { value: .3 } },
    vertexShader: 'uniform mat4 textureMatrix;varying vec4 vUv;varying float vD;void main(){vUv=textureMatrix*vec4(position,1.);vec4 m=modelViewMatrix*vec4(position,1.);vD=-m.z;gl_Position=projectionMatrix*m;}',
    fragmentShader: 'uniform sampler2D tDiffuse;uniform vec3 bg;uniform float near,far,amt;varying vec4 vUv;varying float vD;void main(){vec2 u=vUv.xy/vUv.w;vec3 c=vec3(0.);float w=0.;float a=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)*6.2832;for(int i=0;i<18;i++){float q=(float(i)+.5)/18.;vec2 o=vec2(cos(a),sin(a))*sqrt(q)*vec2(.011,.021);a+=2.39996;float k=1.-q*.6;c+=texture2D(tDiffuse,u+o).rgb*k;w+=k;}c/=w;float f=smoothstep(far,near,vD);gl_FragColor=vec4(bg+max(c-bg,0.)*amt*f,1.);\n#include <colorspace_fragment>\n}' } });
  mirror.rotation.x = -Math.PI / 2; mirror.position.set(56, 0, -8); mirror.visible = !small; scene.add(mirror);

  // Fine dust in the air
  const N = small ? 500 : 1300, dp = new Float32Array(N * 3); for (let i = 0; i < N; i++) { dp[i * 3] = -8 + Math.random() * 130; dp[i * 3 + 1] = Math.random() * 6.500; dp[i * 3 + 2] = -9 + Math.random() * 13; }
  const dust = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(dp, 3)), new THREE.PointsMaterial({ map: glow, size: .035, color: '#a9ceff', transparent: true, opacity: .55, depthWrite: false, blending: THREE.AdditiveBlending })); scene.add(dust);

  const beamMat = (c, o) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.BackSide, /* only the far half, so light never washes over a screen */ blending: THREE.AdditiveBlending, uniforms: { c: { value: new THREE.Color(c) }, o: { value: o } },
    vertexShader: 'varying vec2 v;varying vec3 n,e;void main(){v=uv;n=normalize(normalMatrix*normal);vec4 m=modelViewMatrix*vec4(position,1.);e=normalize(-m.xyz);gl_Position=projectionMatrix*m;}',
    fragmentShader: 'uniform vec3 c;uniform float o;varying vec2 v;varying vec3 n,e;void main(){float k=pow(abs(dot(normalize(n),normalize(e))),2.2);gl_FragColor=vec4(c,k*o*smoothstep(0.,.35,v.y)*mix(.35,1.,v.y));}' });
  const beam = (g, x, z, r = 2.3, h = 8, o = .34, c = '#cfe3ff') => { const m = add(g, new THREE.CylinderGeometry(.16, r, h, 64, 1, true), beamMat(c, o), x, h / 2, z); const p = add(g, new THREE.CircleGeometry(r * 1.25, 64), new THREE.MeshBasicMaterial({ map: glow, color: c, transparent: true, opacity: o * 1.300, blending: THREE.AdditiveBlending, depthWrite: false }), x, .075, z); p.rotation.x = -Math.PI / 2; return { set(k) { m.material.uniforms.o.value = o * 1.5 * k; p.material.opacity = o * 1.300 * k; } }; };
  const dais = (g, r, c) => { add(g, new THREE.CylinderGeometry(r, r + .04, .06, 96), stage, 0, .03, 0); const t = add(g, new THREE.TorusGeometry(r + .03, .011, 10, 160), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(1.500), toneMapped: false }), 0, .035, 0); t.rotation.x = Math.PI / 2; t.layers.set(1); const h = add(g, new THREE.CircleGeometry(r * 2, 96), new THREE.MeshBasicMaterial({ map: glow, color: c, transparent: true, opacity: .16, blending: THREE.AdditiveBlending, depthWrite: false }), 0, .012, 0); h.rotation.x = -Math.PI / 2; };

  const phone = (screen, over) => { const g = new THREE.Group(), w = .82, h = 1.776; add(g, new RoundedBoxGeometry(w + .05, h + .05, .085, 8, .042), metal); add(g, face(w + .03, h + .03, .1), new THREE.MeshBasicMaterial({ color: '#010205' }), 0, 0, .0435); g.show = (m) => add(g, face(w - .015, h - .015, .088), m, 0, 0, .0445); if (screen) g.show(screen); if (over) add(g, face(w - .015, h - .015, .088), over, 0, 0, .0455);
    add(g, new RoundedBoxGeometry(.012, .2, .03, 3, .005), metal, w / 2 + .03, .3, 0); return g; };

  const at = []; const spot = (x, z = 0) => { const g = new THREE.Group(); g.position.set(x, 0, z); scene.add(g); at.push(g); return g; };
  const A = spot(0), B = spot(0, -15), C = spot(18), D = spot(36), E = spot(54), F = spot(72), G = spot(90);
  // One step per scene: views = where it is seen, make = build it. moves = what each scene does while you scroll.
  const steps = [], moves = [], step = (group, views, make) => steps.push({ group, views, make });

  // Always in the scene: a change in the number of lights rebuilds every material.
  const lampA = new THREE.SpotLight('#dbe9ff', 60, 14, .42, .7, 1.6); lampA.position.set(0, 8, 1.5); lampA.target.position.set(0, 0, 0); scene.add(lampA, lampA.target);

  // A. The laptop on stage: scenes 1 and 2
  const ratio = .625; let pg = null;
  step(A, [0], async () => {
  const [feed, sparks] = await Promise.all([tex('feed'), small ? null : tex('msparks')]);
  dais(A, 2.7, BLUE);
  const lap = new THREE.Group(); lap.position.y = .06; A.add(lap);
  add(lap, new RoundedBoxGeometry(3.2, .075, 2.15, 6, .035), metal, 0, .04, .12);
  const keys = paint(1024, 640, (g, w, h) => { g.fillStyle = '#0b0e15'; g.fillRect(0, 0, w, h); g.fillStyle = '#1a202c'; for (let y = 0; y < 5; y++) for (let x = 0; x < 14; x++) { g.beginPath(); g.roundRect(14 + x * 71.500, 14 + y * 70, 62, 60, 9); g.fill(); } g.beginPath(); g.roundRect(14, 364, 200, 60, 9); g.roundRect(228, 364, 540, 60, 9); g.roundRect(782, 364, 226, 60, 9); g.fill(); });
  const kb = add(lap, new THREE.PlaneGeometry(2.8, 1.750), new THREE.MeshStandardMaterial({ map: keys, roughness: .6, metalness: .2 }), 0, .0785, .2); kb.rotation.x = -Math.PI / 2; kb.scale.set(1, .7, 1); kb.position.z = -.14;
  const pad = add(lap, face(1.15, .5, .04), new THREE.MeshPhysicalMaterial({ color: '#4c5463', metalness: 1, roughness: .24 }), 0, .079, .84); pad.rotation.x = -Math.PI / 2;
  const lid = new THREE.Group(); lid.position.set(0, .07, -.94); lid.rotation.x = -.2; lap.add(lid);
  add(lid, new RoundedBoxGeometry(3.2, 2.09, .05, 6, .024), metal, 0, 1.045, -.03); add(lid, face(3.16, 2.05, .05), new THREE.MeshBasicMaterial({ color: '#010205' }), 0, 1.045, -.004);
  const scr2 = lit(feed, { transparent: true });
  const feedP = add(lid, new THREE.PlaneGeometry(3.04, 1.9), scr2, 0, 1.06, 0);
  const phA = small ? phone(null, scr2) : phone(lit(sparks)); A.add(phA);
  if (small) { lap.visible = false; phA.scale.setScalar(1.2); phA.position.y = 1.3; } else { phA.position.set(2.02, .98, .72); phA.rotation.set(-.04, -.3, 0); }
  halo(A, '#3d95ff', [6.5, 4], 0, 1.3, -1.6, .34); const bA = beam(A, 0, 0, 2.7, 9, .3);
  
  moves.push(() => { const one = clamp((cur - .35) / .5), swap = pg ? one : 0; scr2.opacity = 1 - swap; feedP.visible = swap < 1; if (small) phA.rotation.y = mix(-.16, .1, one); else { phA.position.x = mix(2.02, 3.1, one); phA.visible = one < .98; } bA.set(mix(.35, 1, one)); lampA.intensity = mix(22, 70, one); });
  // The Spotlight page waits behind the feed.
  step(A, [1], async () => { const t = pane(await tex('page'), small ? 9 : ratio), scr = lit(t); if (small) phA.show(scr); else add(lid, new THREE.PlaneGeometry(3.04, 1.9), scr, 0, 1.06, -.002); pg = t; moves.push(() => pg.to(ease(clamp((hold[1] - .38) / .6)) * (calm ? 0 : .5))); });
  });

  // B. The wall of Spotlights
  const cards = [['solar', 'SunRoof', 'Rooftop solar, paid monthly', 'CleanTech'], ['city2', 'BlockWatch', 'Fault alerts for old buildings', 'PropTech'], ['cells', 'CellCare', 'Battery checks for e-rickshaws', 'Mobility'], ['port2', 'DockPay', 'Same-day pay for dock crews', 'FinTech'], ['solar2', 'FieldSun', 'Shared solar for farm pumps', 'AgriTech'], ['city', 'NightBus', 'Late buses for shift workers', 'Mobility'],
    ['port', 'PortLink', 'Container tracking for exporters', 'Logistics'], ['cells2', 'SwapStop', 'Battery swaps at tea stalls', 'Energy'], ['city', 'LateShift', 'Night classes after work', 'EdTech', 1], ['solar', 'RoofLease', 'Rent out an unused roof', 'CleanTech', 1], ['port', 'BoxTrace', 'Proof of delivery in one photo', 'Logistics', 1], ['cells', 'PackTest', 'Lab tests for battery makers', 'Hardware', 1]];
  const wall = []; step(B, [2], async () => {
  await fonts;
  for (const [i, [im, n, l, d, f]] of cards.entries()) { const pic = await img(im); await rest(); const t = paint(1088, 799, (g, w, h) => { g.scale(1.7, 1.7); w = 640; h = 470; g.beginPath(); g.roundRect(0, 0, w, h, 34); g.clip(); g.fillStyle = '#0a1530'; g.fillRect(0, 0, w, h); cover(g, pic, 0, 0, w, 330, f); const s = g.createLinearGradient(0, 200, 0, 332); s.addColorStop(0, 'rgba(10,21,48,0)'); s.addColorStop(1, 'rgba(10,21,48,1)'); g.fillStyle = s; g.fillRect(0, 200, w, 134); g.font = '700 21px Inter,sans-serif'; const q = g.measureText(d).width; g.fillStyle = 'rgba(3,10,26,.78)'; g.beginPath(); g.roundRect(22, 22, q + 32, 42, 13); g.fill(); g.fillStyle = '#b9dcff'; g.fillText(d, 38, 50); g.fillStyle = '#fff'; g.font = '800 46px Inter,sans-serif'; g.fillText(n, 30, 382); g.fillStyle = '#cfdcf2'; g.font = '500 30px Inter,sans-serif'; g.fillText(l, 30, 430); g.fillStyle = LIME; g.beginPath(); g.arc(w - 46, 368, 11, 0, 7); g.fill(); g.strokeStyle = 'rgba(150,195,255,.4)'; g.lineWidth = 4; g.beginPath(); g.roundRect(2, 2, w - 4, h - 4, 33); g.stroke(); });
    const m = add(B, new THREE.PlaneGeometry(2.5, 1.836), lit(t, { transparent: true, opacity: 0 })), a = (i % 6 - 2.5) * .33, R = 8.2; m.position.set(Math.sin(a) * R, i < 6 ? 3.36 : 1.34, R - Math.cos(a) * R - 1.5); m.rotation.y = -a; m.base = m.position.clone(); wall.push(m); }
  halo(B, '#2f86ff', [22, 8], 0, 2.4, -3.5, .3);
  moves.push((T, i) => wall.forEach((m, n) => { const back = i === 0 ? .32 : 1; m.material.opacity = mix(m.material.opacity, i <= 1 && cur < 1.15 ? (cur < .5 ? .07 : 0) : back, calm ? 1 : .1); m.position.y = m.base.y + (calm ? 0 : Math.sin(T * .6 + n * 1.7) * .035); }));
  });

  // C. Pitch phones
  step(C, [3], async () => {
  await fonts; dais(C, 1.9, LIME); beam(C, 0, 0, 1.9, 9, .16, '#d9ffb0'); halo(C, LIME, [5, 4], 0, 1.4, -1.5, .16);
  const pitchUi = (n, l, who) => paint(1240, 2680, (g, w, h) => { g.scale(2, 2); w = 620; h = 1340; const s = g.createLinearGradient(0, h * .5, 0, h); s.addColorStop(0, 'rgba(1,5,16,0)'); s.addColorStop(.55, 'rgba(1,5,16,.82)'); s.addColorStop(1, 'rgba(1,5,16,.97)'); g.fillStyle = s; g.fillRect(0, h * .5, w, h * .5); const u = g.createLinearGradient(0, 0, 0, 190); u.addColorStop(0, 'rgba(1,5,16,.65)'); u.addColorStop(1, 'rgba(1,5,16,0)'); g.fillStyle = u; g.fillRect(0, 0, w, 190); g.fillStyle = '#fff'; g.font = '700 34px Inter,sans-serif'; g.fillText('Pitches', 44, 88);
    g.fillStyle = LIME; g.beginPath(); g.arc(78, 986, 34, 0, 7); g.fill(); g.fillStyle = '#071000'; g.font = '800 32px Inter,sans-serif'; g.textAlign = 'center'; g.fillText(who[0], 78, 998); g.textAlign = 'left'; g.fillStyle = '#dce8fa'; g.font = '600 28px Inter,sans-serif'; g.fillText(who, 128, 996); g.fillStyle = '#fff'; g.font = '800 62px Inter,sans-serif'; g.fillText(n, 44, 1092); g.fillStyle = '#c3d1e8'; g.font = '500 29px Inter,sans-serif'; g.fillText(l, 44, 1140);
    g.fillStyle = LIME; g.beginPath(); g.roundRect(44, 1180, w - 88, 84, 42); g.fill(); g.fillStyle = '#071000'; g.font = '700 32px Inter,sans-serif'; g.textAlign = 'center'; g.fillText("I'm interested", w / 2, 1234); g.textAlign = 'left'; g.fillStyle = 'rgba(255,255,255,.28)'; g.beginPath(); g.roundRect(44, 1296, w - 88, 8, 4); g.fill(); });
  const reels = []; for (const [i, [im, n, l, who]] of [['cells-tall', 'CellCare', 'Battery checks for e-rickshaws', 'Arun Pillai'], ['solar-tall', 'SunRoof', 'Rooftop solar, paid monthly', 'Riya Sen'], ['city-tall', 'NightBus', 'Late buses for shift workers', 'Sana Iqbal']].entries()) { const t = await tex(im); await rest(); const p = phone(lit(t), lit(pitchUi(n, l, who), { transparent: true })), bar = add(p, new THREE.PlaneGeometry(1, .0115), new THREE.MeshBasicMaterial({ color: LIME, toneMapped: false }), 0, -.838, .0465); C.add(p); reels.push({ p, t, bar, i }); }
  moves.push((T) => reels.forEach((r) => { const o = r.i - 1; r.p.position.set(o * 1.12, 1.18 + (calm ? 0 : Math.sin(T * .8 + r.i * 2) * .025), -Math.abs(o) * .62); r.p.rotation.y = -o * .36 + (calm ? 0 : (hold[3] - .5) * .24); const z = 1 - .1 * (.5 + .5 * Math.sin(T * .22 + r.i)); r.t.repeat.set(z, z); r.t.offset.set((1 - z) / 2, (1 - z) / 2); const g = calm ? .6 : (T * .04 + r.i * .3) % 1; r.bar.scale.x = Math.max(.001, .69 * g); r.bar.position.x = -.345 + .345 * g; }));
  tip(3, C, small ? v(.7, 1.9, .3) : v(1.3, 2.35, .3), 'hand', 'New interest', 'From a factory owner', 1, .45);
  });

  // D. The audience screen
  step(D, [4], async () => {
  const aud = await tex('aud'); dais(D, 2.500, BLUE); beam(D, 0, 0, 2.500, 9, .16); halo(D, '#3d95ff', [8, 5], 0, 1.7, -1.4, .3);
  const mon = new THREE.Group(); mon.position.y = 1.85; D.add(mon); add(mon, new RoundedBoxGeometry(3.7, 2.35, .07, 8, .034), metal, 0, 0, -.04); add(mon, face(3.67, 2.32, .05), new THREE.MeshBasicMaterial({ color: '#010205' })); add(mon, face(3.56, 2.225, .03), lit(aud), 0, 0, .002); const phD = phone(lit(aud)); phD.position.y = 1.3; phD.scale.setScalar(1.2); D.add(phD); mon.visible = !small; phD.visible = small;
  if (!small) { add(D, new RoundedBoxGeometry(.5, 1.1, .05, 4, .02), metal, 0, .62, -.14); add(D, new RoundedBoxGeometry(1.3, .035, .8, 4, .016), metal, 0, .08, -.1); }
  moves.push(() => { mon.rotation.y = mix(-.06, .08, h(4)); phD.rotation.y = mix(-.16, .12, h(4)); });
  if (!small) { tip(4, D, v(-1.75, 3.05, .5), 'M', 'Meera Joshi', 'Wants early access', 1, .15); tip(4, D, v(1.9, .8, .6), 'D', 'Dev Rao', 'Asks about a partnership', 0, .35); tip(4, D, v(-1.5, .72, .7), 'A', 'Anita Shah', 'Saved to your Shortlist', 1, .55); }
  });

  // E. Spark: a phone inside a ring that fills with five answers
  step(E, [5], async () => {
  const sparks = await tex('msparks'); dais(E, 1.500, LIME); halo(E, '#59a8ff', [5, 4.5], 0, 1.4, -1.5, .26); beam(E, 0, 0, 1.500, 9, .13);
  const phE = phone(lit(sparks)); phE.position.y = 1.35; phE.scale.setScalar(1.2); E.add(phE);
  const ring = new THREE.Group(); ring.position.y = 1.35; ring.rotation.set(-1.15, 0, 0); E.add(ring);
  const arcs = [0, 1, 2, 3, 4].map((i) => { const m = add(ring, new THREE.TorusGeometry(1.42, .026, 14, 60, T5()), new THREE.MeshBasicMaterial({ color: '#17345f', toneMapped: false })); m.rotation.z = i * Math.PI * .4 + .06; return m; }); function T5() { return Math.PI * .4 - .12; }
  const a3 = new THREE.Color('#17345f'), b3 = new THREE.Color(LIME).multiplyScalar(1.250);
  moves.push((T) => { phE.rotation.y = mix(.2, -.14, h(5)); if (!calm) ring.rotation.z = T * .12; arcs.forEach((m, n) => m.material.color.lerpColors(a3, b3, clamp(h(5) * 6.2 - n))); });
  tip(5, E, small ? v(.8, 2.1, .5) : v(1.0, 2.3, .5), 'star', 'Spotlight open', 'Five answers rated', 1, .82);
  });

  // F. The ecosystem: glass core, rings and connected parts
  step(F, [6], async () => {
  const logo = await tex('mark'), core = new THREE.Group(); core.position.y = 2.2; F.add(core);
  const shell = add(core, new THREE.SphereGeometry(.98, 64, 48), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'varying vec3 n,e,p;void main(){p=position;n=normalize(normalMatrix*normal);vec4 m=modelViewMatrix*vec4(position,1.);e=normalize(-m.xyz);gl_Position=projectionMatrix*m;}', fragmentShader: 'varying vec3 n,e,p;void main(){float f=pow(1.-max(dot(normalize(n),normalize(e)),0.),2.6);vec3 c=mix(vec3(.05,.42,1.),vec3(.58,.92,0.),smoothstep(.1,.9,p.x*.6+p.y*.6+.2));gl_FragColor=vec4(c*1.5,f*.95+.03);}' }));
  const mark = halo(core, '#fff', 1.15, 0, 0, 0, 1); mark.material.map = logo; mark.material.blending = THREE.NormalBlending; mark.scale.set(1.2 * logo.image.width / logo.image.height, 1.2, 1);
  halo(core, '#2f8cff', 4.6, 0, 0, -.8, .42);
  const rings = [[1.35, metal, .02], [1.62, new THREE.MeshBasicMaterial({ color: '#2f8cff', toneMapped: false }), .007], [1.9, metal, .012]].map(([r, m, t], i) => { const q = add(core, new THREE.TorusGeometry(r, t, 12, 200), m); q.rotation.set(.98 + i * .05, [.3, -.34, .12][i], 0); return q; });
  const parts = [['star', 'Spotlight', 'Your startup page', 1], ['play', 'Pitches', 'Short videos', 0], ['hand', 'Audience', 'People who care', 1], ['chat', 'Huddles', 'One to one talks', 0], ['users', 'Explorers', 'Honest answers', 1], ['fire', 'Sparks', 'Early ideas', 0]].map((p, i) => { const a = i / 6 * Math.PI * 2 + Math.PI / 2 - .5235; return { p, v: new THREE.Vector3(Math.cos(a) * 3.35, Math.sin(a) * 1.58, Math.sin(a * 2) * .4) }; });
  const V0 = new THREE.Vector3(), curves = []; parts.forEach((a, i) => { const b = parts[(i + 1) % 6], m = a.v.clone().add(b.v).multiplyScalar(.56); curves.push(new THREE.QuadraticBezierCurve3(a.v, m, b.v), new THREE.QuadraticBezierCurve3(V0, a.v.clone().multiplyScalar(.5).add(new THREE.Vector3(0, .18, .3)), a.v)); });
  const lines = curves.map((c, i) => add(core, new THREE.TubeGeometry(c, 48, .0065, 6), new THREE.MeshBasicMaterial({ color: i % 2 ? '#2f7fe0' : '#5a8a2a', transparent: true, opacity: .75, toneMapped: false })));
  const pulses = curves.map((c, i) => ({ c, s: halo(core, i % 2 ? '#8cc8ff' : '#b9ff3c', .2, 0, 0, 0, 1), k: (i * .37) % 1 }));
  moves.push((T) => { if (!calm) rings.forEach((r, n) => { r.rotation.y = [.3, -.34, .12][n] + Math.sin(T * .3 + n * 2) * .16; }); pulses.forEach((q) => { q.c.getPoint(calm ? q.k : (T * .16 + q.k) % 1, q.s.position); }); });
  parts.forEach(({ p, v }, i) => tip(6, core, v, p[0], p[1], p[2], p[3], .06 + i * .07));
  });

  // G. The empty stage
  step(G, [7], async () => {
  dais(G, 2.300, LIME); beam(G, 0, 0, 2.3, 9, .52); const side = [-1, 1].map((s) => { const b = new THREE.Group(); G.add(b); b.position.set(s * 4.2, 8.500, -2); const m = add(b, new THREE.CylinderGeometry(.1, 1.700, 11, 48, 1, true), beamMat(s < 0 ? '#3b93ff' : '#94eb00', .17), 0, -5.500, 0); b.s = s; return b; }); halo(G, '#bcd6ff', [6, 1.600], 0, .3, 0, .4);
  moves.push((T) => side.forEach((b) => { b.rotation.z = b.s * -.34 + (calm ? 0 : Math.sin(T * .45 + b.s) * .1); }));
  });

  // Where the camera looks. dir = side it looks from, w/h = size of the thing to fit.
  const v = (x, y, z) => new THREE.Vector3(x, y, z);
  // crop = how far a phone may run on behind the words, so it can be shown bigger.
  const big = (x, w = 1.15, h = 2.2, y = 1.3, d = -.1) => ({ t: v(x, y, 0), dir: v(d, .03, 1), w, h, crop: 1.42 });
  const views = small ? [big(0), big(0, 1.15, 2.2, 1.3, .06), { t: v(0, 2.35, -15), dir: v(0, 0, 1), w: 4.1, h: 3.9, wide: 1 }, { ...big(18, 1.2, 1.86, 1.18, 0), crop: 1.04 }, big(36), big(54, 1.15, 2.2, 1.35), { t: v(72, 2.2, 0), dir: v(0, .03, 1), w: 7.6, h: 4.3 }, { t: v(90, 1.35, 0), dir: v(0, .1, 1), w: 5.4, h: 3.7, low: 1 }] : [
    { t: v(.42, 1.12, 0), dir: v(-.2, .13, 1), w: 4.55, h: 2.7, side: 1 },
    { t: v(0, 1.2, -.6), dir: v(0, .05, 1), w: 3.3, h: 2.12 },
    { t: v(0, 2.35, -15), dir: v(0, 0, 1), w: 8.6, h: 3.9, wide: 1 },
    { t: v(18, 1.25, 0), dir: v(-.1, .05, 1), w: 3.1, h: 2.2, side: 1 },
    { t: v(36, 1.72, 0), dir: v(-.2, .04, 1), w: 3.85, h: 2.8, side: 1 },
    { t: v(54, 1.34, 0), dir: v(-.14, .06, 1), w: 2.9, h: 2.35, side: 1 },
    { t: v(72, 2.2, 0), dir: v(0, .03, 1), w: 8.6, h: 4.3 },
    { t: v(90, 1.35, 0), dir: v(0, .1, 1), w: 5.4, h: 3.7, low: 1 }];
  const home = [0, 0, 1, 2, 3, 4, 5, 6];

  // Labels that sit on 3D points
  const tips = [], box = root.querySelector('.tips'); clean.push(() => box.replaceChildren());
  const tip = (s, group, p, icon, a, b, lime, from = 0) => { const e = document.createElement('div'); e.className = 'tip' + (lime ? ' g' : ''); e.innerHTML = `<i>${icon.length > 1 ? `<svg class="i"><use href="#l3-${icon}"/></svg>` : icon}</i><span><b>${a}</b><small>${b}</small></span>`; box.append(e); tips.push({ e, s, group, p, from }); };

  let tops = [], fit = [], sized = '';
  const measure = () => { W = innerWidth; H = innerHeight; small = W <= 860; const cv = canvas.clientHeight || H; const ratio = Math.min(devicePixelRatio, small ? 2.2 : 2) * scale, size = [W, cv, ratio].join(); if (size !== sized) { sized = size; gl.setPixelRatio(ratio); gl.setSize(W, cv, false); } cam.aspect = W / cv; HH = cv; tops = scenes.map((s) => { const r = s.getBoundingClientRect(); return [r.top + scrollY, r.height]; });
    const tan = Math.tan(cam.fov * Math.PI / 360);
    fit = views.map((q) => { const sh = scenes[views.indexOf(q)].querySelector('.say').offsetHeight; let aw, ah, cx = .5, cy; if (small) { const free = innerHeight - sh - 26 - 84; aw = .94; ah = clamp(free / cv, .2, .6) * .96; cy = (84 + free / 2) / cv; if (q.crop) { ah = Math.min(.8, free / cv * q.crop); cy = 86 / cv + ah / 2; } } else if (q.side) { aw = .55; ah = .8; cx = .69; cy = .53; } else { const top = scenes[views.indexOf(q)].querySelector('.say').offsetTop + sh + 24; const free = cv - top - 20; aw = .92; ah = free / cv; cy = (top + free / 2) / cv; if (q.low) { ah = .8; cy = .6; } }
      const d = Math.max(q.w / (2 * tan * cam.aspect * aw), q.h / (2 * tan * ah)); return { p: q.t.clone().add(q.dir.clone().normalize().multiplyScalar(d)), t: q.t, cx, cy }; }); };
  let drawn = 0, HH = H, scale = 1, want = 0, cur = 0, hold = views.map(() => 0), mx = 0, my = 0, ex = 0, ey = 0;
  const read = () => { const y = scrollY; let a = 0; tops.forEach(([t, h], i) => { hold[i] = clamp((y - t) / Math.max(1, h - H)); const n = tops[i + 1]; if (y >= t) a = i + (n ? clamp((y - (t + h - H)) / H) : 0); }); want = calm ? Math.round(a) : a; };
  const h = (n) => (calm ? .9 : ease(clamp(hold[n]))); // how far a scene has played
  const look = new THREE.Vector3(), tmp = new THREE.Vector3();
  let was = 0;
  const place = (T, words = true) => {
    const dt = clamp(T - was, .001, .1); was = T;
    cur = calm ? want : Math.abs(want - cur) < .0004 ? want : mix(cur, want, 1 - Math.exp(-dt * 9.5));
    const i = Math.min(views.length - 1, Math.floor(cur)), j = Math.min(views.length - 1, i + 1), k = ease(cur - i), a = fit[i], b = fit[j];
    cam.position.lerpVectors(a.p, b.p, k); look.lerpVectors(a.t, b.t, k); cam.position.y += Math.sin(k * Math.PI) * .7;
    if (!calm) { ex = mix(ex, mx, .05); ey = mix(ey, my, .05); cam.position.x += ex * .22; cam.position.y = Math.max(.35, cam.position.y - ey * .12); if (i === 2 || j === 2) { const w = i === 2 ? 1 - k : k, s = (hold[2] - .5) * (small ? 5.5 : 2.4) * w; cam.position.x += s; look.x += s * 1; } }
    cam.lookAt(look); const far = cam.position.distanceTo(look); scene.fog.near = far + 7; scene.fog.far = far + 26; const mu = mirror.material.uniforms; mu.near.value = far + 1; mu.far.value = far + 20; mu.amt.value = small ? .05 : .09; const cx = mix(a.cx, b.cx, k), cy = mix(a.cy, b.cy, k); cam.setViewOffset(W, HH, (.5 - cx) * W, (.5 - cy) * HH, W, HH); cam.updateMatrixWorld();
    at.forEach((g, n) => { g.visible = g.userData.ready && (home[i] === n || (k > 0 && home[j] === n) || (n === 1 && home[i] === 0)); });
    moves.forEach((m) => m(T, i));
    dust.position.y = calm ? 0 : Math.sin(T * .12) * .3; dust.position.x = calm ? 0 : Math.sin(T * .07) * .4;
    if (!words) return;
    tips.forEach((q) => { const near = clamp(1 - Math.abs(cur - q.s) * 3.2), o = near * clamp((h(q.s) - q.from * .8) * 7 + (cur > q.s ? 1 : 0)); if (o < .01) { if (q.o) { q.e.style.opacity = 0; q.o = 0; } return; } q.o = o; tmp.copy(q.p); q.group.localToWorld(tmp).project(cam); const w = q.e.offsetWidth, x = clamp((tmp.x * .5 + .5) * W - w / 2, 8, W - w - 8), y = Math.max(small ? 80 : 94, (-tmp.y * .5 + .5) * HH - q.e.offsetHeight / 2); q.e.style.opacity = o; q.e.style.transform = `translate(${x.toFixed(1)}px,${(y + (1 - o) * 14).toFixed(1)}px)`; });
    scenes.forEach((s, n) => { const d = cur - n, e = s.firstElementChild.firstElementChild, o = clamp(1 - (Math.abs(d) - .06) / .3); e.style.setProperty('--o', o.toFixed(3)); e.style.setProperty('--y', calm ? '0px' : (-d * 40).toFixed(1) + 'px'); e.style.visibility = o < .02 && !e.contains(document.activeElement) ? 'hidden' : 'visible'; }); [...rail.children].forEach((e, n) => e.classList.toggle('on', n === Math.round(cur)));
  };
  measure(); read(); cur = want;
  let rt; clean.push(() => clearTimeout(rt)); addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if ((innerWidth <= 860) !== phoneView) return restart(); if (innerWidth !== W || Math.abs(innerHeight - H) > 130) { measure(); read(); drawn = 0; } }, 120); }, { signal });
  addEventListener('scroll', read, { passive: true, signal }); addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') { mx = e.clientX / W * 2 - 1; my = e.clientY / H * 2 - 1; } }, { passive: true, signal });
  document.fonts.ready.then(() => { if (signal.aborted) return; measure(); read(); drawn = 0; });
  let n = 0, t0 = 0, last = -1, busy = true; const after = root.querySelector('.after');
  const tick = (ms) => { if (signal.aborted) return; requestAnimationFrame(tick); if (document.hidden || after.getBoundingClientRect().top <= 0) return; if (calm && drawn && last === want) return; last = want; place(ms / 1000); gl.render(scene, cam); if (!drawn) { root.classList.add('on'); drawn = 1; t0 = ms; n = 0; }
    if (busy) return;
    // Slow device: drop the floor mirror, then the dust. Only then draw a few fewer pixels, so the screens stay clear.
    if (++n === 70) { const each = (ms - t0) / 70; if (each > 24 && !calm) { if (mirror.visible) mirror.visible = false; else if (dust.visible) dust.visible = false; else if (gl.getPixelRatio() > 1.2 && scale > .8) { scale -= .1; measure(); } } n = 0; t0 = ms; } };
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); flat(); }, { signal });

  // Send a scene's pictures and materials to the graphics card before it is drawn, so it does not stutter.
  const ready = async (group) => {
    signal.throwIfAborted(); const maps = new Set(); group.traverse((o) => { if (o.material?.map) maps.add(o.material.map); });
    for (const t of maps) { gl.initTexture(t); await rest(); }
    // The floor reflection needs its own version of each material.
    if (mirror.visible) { gl.setRenderTarget(mirror.getRenderTarget()); const done = compile(group); gl.setRenderTarget(null); await done; }
    await compile(group); await rest();
  };
  // Draw a scene once out of sight, then draw the current one again before the browser shows anything.
  const rehearse = (view) => {
    const keep = [cur, want], light = wall.map((m) => m.material.opacity);
    cur = want = view; place(was, false); gl.render(scene, cam);
    [cur, want] = keep; place(was, false); wall.forEach((m, k) => { m.material.opacity = light[k] ?? 0; }); gl.render(scene, cam);
  };
  // Build the scene on screen first and show it. Then the others, nearest first.
  const away = (s) => Math.min(...s.views.map((q) => Math.abs(q - want)));
  await ready(scene);
  while (steps.length) {
    if (!shown && steps.every((s) => away(s) >= 1)) { shown = true; requestAnimationFrame(tick); }
    steps.sort((a, b) => away(a) - away(b));
    const s = steps.shift(), seen = shown && away(s) < 1;
    await s.make(); await ready(s.group); s.group.userData.ready = true;
    if (seen || (shown && away(s) < 1)) canvas.animate([{ opacity: 0 }, { opacity: 1 }], 600); else if (shown) rehearse(s.views[0]);
    drawn = shown ? 0 : drawn; await rest();
  }
  if (!shown) { shown = true; requestAnimationFrame(tick); }
  busy = false; n = 0; t0 = performance.now();
}
