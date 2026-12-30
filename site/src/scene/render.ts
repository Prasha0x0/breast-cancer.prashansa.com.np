import * as THREE from "three";
import { cells, lowCells } from "./optics";
import { microscopeField } from "./field";
import { featuredRow } from "../lib/illustration";
import { featuredSample } from "./featured-sample";
import { glassSlides } from "./slides";
import { project, samplePosition, scoreX } from "./projection";
import { displayThreshold } from "./captions";
import {
  frameAt,
  framing,
  sampleAt,
  type FilmData,
  type Frame,
} from "./timeline";
type Quality = { pixelRatio: number; detail: number };

export function createField(
  canvas: HTMLCanvasElement | OffscreenCanvas,
  data: FilmData,
  onFrame: (frame: Frame) => void,
  centered = false,
) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false,
    depth: false,
    alpha: false,
  });
  renderer.autoClear = false;
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
  camera.position.z = 80;
  const rows = data.samples
    .map((sample) => {
      const p = project(sample.pc[0], sample.pc[1], sample.pc[2]);
      const firstSplit = sample.votes.findIndex((v) => v !== sample.votes[0]);
      return { sample, p, firstSplit };
    })
    .sort((a, b) => b.p.depth - a.p.depth);
  const field = microscopeField(
    [0, 1].map((group) =>
      rows.filter((r) => r.sample.cluster_malignant === group).map((r) => r.p),
    ),
  );
  scene.add(field.mesh);
  const slides = glassSlides(data, centered);
  const selected = rows.findIndex(({ sample }) => sample.id === featuredRow);
  const featured = featuredSample(rows[selected].sample);
  function drawFeatured(f: Frame, x: number, y: number) {
    featured.arrange(f, x, y, slides.projectedVote, renderer.getPixelRatio());
    renderer.render(featured.scene, featured.camera);
  }

  const geometry = new THREE.BufferGeometry();
  const position = new THREE.BufferAttribute(
    new Float32Array(rows.length * 3),
    3,
  ).setUsage(THREE.DynamicDrawUsage);
  const cell = new THREE.BufferAttribute(
    new Float32Array(rows.length * 4),
    4,
  ).setUsage(THREE.DynamicDrawUsage);
  const stage = new THREE.BufferAttribute(
    new Float32Array(rows.length * 2),
    2,
  ).setUsage(THREE.DynamicDrawUsage);
  const diameter = new THREE.Float32BufferAttribute(
    rows.map(({ sample, p }) => sample.mean_radius * 0.04 * p.magnification),
    1,
  );
  geometry.setAttribute("position", position);
  geometry.setAttribute("cell", cell);
  geometry.setAttribute("stage", stage);
  geometry.setAttribute("diameter", diameter);
  const uniforms = {
    scale: { value: 1 },
    entrance: { value: 0 },
    votes: { value: 0 },
    cloudOpacity: { value: 1 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    vertexShader: `
      attribute vec4 cell;
      attribute vec2 stage;
      attribute float diameter;
      uniform float scale,entrance,votes;
      varying vec4 vCell;
      varying vec2 vStage;
      varying float lightLevel;
      void main(){
        vCell=cell;
        vStage=stage;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        float recession=votes*(1.-smoothstep(.30,.62,cell.x));
        gl_PointSize=max(2.,diameter*scale*mix(.71,1.,entrance)*(1.-.18*recession));
        lightLevel=mix(.59,1.,entrance)*(1.-.30*recession);
      }`,
    fragmentShader: cells,
  });
  const lowMaterial = new THREE.ShaderMaterial({
    vertexShader: material.vertexShader,
    fragmentShader: lowCells,
    uniforms,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const cloud = new THREE.Points(geometry, material);
  cloud.renderOrder = 2;
  cloud.frustumCulled = false;
  scene.add(cloud);

  let width = canvas.width,
    height = canvas.height;
  let detail = 1,
    disposed = false;
  let currentTime = 0;
  function draw(time: number) {
    if (disposed) return;
    const f = frameAt(time, data.model_names.length);
    // Either the slide backdrop or the microscope field fills the buffer.
    if (f.glass > 0) slides.arrange(f);
    if (f.glass >= 1) {
      renderer.render(slides.scene, slides.camera);
      const stain = slides.projectedStain(featuredRow);
      drawFeatured(f, (stain.x + 1) * width / 2, (stain.y + 1) * height / 2);
      return f;
    }
    const view = centered
      ? {
          x: width * 0.5,
          y: height * 0.5,
          scale: f.zoom * Math.min(width / 17, height / 16),
        }
      : framing(width, height, f.zoom);
    const ratio = renderer.getPixelRatio();
    camera.left = -view.x / view.scale;
    camera.right = (width - view.x) / view.scale;
    camera.top = (height - view.y) / view.scale;
    camera.bottom = -view.y / view.scale;
    camera.updateProjectionMatrix();
    field.uniforms.origin.value.set(view.x * ratio, view.y * ratio);
    field.uniforms.scale.value = view.scale * ratio;
    field.uniforms.detail.value = detail;
    field.uniforms.border.value = f.border;
    field.uniforms.score.value = f.score;
    const threshold = displayThreshold(f);
    field.uniforms.plane.value = scoreX(threshold);
    uniforms.scale.value = view.scale * ratio;
    uniforms.entrance.value = f.entrance;
    uniforms.votes.value = f.votes;
    uniforms.cloudOpacity.value = 1 - f.glass;
    rows.forEach(({ sample, p, firstSplit }, i) => {
      const state = sampleAt(sample, f, firstSplit);
      let [x, y] = samplePosition(sample, p, f);
      if (f.glass > 0) {
        const stain = slides.projectedStain(sample.id);
        x +=
          f.glass * (((stain.x + 1) * width * 0.5 - view.x) / view.scale - x);
        y +=
          f.glass * (((stain.y + 1) * height * 0.5 - view.y) / view.scale - y);
      }
      position.setXYZ(i, x, y, 0);
      cell.setXYZW(
        i,
        0.21 * (1 - f.votes) + state.reveal,
        Math.min(0.14, sample.mean_concavity * 0.44),
        sample.id * 2.39996,
        state.assignment * f.cluster,
      );
      stage.setXY(i, f.cluster, state.changed);
    });
    position.needsUpdate = cell.needsUpdate = stage.needsUpdate = true;
    renderer.render(scene, camera);
    if (f.glass > 0) renderer.render(slides.scene, slides.camera);
    drawFeatured(f, view.x + position.getX(selected) * view.scale,
      view.y + position.getY(selected) * view.scale);
    return f;
  }
  function seek(time: number) {
    currentTime = time;
    const frame = draw(time);
    if (frame) onFrame(frame);
  }
  function resize(w: number, h: number) {
    if (disposed) return;
    width = Math.max(1, Math.round(w));
    height = Math.max(1, Math.round(h));
    renderer.setSize(width, height, false);
    slides.resize(width, height);
    featured.resize(width, height);
  }
  let lowReady = false;
  function setQuality(quality: Quality) {
    if (disposed) return;
    detail = quality.detail;
    slides.setDetail(detail);
    field.setDetail(detail);
    cloud.material = detail <= 0.5 ? lowMaterial : material;
    renderer.setPixelRatio(THREE.MathUtils.clamp(quality.pixelRatio, 0.45, 2));
    if (detail <= 0.5 && !lowReady) {
      // Compile the dissolve on the canvas. An offscreen render target can
      // use different shader programs and leave the first mixed frame cold.
      const w = width, h = height;
      resize(192, 108);
      draw(4);
      renderer.getContext().finish();
      resize(w, h);
      lowReady = true;
      draw(currentTime);
    }
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    slides.dispose();
    featured.dispose();
    cloud.material = material;
    lowMaterial.dispose();
    cloud.geometry.dispose();
    material.dispose();
    field.dispose();
    renderer.dispose();
  }
  // Compile and draw the slide materials before the film starts. Software
  // WebGL otherwise compiles it during the transition into the vote chapter.
  const originalWidth = width,
    originalHeight = height;
  resize(192, 108);
  draw(0);
  draw(8);
  renderer.getContext().finish();
  resize(originalWidth, originalHeight);
  return { seek, resize, setQuality, dispose };
}
