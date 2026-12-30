import * as THREE from "three";
import { outlineRadius } from "../lib/illustration";
import { type Frame, type Sample } from "./timeline";

const porcelain = "#f0ebd4";
function surface(w: number, h: number) {
  const canvas =
    typeof OffscreenCanvas === "undefined"
      ? document.createElement("canvas")
      : new OffscreenCanvas(w, h);
  canvas.width = w;
  canvas.height = h;
  return canvas.getContext("2d")!;
}
type Brush = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

function ring(
  ctx: Brush,
  x: number,
  y: number,
  r: number,
  stroke: string,
  weight: number,
) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = weight;
  ctx.stroke();
}

export function featuredSample(sample: Sample) {
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(0, 1, 1, 0, 0.1, 10);
  camera.position.z = 2;
  const geometry = new THREE.PlaneGeometry();
  function print(
    texture: THREE.CanvasTexture<HTMLCanvasElement | OffscreenCanvas>,
  ) {
    texture.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  }
  const reticle = surface(96, 96);
  ring(reticle, 48, 48, 27, "#10272b", 6);
  ring(reticle, 48, 48, 27, porcelain, 3);
  reticle.strokeStyle = porcelain;
  reticle.lineWidth = 2.6;
  reticle.beginPath();
  reticle.moveTo(78, 48);
  reticle.lineTo(89, 48);
  reticle.moveTo(18, 48);
  reticle.lineTo(7, 48);
  reticle.moveTo(48, 78);
  reticle.lineTo(48, 89);
  reticle.moveTo(48, 18);
  reticle.lineTo(48, 7);
  reticle.stroke();
  const locatorPrint = new THREE.CanvasTexture(reticle.canvas);
  const locator = print(locatorPrint);
  locator.scale.set(35, 35, 1);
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

  // An enlarged registration mark stays centred on the row, including during
  // a dissolve back to its position in the field. Read the votes clockwise.
  const face = surface(384, 384);
  const mid = 192;
  const halo = face.createRadialGradient(mid, mid, 94, mid, mid, 189);
  halo.addColorStop(0, "rgba(238,236,203,.40)");
  halo.addColorStop(0.73, "rgba(218,236,210,.14)");
  halo.addColorStop(1, "rgba(218,236,210,0)");
  face.fillStyle = halo;
  face.fillRect(0, 0, 384, 384);
  face.beginPath();
  face.arc(mid, mid, 142, 0, Math.PI * 2);
  face.fillStyle = "rgba(16,39,42,.92)";
  face.fill();
  ring(face, mid, mid, 142, "#b9cfc0", 2);
  // Scale the measured outline uniformly so its irregularity stays visible.
  face.beginPath();
  for (let i = 0; i <= 180; i++) {
    const angle = (Math.PI * i) / 90,
      r = (84 * outlineRadius(sample, angle)) / sample.mean_radius;
    const px = mid + r * Math.cos(angle),
      py = mid + r * Math.sin(angle);
    if (i) face.lineTo(px, py);
    else face.moveTo(px, py);
  }
  face.closePath();
  face.fillStyle = "rgba(204,216,192,.16)";
  face.fill();
  face.strokeStyle = "#f0eed5";
  face.lineWidth = 3;
  face.stroke();
  face.textAlign = "center";
  face.textBaseline = "middle";
  face.fillStyle = "#fff9df";
  face.font = "70px Georgia,serif";
  face.fillText(String(sample.id), mid, mid);
  sample.votes.forEach((vote, i) => {
    const angle = (Math.PI * 2 * i) / sample.votes.length - Math.PI / 2;
    const x = mid + 119 * Math.cos(angle),
      y = mid + 119 * Math.sin(angle);
    const color = vote ? "#f1c087" : "#a2ddd1";
    ring(face, x, y, 11, color, 4);
    if (vote) {
      face.fillStyle = color;
      face.fill();
    }
  });
  const detailPrint = new THREE.CanvasTexture(face.canvas);
  const detail = print(detailPrint);
  detail.renderOrder = 3;

  // Each vertex of this line lands on the corresponding print, including
  // the perspective offset between plates in the fan.
  const points = new THREE.BufferAttribute(
    new Float32Array(sample.votes.length * 3),
    3,
  ).setUsage(THREE.DynamicDrawUsage);
  const path = new THREE.BufferGeometry();
  path.setAttribute("position", points);
  const filament = new THREE.Line(
    path,
    new THREE.LineBasicMaterial({
      color: porcelain,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    }),
  );
  filament.frustumCulled = false;
  scene.add(filament);
  path.setAttribute(
    "classVote",
    new THREE.Float32BufferAttribute(sample.votes, 1),
  );
  const ink = new THREE.ShaderMaterial({
    uniforms: { opacity: { value: 1 }, diameter: { value: 9 } },
    transparent: true,
    depthTest: false,
    depthWrite: false,
    vertexShader: `attribute float classVote;varying float filled;uniform float diameter;
      void main(){filled=classVote;gl_PointSize=diameter;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying float filled;uniform float opacity;
      void main(){
        float d=length(gl_PointCoord-.5)*2.;
        float stroke=(1.-smoothstep(.62,.78,d))*mix(smoothstep(.29,.46,d),1.,filled);
        float halo=(1.-smoothstep(.45,1.,d))*.25;
        gl_FragColor=vec4(mix(vec3(.62,.88,.83),vec3(.98,.80,.53),filled),opacity*max(stroke,halo));
      }`,
  });
  const register = new THREE.Points(path, ink);
  register.frustumCulled = false;
  register.renderOrder = 1;
  scene.add(register);
  let width = 1,
    height = 1;
  tag.scale.set(56, 17.5, 1);
  function resize(w: number, h: number) {
    width = w;
    height = h;
    camera.right = w;
    camera.top = h;
    camera.updateProjectionMatrix();
  }
  function arrange(
    frame: Frame,
    x: number,
    y: number,
    projectedVote: (id: number, index: number) => THREE.Vector3,
    pixelRatio: number,
  ) {
    locator.position.set(x, y, 0);
    tag.position.set(x + 39, y + 14, 0);
    locator.material.opacity = tag.material.opacity = 1 - frame.glass;
    const size = Math.min(width * 0.31, height * 0.235, 196);
    detail.position.set(x, y, 0);
    detail.scale.setScalar(size);
    detail.material.opacity = frame.glass;
    detail.visible = register.visible = filament.visible = frame.glass > 0.001;
    if (filament.visible) {
      for (let i = 0; i < sample.votes.length; i++) {
        const p = projectedVote(sample.id, i);
        points.setXYZ(i, ((p.x + 1) * width) / 2, ((p.y + 1) * height) / 2, 0);
      }
      points.needsUpdate = true;
      ink.uniforms.opacity.value = frame.glass;
      ink.uniforms.diameter.value =
        Math.min(15, Math.max(7, width * 0.009)) * pixelRatio;
      filament.material.opacity = 0.65 * frame.glass * frame.spread;
    }
  }
  return {
    scene,
    camera,
    resize,
    arrange,
    dispose() {
      geometry.dispose();
      tag.material.dispose();
      locator.material.dispose();
      detail.material.dispose();
      detailPrint.dispose();
      path.dispose();
      filament.material.dispose();
      ink.dispose();
      locatorPrint.dispose();
      tagPrint.dispose();
    },
  };
}
