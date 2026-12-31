// Studio light: soft boxes that the metal and glass reflect.
// Working it out takes a new visitor's computer about two seconds, so the result is saved in studio-light.webp.
// After changing a box in drawLight, save the picture again: run bakeLight() in development and store what it returns.
import * as THREE from 'three';
import saved from '../../assets/landing3d/studio-light.webp';

const BRIGHTEST = 9; // The picture stores sqrt(light / BRIGHTEST), which keeps the dark parts smooth.

function drawLight(gl) {
  const s = new THREE.Scene(); s.background = new THREE.Color('#02040a');
  const box = (c, p, x, y, z, w, h) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(p), side: 2 })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  box('#dfeaff', 9, 0, 9, 1, 7, 3); box('#2d8cff', 8, -9, 3, 1, 2.4, 9); box('#a4f52a', 4.500, 9, 2.500, -1, 1.300, 8); box('#c8dcff', 2.500, 0, 3, 10, 9, 1.200); box('#2a4a80', .5, 0, 2, -10, 14, 2);
  const g = new THREE.PMREMGenerator(gl), target = g.fromScene(s, .02); g.dispose(); return target;
}

let file;
/** Starts the download early. */
export const fetchLight = () => file ||= new THREE.ImageLoader().loadAsync(saved);

/** The light as a texture for scene.environment. */
export async function studioLight(gl) {
  let image;
  try { image = await fetchLight(); } catch { file = null; return drawLight(gl).texture; }
  const map = new THREE.Texture(image); map.minFilter = map.magFilter = THREE.NearestFilter; map.generateMipmaps = false; map.needsUpdate = true;
  const target = new THREE.WebGLRenderTarget(image.width, image.height, { type: THREE.HalfFloatType, generateMipmaps: false, depthBuffer: false });
  target.texture.mapping = THREE.CubeUVReflectionMapping;
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthTest: false, uniforms: { map: { value: map } }, vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: `uniform sampler2D map;varying vec2 v;void main(){vec3 c=texture2D(map,v).rgb;gl_FragColor=vec4(c*c*${BRIGHTEST}.,1.);}` }));
  quad.frustumCulled = false;
  gl.setRenderTarget(target); gl.render(quad, new THREE.Camera()); gl.setRenderTarget(null);
  map.dispose(); quad.geometry.dispose(); quad.material.dispose();
  return target.texture;
}

/** Development only: returns the light as a PNG address, to save as studio-light.webp (lossless). */
export function bakeLight() {
  const gl = new THREE.WebGLRenderer(), target = drawLight(gl), { width: w, height: h } = target, px = new Uint16Array(w * h * 4);
  gl.readRenderTargetPixels(target, 0, 0, w, h, px); gl.dispose();
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), out = g.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let k = 0; k < 4; k++) out.data[(y * w + x) * 4 + k] = k === 3 ? 255 : Math.round(Math.sqrt(Math.min(1, THREE.DataUtils.fromHalfFloat(px[((h - 1 - y) * w + x) * 4 + k]) / BRIGHTEST)) * 255);
  g.putImageData(out, 0, 0); return c.toDataURL('image/png');
}
