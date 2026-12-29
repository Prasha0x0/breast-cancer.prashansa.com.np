import * as THREE from "three";
import { slideAtlas } from "./slide-atlas";
import { featuredRow } from "../lib/illustration";
import { project } from "./projection";
import type { FilmData, Frame } from "./timeline";

const width = 7.5;
const height = 2.5;
const textureWidth = 1024;
const textureHeight = 344;

// A stain and the ink on its slide share one texture. All models use the
// same projection, limits and drawing order to keep the samples registered.
function printSlides(data: FilmData) {
  const rows = data.samples
    .map((sample) => ({
      sample,
      point: project(sample.pc[0], sample.pc[1], sample.pc[2]),
      split: sample.votes.some((v) => v !== sample.votes[0]),
    }))
    .sort((a, b) => b.point.depth - a.point.depth);
  const xs = rows.map((r) => r.point.x),
    ys = rows.map((r) => r.point.y);
  const xmin = Math.min(...xs),
    xmax = Math.max(...xs);
  const ymin = Math.min(...ys),
    ymax = Math.max(...ys);

  const localPositions = new Map<number, THREE.Vector3>();
  for (const { sample, point } of rows) {
    const x = 205 + (741 * (point.x - xmin)) / (xmax - xmin);
    const y = 312 - (278 * (point.y - ymin)) / (ymax - ymin);
    localPositions.set(
      sample.id,
      new THREE.Vector3(
        width * (x / textureWidth - 0.5),
        height * (0.5 - y / textureHeight),
        0,
      ),
    );
  }
  const focus = localPositions.get(featuredRow)!;

  const textures = [...data.model_names, "Agreement"].map((name, model) => {
    const merged = model === data.model_names.length;
    const surface =
      typeof OffscreenCanvas === "undefined"
        ? document.createElement("canvas")
        : new OffscreenCanvas(textureWidth, textureHeight);
    surface.width = textureWidth;
    surface.height = textureHeight;
    const ctx = surface.getContext("2d")!;
    const ordinal = merged ? "Σ" : String(model + 1).padStart(2, "0");
    ctx.textAlign = "center";
    ctx.fillStyle = "#1e393b";
    ctx.font = "56px serif";
    ctx.fillText(ordinal, 90, 167);
    ctx.fillRect(43, 185, 94, 1.5);
    ctx.font = "14px sans-serif";
    const words = name.split(" ");
    const lines: string[] = [""];
    words.forEach((word) => {
      const last = lines.length - 1;
      if (lines[last] && ctx.measureText(lines[last] + " " + word).width > 148)
        lines.push(word);
      else lines[last] = (lines[last] + " " + word).trim();
    });
    lines.forEach((line, i) => ctx.fillText(line, 90, 212 + i * 20));
    // The small accession number stays exposed along the upper bevel.
    ctx.fillStyle = "#d6e7df";
    ctx.font = "18px monospace";
    ctx.fillText(ordinal, 983, 25);
    for (const { sample, split } of rows) {
      const local = localPositions.get(sample.id)!;
      const x = (local.x / width + 0.5) * textureWidth;
      const y = (0.5 - local.y / height) * textureHeight;
      const r = 0.31 * sample.mean_radius * (merged && !split ? 0.74 : 1);
      const vote = merged ? sample.votes[0] : sample.votes[model];
      if (merged && split) {
        const glow = ctx.createRadialGradient(x, y, r * 0.35, x, y, r * 2.45);
        glow.addColorStop(0, "rgba(251,250,227,.88)");
        glow.addColorStop(0.55, "rgba(234,246,231,.39)");
        glow.addColorStop(1, "rgba(234,246,231,0)");
        ctx.fillStyle = glow;
        ctx.fillRect(x - r * 2.5, y - r * 2.5, r * 5, r * 5);
      }
      ctx.beginPath();
      for (let i = 0; i <= 18; i++) {
        const a = (i * Math.PI) / 9;
        const radius =
          r * (1 + sample.mean_concavity * Math.cos(3 * a + sample.id));
        const px = x + radius * Math.cos(a),
          py = y + radius * Math.sin(a);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle =
        merged && split
          ? "#e2e8dc"
          : vote
            ? "rgba(240,188,112,.95)"
            : "rgba(91,194,184,.64)";
      ctx.fill();
      ctx.strokeStyle =
        merged && split ? "#fffae9" : vote ? "#f3d4a0" : "#b1eadb";
      ctx.lineWidth = vote ? 0.8 : 1.4;
      ctx.stroke();
      if (split) {
        ctx.beginPath();
        ctx.arc(x, y, r + 1.5, 0, 2 * Math.PI);
        ctx.strokeStyle = "rgba(244,246,225,.8)";
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }
    const texture = new THREE.CanvasTexture(surface);
    texture.anisotropy = 2;
    return texture;
  });
  const composite = textures.pop()!;
  return { textures, composite, localPositions, focus };
}

const vertex = `
varying vec2 coord;
void main(){
  coord=uv;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`;

const glass = `
uniform sampler2D stain;
uniform sampler2D composite;
uniform float depth, opacityScale, inspect, labeled;
varying vec2 coord;
void main(){
  vec2 p=coord;
  vec2 q=abs((p-.5)*vec2(3.,1.))-vec2(1.479,.479);
  float distanceToEdge=.021-length(max(q,0.))-min(max(q.x,q.y),0.);
  float aa=max(fwidth(distanceToEdge),.001);
  float coverage=smoothstep(-aa,aa,distanceToEdge);
  if(coverage<.01) discard;

  // A strip light above the right end catches the polished upper lip.
  float beam=exp(-8.*pow(abs(p.x-.72+.24*(p.y-.5)+depth*.10),2.));
  float edge=1.-smoothstep(.002,.006+aa,distanceToEdge);
  float bevel=exp(-abs(distanceToEdge-.012)/(.0025+aa));
  float glint=edge*(.17+.78*beam*(.34+.66*p.y)) + bevel*.32*beam + edge*.52*smoothstep(.88,.995,p.x)*(.48+.52*p.y);
  float wash=exp(-10.*pow(abs(p.x+.17*p.y-.75),2.));
  float frost=1.-smoothstep(.174,.176,p.x);
  vec3 glassColor=mix(vec3(.075,.16,.18),vec3(.28,.42,.42),wash);
  vec3 enamel=mix(vec3(.43,.53,.51),vec3(.76,.80,.74),.5*p.y+.5*(1.-depth));
  vec3 color=mix(glassColor,enamel,frost);
  float opacity=mix(.32+.19*wash,.88,frost);
  vec4 ink=mix(texture2D(stain,p),texture2D(composite,p),inspect);
  ink.a*=mix(smoothstep(.175,.2,p.x)*(1.-smoothstep(.92,.955,p.y)),1.,labeled);
  color=mix(color,ink.rgb,ink.a);
  opacity=mix(opacity,1.,ink.a);
  color=mix(color,vec3(.85,.98,.94),clamp(glint,0.,1.));
  opacity=max(opacity,glint);
  gl_FragColor=vec4(color*(1.-.21*depth),coverage*opacity*opacityScale);
}`;

export function glassSlides(data: FilmData, standalone: boolean) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 60);
  camera.position.z = 15;
  const group = new THREE.Group();
  group.rotation.set(-0.48, -0.33, 0.21, "ZXY");
  scene.add(group);
  const { textures, composite, localPositions, focus } = printSlides(data);
  const geometry = new THREE.PlaneGeometry(width, height);
  const faces = textures.map((texture, index) => {
    const depth = index / Math.max(1, textures.length - 1);
    const material = new THREE.ShaderMaterial({
      uniforms: {
        stain: { value: texture },
        depth: { value: depth },
        composite: { value: composite },
        inspect: { value: 0 },
        labeled: { value: standalone ? 0 : 1 },
        opacityScale: { value: 1 },
      },
      transparent: true,
      depthWrite: false,
      vertexShader: vertex,
      fragmentShader: glass,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set((depth - 0.5) * 1.45, (depth - 0.5) * 4.6, -depth * 2);
    mesh.renderOrder = textures.length - index;
    group.add(mesh);
    return mesh;
  });
  let batch: ReturnType<typeof slideAtlas> | undefined;
  let low = false;
  function setDetail(detail: number) {
    low = detail <= 0.5;
    if (low && !batch) {
      batch = slideAtlas(textures, composite, !standalone);
      group.add(batch.mesh);
    }
    if (batch) batch.mesh.visible = low;
  }
  const stage = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: false,
    uniforms: {
      fade: { value: 1 },
      detail: { value: 1 },
      aspect: { value: 1 },
      center: { value: new THREE.Vector2() },
    },
    vertexShader:
      "varying vec2 c;void main(){c=uv;gl_Position=vec4(position.xy,0.,1.);}",
    fragmentShader: `varying vec2 c;uniform float aspect,fade,detail;uniform vec2 center;
    void main(){
      vec2 p=(c-center)*vec2(aspect,1.);
      float light=exp(-dot(p,p)*3.);
      float shadow=exp(-18.*pow(abs(p.x-.1),2.)-80.*pow(abs(p.y+.17),2.));
      vec3 col=mix(vec3(.033,.073,.084),vec3(.155,.24,.25),light)-shadow*.045;
      if(detail>.5){
        float grain=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
        col+=(grain-.5)*.008;
      }
      gl_FragColor=vec4(col,fade);
    }`,
  });
  const background = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), stage);
  background.frustumCulled = false;
  background.renderOrder = -1;
  scene.add(background);
  scene.updateMatrixWorld(true);
  camera.updateMatrixWorld();
  const corners = faces.flatMap((mesh) =>
    [-1, 1].flatMap((x) =>
      [-1, 1].map((y) =>
        mesh.localToWorld(
          new THREE.Vector3((x * width) / 2, (y * height) / 2, 0),
        ),
      ),
    ),
  );
  const centered = new THREE.Vector3(),
    target = new THREE.Vector3();
  const transform = new THREE.Matrix4(),
    clip = new THREE.Vector3();
  let baseZoom = 1,
    centerX = 0.715,
    centerY = 0.49;
  function resize(w: number, h: number) {
    const tall = w <= 650 && h > w;
    centerX = tall || standalone ? 0.5 : w < 900 ? 0.735 : 0.715;
    centerY = standalone ? 0.5 : tall ? 0.51 : 0.49;
    camera.aspect = w / h;
    camera.zoom = 1;
    camera.updateProjectionMatrix();
    const bounds = new THREE.Box3().setFromPoints(
      corners.map((p) => p.clone().project(camera)),
    );
    const span = bounds.getSize(new THREE.Vector3()),
      middle = bounds.getCenter(new THREE.Vector3());
    baseZoom =
      Math.min(
        (tall ? 2.72 : w < 900 ? 0.99 : 1.09) / span.x,
        (tall ? 0.86 : h < 500 ? 1.18 : 1.43) / span.y,
      );
    if (standalone) baseZoom = Math.min(1.76 / span.x, 1.59 / span.y);
    centered.copy(middle);
    stage.uniforms.aspect.value = w / h;
    stage.uniforms.center.value.set(centerX, 1 - centerY);
  }
  function arrange(frame: Frame) {
    const { glass: fade, spread, inspection } = frame;
    group.rotation.set(
      -0.48 + 0.27 * inspection,
      -0.33 + frame.tilt + 0.18 * inspection,
      0.21 - 0.15 * inspection,
      "ZXY",
    );
    // At low resolution the nearly registered plates cover the same pixels.
    // Fade the lower layers out sooner while the top plate stays visible.
    const layerFade = low
      ? THREE.MathUtils.smoothstep(spread, 0.10, 0.36)
      : Math.min(1, spread * 7);
    faces.forEach((face, i) => {
      const d = face.material.uniforms.depth.value;
      face.position.set(
        (d - 0.5) * 1.45 * spread,
        (d - 0.5) * 4.6 * spread,
        -d * (0.006 + 1.994 * spread),
      );
      face.material.uniforms.opacityScale.value =
        fade * (1 - .92 * frame.closeup) * (i === 0 ? 1 : layerFade);
      face.material.uniforms.inspect.value = i === 0 ? inspection : 0;
      face.visible = !low && face.material.uniforms.opacityScale.value > 0.0001;
    });
    if (low) batch!.update(faces);
    // A dissolve already has the microscope field behind it.
    background.visible = !low || fade >= 1;
    stage.uniforms.fade.value = fade;
    stage.uniforms.detail.value = low ? 0.5 : 1;
    scene.updateMatrixWorld(true);
    camera.zoom = 1;
    camera.updateProjectionMatrix();
    target.copy(focus).applyMatrix4(faces[0].matrixWorld).project(camera);
    target.lerp(centered, 1 - inspection);
    camera.zoom = baseZoom * (1 + 0.92 * inspection);
    camera.updateProjectionMatrix();
    camera.projectionMatrix.elements[8] +=
      target.x * camera.zoom - (2 * centerX - 1);
    camera.projectionMatrix.elements[9] +=
      target.y * camera.zoom - (1 - 2 * centerY);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    transform
      .multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      .multiply(faces[0].matrixWorld);
  }
  function projectedVote(id: number, model: number) {
    return clip.copy(localPositions.get(id)!).applyMatrix4(faces[model].matrixWorld).project(camera);
  }
  function projectedStain(id: number) {
    return clip.copy(localPositions.get(id)!).applyMatrix4(transform);
  }
  return {
    scene,
    camera,
    resize,
    arrange,
    setDetail,
    projectedStain,
    projectedVote,
    dispose() {
      batch?.dispose();
      composite.dispose();
      textures.forEach((texture) => texture.dispose());
      faces.forEach((face) => face.material.dispose());
      geometry.dispose();
      background.geometry.dispose();
      stage.dispose();
    },
  };
}
