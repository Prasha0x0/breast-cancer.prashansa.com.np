import * as THREE from "three";
import { outlineRadius } from "../lib/illustration";
import { specimenFraming, type Frame, type Sample } from "./timeline";

const porcelain = "#f0ebd4", teal = "#a7dad0", ochre = "#ecc28a";
function surface(w: number, h: number) {
  const canvas = typeof OffscreenCanvas === "undefined" ?
    document.createElement("canvas") : new OffscreenCanvas(w, h);
  canvas.width = w;
  canvas.height = h;
  return canvas.getContext("2d")!;
}
type Brush = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

function ring(ctx: Brush, x: number, y: number, r: number, stroke: string, weight: number) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = weight;
  ctx.stroke();
}

function specimenPrint(sample: Sample) {
  const ctx = surface(640, 640);
  const mid = 320;
  function outline(factor: number) {
    ctx.beginPath();
    for (let i = 0; i <= 256; i++) {
      const angle = i * Math.PI / 128;
      const r = 8.55 * outlineRadius(sample, angle) * factor;
      const x = mid + r * Math.cos(angle), y = mid + r * Math.sin(angle);
      if (i) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }
    ctx.closePath();
  }
  ring(ctx, mid, mid, 222, "rgba(172,201,190,.48)", 1.5);
  ring(ctx, mid, mid, 261, "rgba(172,201,190,.34)", 1);
  const skin = ctx.createRadialGradient(284, 276, 5, 314, 317, 176);
  skin.addColorStop(0, "#c6af8c");
  skin.addColorStop(.5, "#9c866c");
  skin.addColorStop(.78, "#766e5c");
  skin.addColorStop(1, "#c6baa0");
  outline(1);
  ctx.fillStyle = skin;
  ctx.fill();
  ctx.strokeStyle = porcelain;
  ctx.lineWidth = 2.6;
  ctx.stroke();
  // An engraved surface treatment. Only the bounding outline and the class
  // mark encode measurements. The drawing is an illustration of a record.
  ctx.save();
  ctx.clip();
  let seed = sample.id + 1;
  for (let i = 0; i < 5200; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const x = 127 + (seed & 511) * .77, y = 127 + ((seed >>> 10) & 511) * .77;
    ctx.fillStyle = seed & 512 ? "rgba(255,249,224,.12)" : "rgba(40,44,36,.14)";
    ctx.fillRect(x, y, 1.5, 1);
  }
  ctx.restore();
  for (const f of [.96, .90, .77, .62]) {
    outline(f);
    ctx.strokeStyle = "rgba(249,231,195,.27)";
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }
  ring(ctx, mid, mid, 7, porcelain, 2.8);
  if (sample.malignant) {
    ctx.fillStyle = porcelain;
    ctx.fill();
  }
  return new THREE.CanvasTexture(ctx.canvas);
}

// One texture tile per model. Its ordinal follows the saved vote array.
function votePrint(sample: Sample) {
  const side = 96, cols = 4, rows = Math.ceil(sample.votes.length / cols);
  const ctx = surface(side * cols, side * rows);
  sample.votes.forEach((vote, index) => {
    const x = (index % cols + .5) * side, y = (Math.floor(index / cols) + .5) * side;
    ring(ctx, x, y, 18, vote ? ochre : teal, 4);
    ctx.fillStyle = vote ? ochre : "#1b3436";
    ctx.fill();
    if (!vote) ring(ctx, x, y, 11, teal, 1.8);
    ctx.font = "25px sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = porcelain;
    ctx.fillText(String(index + 1).padStart(2, "0"), x, y - 25);
  });
  return { texture: new THREE.CanvasTexture(ctx.canvas), cols, rows };
}

export function featuredSample(sample: Sample) {
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(0, 1, 1, 0, .1, 10);
  camera.position.z = 2;
  const portrait = specimenPrint(sample);
  const geometry = new THREE.PlaneGeometry();
  function print(texture: THREE.CanvasTexture<HTMLCanvasElement | OffscreenCanvas>) {
    texture.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.MeshBasicMaterial({
      map: texture, transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  }
  const specimen = print(portrait);
  const reticle = surface(96, 96);
  ring(reticle,48,48,27,"#10272b",6);
  ring(reticle,48,48,27,porcelain,3);
  reticle.strokeStyle = porcelain;
  reticle.lineWidth = 2.6;
  reticle.beginPath();
  reticle.moveTo(78,48); reticle.lineTo(89,48);
  reticle.moveTo(18,48); reticle.lineTo(7,48);
  reticle.moveTo(48,78); reticle.lineTo(48,89);
  reticle.moveTo(48,18); reticle.lineTo(48,7);
  reticle.stroke();
  const locatorPrint = new THREE.CanvasTexture(reticle.canvas);
  const locator = print(locatorPrint);
  locator.scale.set(35,35,1);
  const annotation = surface(256, 80);
  annotation.fillStyle = "#133032";
  annotation.fillRect(1, 1, 254, 78);
  annotation.strokeStyle = "#93aaa1";
  annotation.strokeRect(1, 1, 254, 78);
  annotation.font = "39px sans-serif";
  annotation.fillStyle = porcelain;
  annotation.textAlign = "center";
  annotation.fillText("Row " + sample.id, 128, 54);
  const tagPrint = new THREE.CanvasTexture(annotation.canvas);
  const tag = print(tagPrint);
  tag.renderOrder = 2;
  const marks = votePrint(sample);
  const marksGeometry = new THREE.PlaneGeometry();
  const tiles = new THREE.InstancedBufferAttribute(
    Float32Array.from(sample.votes, (_, i) => i), 1,
  );
  marksGeometry.setAttribute("tile", tiles);
  const marksMaterial = new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false,
    uniforms: { sheet: { value: marks.texture }, opacity: { value: 1 },
      grid: { value: new THREE.Vector2(marks.cols, marks.rows) } },
    vertexShader: `attribute float tile; uniform vec2 grid; varying vec2 coord;
      void main() {
        coord=(vec2(mod(tile,grid.x),grid.y-1.-floor(tile/grid.x))+uv)/grid;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader: `uniform sampler2D sheet; uniform float opacity; varying vec2 coord;
      void main(){vec4 ink=texture2D(sheet,coord);gl_FragColor=vec4(ink.rgb,ink.a*opacity);}`,
  });
  const votes = new THREE.InstancedMesh(marksGeometry, marksMaterial, sample.votes.length);
  votes.frustumCulled = false;
  votes.renderOrder = 1;
  votes.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(votes);
  const matrix = new THREE.Matrix4();
  let w = 1, h = 1;
  function resize(width: number, height: number) {
    w = width; h = height;
    camera.right = w; camera.top = h;
    camera.updateProjectionMatrix();
  }
  function arrange(f: Frame, centered: boolean, x: number, y: number,
    projectedVote: (id: number, model: number) => THREE.Vector3) {
    const opening = specimenFraming(w,h,centered);
    const amount = f.closeup;
    const mix = THREE.MathUtils.lerp;
    const px = mix(x, opening.x, amount), py = mix(y, opening.y, amount);
    // A small open reticle stays registered to the row through the cloud,
    // the vote stack and the final probability axis.
    const extent = mix(27, opening.radius * 2.43, amount);
    specimen.position.set(px, py, 0);
    specimen.scale.set(extent, extent, 1);
    specimen.visible = amount > .001;
    specimen.material.opacity = amount;
    locator.position.copy(specimen.position);
    locator.visible = amount < .999;
    locator.material.opacity = 1 - amount;
    const tagWidth = mix(55, 74, amount);
    tag.scale.set(tagWidth, tagWidth * .3125, 1);
    tag.position.set(mix(px+34,px,amount),mix(py+13,py-opening.radius*1.23,amount),0);
    votes.visible = f.glass > .01;
    if (!votes.visible) return;
    marksMaterial.uniforms.opacity.value = f.glass * Math.max(amount, f.spread);
    for (let i = 0; i < sample.votes.length; i++) {
      const angle = i * 2 * Math.PI / sample.votes.length - Math.PI / 2;
      const point = projectedVote(sample.id, i);
      const size = mix(17, Math.max(23, opening.radius * .23), amount);
      matrix.makeScale(size, size, 1);
      matrix.setPosition(
        mix((point.x+1)*w/2,px+opening.radius*.91*Math.cos(angle),amount),
        mix((point.y+1)*h/2,py-opening.radius*.91*Math.sin(angle),amount), 0,
      );
      votes.setMatrixAt(i, matrix);
    }
    votes.instanceMatrix.needsUpdate = true;
  }
  return { scene, camera, arrange, resize, dispose() {
    votes.dispose(); marksGeometry.dispose(); marksMaterial.dispose(); marks.texture.dispose();
    geometry.dispose(); specimen.material.dispose(); tag.material.dispose();
    locatorPrint.dispose(); locator.material.dispose();
    tagPrint.dispose(); portrait.dispose();
  }};
}
