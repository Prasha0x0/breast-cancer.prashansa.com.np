import * as THREE from "three";
import { featuredRow, outlineRadius } from "../lib/illustration";
import {
  printPositions,
  disputeTexture,
  markRadius,
  markStroke,
  textureWidth,
  textureHeight,
} from "./vote-print";
import { plateGeometry } from "./plate-geometry";
import { frameAt, slidePose, type FilmData, type Frame } from "./timeline";

const width = 7.5,
  height = 2.6;
const teal = "#92d6c9",
  ochre = "#f0c787",
  white = "#f3f2dc";

function printSlides(data: FilmData) {
  const rows = printPositions(data.samples);
  const positions = new Map<number, THREE.Vector3>();
  for (const { sample, u, v } of rows) {
    positions.set(
      sample.id,
      new THREE.Vector3((u - 0.5) * width, (v - 0.5) * height, 0),
    );
  }
  const record = rows.find((r) => r.sample.id === featuredRow)!.sample;
  const textures = data.model_names.map((name, model) => {
    const surface =
      typeof OffscreenCanvas === "undefined"
        ? document.createElement("canvas")
        : new OffscreenCanvas(textureWidth, textureHeight);
    surface.width = textureWidth;
    surface.height = textureHeight;
    const ctx = surface.getContext("2d")!;
    const vote = record.votes[model];
    const tint = vote ? ochre : teal;
    const ordinal = String(model + 1).padStart(2, "0");
    function mark(
      x: number,
      y: number,
      r: number,
      filled: boolean,
      color: string,
    ) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, 2 * Math.PI);
      ctx.strokeStyle = color;
      ctx.lineWidth = markStroke(r);
      ctx.stroke();
      if (filled) {
        ctx.fillStyle = color;
        ctx.fill();
      }
    }
    // Read from the exposed upper spine even when the plate below is covered.
    ctx.fillStyle = "#b5c6bc";
    ctx.fillRect(9, 9, 205, textureHeight - 18);
    ctx.fillStyle = "#304846";
    ctx.font = "bold 33px monospace";
    ctx.fillText(ordinal, 27, 45);
    mark(181, 32, 13, !!vote, vote ? "#855e30" : "#245c58");
    ctx.font = "80px Georgia,serif";
    ctx.fillText(ordinal, 26, 203);
    ctx.fillRect(26, 228, 151, 2);
    ctx.font = "20px sans-serif";
    const words = name.split(" ");
    let line = "",
      y = 270;
    for (const word of words) {
      if (line && ctx.measureText(line + " " + word).width > 168) {
        ctx.fillText(line, 26, y);
        y += 26;
        line = "";
      }
      line = (line + " " + word).trim();
    }
    ctx.fillText(line, 26, y);
    // A magnified outline of this row serves as the registration mark.
    const x = 336,
      cy = 196;
    ctx.strokeStyle = tint;
    ctx.lineWidth = 2.3;
    ctx.beginPath();
    for (let i = 0; i <= 120; i++) {
      const a = (i * Math.PI) / 60,
        r = 3.2 * outlineRadius(record, a);
      const px = x + Math.cos(a) * r,
        py = cy + Math.sin(a) * r;
      if (i) ctx.lineTo(px, py);
      else ctx.moveTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();
    mark(x, cy, 20, !!vote, tint);
    ctx.fillStyle = white;
    ctx.textAlign = "center";
    ctx.font = "26px monospace";
    ctx.fillText(String(record.id), x, 106);
    ctx.fillStyle = tint;
    ctx.font = "24px sans-serif";
    ctx.fillText(vote ? "Malignant" : "Benign", x, 303);
    ctx.fillStyle = "#afc7bd";
    ctx.fillRect(439, 54, 1.5, 287);
    ctx.textAlign = "right";
    ctx.font = "21px monospace";
    ctx.fillText(ordinal, textureWidth - 28, 37);
    ctx.globalAlpha = 0.78;
    for (const { sample } of rows) {
      const pos = positions.get(sample.id)!;
      const x = (0.5 + pos.x / width) * textureWidth,
        y = (0.5 - pos.y / height) * textureHeight;
      const malignant = Boolean(sample.votes[model]);
      mark(x, y, markRadius(sample), malignant, malignant ? ochre : teal);
    }
    ctx.globalAlpha = 1;
    // Back-light this one record through every layer at its measured position.
    const target = positions.get(record.id)!;
    const px = (0.5 + target.x / width) * textureWidth,
      py = (0.5 - target.y / height) * textureHeight;
    const light = ctx.createRadialGradient(px, py, 1, px, py, 34);
    light.addColorStop(0, tint);
    light.addColorStop(0.25, vote ? "#f1d39dba" : "#afdaceba");
    light.addColorStop(1, "rgba(227,238,205,0)");
    ctx.fillStyle = light;
    ctx.fillRect(px - 34, py - 34, 68, 68);
    mark(px, py, 10, !!vote, tint);
    const tex = new THREE.CanvasTexture(surface);
    tex.anisotropy = 2;
    return tex;
  });
  return { textures, positions, disputed: disputeTexture(rows) };
}

const vertex = `
attribute float band;
varying vec2 coord;
varying float edgeBand;
void main(){
  coord=uv;edgeBand=band;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`;
const glass = `
uniform sampler2D stain, disputed;
uniform float depth,opacityScale,inspect,lamp,model;
varying vec2 coord; varying float edgeBand;
void main(){
  vec2 p=coord;
  float beam=1.-smoothstep(.0,.38,abs(p.x+.16*p.y-lamp+.17*depth));
  float streak=1.-smoothstep(.0,.12,abs(p.x+.16*p.y-lamp+.17*depth));
  if(edgeBand>.5){
    vec3 edge=edgeBand<1.5?vec3(.66,.86,.81):edgeBand<2.5?vec3(.10,.34,.33):vec3(.49,.71,.66);
    gl_FragColor=vec4(mix(edge,vec3(.98,.99,.88),beam*(.35+.52*streak)),opacityScale*.96);
    return;
  }
  vec4 ink=texture2D(stain,p);
  if(inspect>0. && p.x>.39 && p.y<.90){
    vec4 mark=texture2D(disputed,p);
    float packedVotes=floor((model<8. ? mark.r : mark.g)*255.+.5);
    float malignant=mod(floor(packedVotes/exp2(mod(model,8.))),2.);
    float pigment=mix(mark.b,1.,malignant);
    vec3 dye=mix(vec3(.57,.84,.79),vec3(.94,.78,.53),malignant);
    vec4 lit=vec4(mix(vec3(.94,.98,.84),dye,pigment),mark.a*(.55+.45*pigment));
    // Blend coverage first. Transparent highlight texels must contribute
    // no light to the unanimous ink while that ink is fading.
    float baseCoverage=ink.a*(1.-inspect), splitCoverage=lit.a*inspect;
    float coverage=baseCoverage+splitCoverage;
    ink=vec4((ink.rgb*baseCoverage+lit.rgb*splitCoverage)/max(coverage,.00001),coverage);
  }
  float bevel=1.-smoothstep(.001,.008,min(min(p.x,1.-p.x)*2.88,min(p.y,1.-p.y)));
  vec3 pane=mix(vec3(.035,.12,.14),vec3(.34,.48,.45),.16+.56*beam+.19*p.y);
  vec3 col=mix(pane,ink.rgb,ink.a);
  col=mix(col,vec3(.83,.95,.87),bevel*(.25+.66*beam));
  gl_FragColor=vec4(col*(1.-.20*depth),opacityScale*max(.33+.14*beam+.12*streak,max(ink.a,bevel*.8)));
}`;

export function glassSlides(data: FilmData, standalone: boolean) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 60);
  camera.position.z = 16;
  camera.updateMatrixWorld();
  const group = new THREE.Group();
  scene.add(group);
  const { textures, positions, disputed } = printSlides(data);
  const geometry = plateGeometry(width, height);
  const count = data.model_names.length;
  const faces = textures.map((texture, i) => {
    const material = new THREE.ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: glass,
      uniforms: {
        stain: { value: texture },
        disputed: { value: disputed },
        model: { value: i },
        depth: { value: i / (count - 1) },
        opacityScale: { value: 1 },
        inspect: { value: 0 },
        lamp: { value: 0.6 },
      },
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.renderOrder = count - i;
    group.add(mesh);
    return mesh;
  });
  const stage = new THREE.ShaderMaterial({
    depthWrite: false,
    depthTest: false,
    transparent: true,
    uniforms: {
      center: { value: new THREE.Vector2() },
      aspect: { value: 1 },
      fade: { value: 1 },
      lamp: { value: 0 },
    },
    vertexShader:
      "varying vec2 c;void main(){c=uv;gl_Position=vec4(position.xy,0.,1.);}",
    fragmentShader: `varying vec2 c;uniform vec2 center;uniform float aspect,fade,lamp;
    void main(){
      vec2 p=(c-center)*vec2(aspect,1.);
      float pool=exp(-dot(p,p)*4.);
      float stripe=p.y+.16+.10*cos(5.*p.x+lamp)-.14*p.x;
      float caustic=exp(-stripe*stripe*310.)*exp(-p.x*p.x*15.);
      vec3 col=mix(vec3(.036,.077,.091),vec3(.16,.25,.25),pool)+vec3(.068,.087,.073)*caustic;
      gl_FragColor=vec4(col,fade);
    }`,
  });
  const background = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), stage);
  background.renderOrder = -1;
  background.frustumCulled = false;
  scene.add(background);
  let low = false,
    w = 1,
    h = 1;
  const bounds = new THREE.Box3(),
    corner = new THREE.Vector3(),
    center = new THREE.Vector3();
  const transform = new THREE.Matrix4(),
    clip = new THREE.Vector3();
  const anchor = new THREE.Vector2();
  const target = new THREE.Vector3();
  let placeAnchor = true;
  function arrange(f: Frame) {
    group.rotation.set(
      -0.74 + 0.16 * f.inspection,
      -0.33 + f.tilt,
      0.19,
      "ZXY",
    );
    for (const [i, face] of faces.entries()) {
      const pose = slidePose(f, i, count);
      face.position.set(pose.x, pose.y, pose.z);
      face.rotation.z = pose.angle;
      const u = face.material.uniforms;
      u.opacityScale.value = f.glass;
      u.inspect.value = f.inspection;
      u.lamp.value = 0.62 + 0.24 * Math.sin((2 * Math.PI * f.t) / 25);
    }
    scene.updateMatrixWorld(true);
    // Fit the complete stack, including the back corners, in the area beside
    // the headline. Recompute at each pose so no zoom can carry a label across it.
    camera.aspect = w / h;
    camera.zoom = 1;
    camera.updateProjectionMatrix();
    bounds.makeEmpty();
    for (const face of faces) {
      for (const x of [-1, 1])
        for (const y of [-1, 1]) {
          corner
            .set((x * width) / 2, (y * height) / 2, 0)
            .applyMatrix4(face.matrixWorld)
            .project(camera);
          bounds.expandByPoint(corner);
        }
    }
    bounds.getCenter(center);
    const portrait = w <= 650 && h >= w;
    const compact = portrait && (h <= 660 || 3 * w >= 2 * h) && !standalone;
    // The short layouts stack the caption, the fan and a two-row transport.
    // Keep the full fan in the available band, including its registration mark.
    const top = compact ? Math.min(272, h * 0.48) : 0;
    const bottom = h - 124;
    const cx = standalone ? 0.5 : portrait ? 0.5 : 0.729,
      cy = compact
        ? 1 - (top + bottom) / (2 * h)
        : standalone
          ? 0.5
          : portrait
            ? 0.405
            : 0.49;
    const regionW = standalone ? 0.89 : portrait ? 0.955 : 0.495;
    const regionH = compact
      ? Math.max(1, bottom - top) / h
      : standalone
        ? 0.77
        : portrait
          ? 0.405
          : 0.64;
    camera.zoom = Math.min(
      (regionW * 2) / (bounds.max.x - bounds.min.x),
      (regionH * 2) / (bounds.max.y - bounds.min.y),
    );
    // At resize, measure the pictured location of the selected row in the
    // opening pose. Keep that location fixed while the plates register.
    target
      .copy(positions.get(featuredRow)!)
      .applyMatrix4(faces[0].matrixWorld)
      .project(camera);
    const cxClip = 2 * cx - 1,
      cyClip = 2 * cy - 1;
    if (placeAnchor) {
      anchor.set(
        cxClip + (target.x - center.x) * camera.zoom,
        cyClip + (target.y - center.y) * camera.zoom,
      );
      placeAnchor = false;
    }
    camera.zoom = Math.min(
      (anchor.x - cxClip + regionW) / (target.x - bounds.min.x),
      (cxClip + regionW - anchor.x) / (bounds.max.x - target.x),
      (anchor.y - cyClip + regionH) / (target.y - bounds.min.y),
      (cyClip + regionH - anchor.y) / (bounds.max.y - target.y),
    );
    camera.updateProjectionMatrix();
    camera.projectionMatrix.elements[8] += target.x * camera.zoom - anchor.x;
    camera.projectionMatrix.elements[9] += target.y * camera.zoom - anchor.y;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    transform
      .multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      .multiply(faces[0].matrixWorld);
    background.visible = !low || f.glass >= 1;
    stage.uniforms.center.value.set(cx, cy);
    stage.uniforms.aspect.value = w / h;
    stage.uniforms.fade.value = f.glass;
    stage.uniforms.lamp.value = 0.6 * Math.sin((2 * Math.PI * f.t) / 25);
  }
  return {
    scene,
    camera,
    arrange,
    resize(width: number, height: number) {
      w = width;
      h = height;
      placeAnchor = true;
      arrange(frameAt(0, count));
    },
    setDetail(detail: number) {
      low = detail <= 0.5;
    },
    projectedVote(id: number, index: number) {
      return clip
        .copy(positions.get(id)!)
        .applyMatrix4(faces[index].matrixWorld)
        .project(camera);
    },
    projectedStain(id: number) {
      return clip.copy(positions.get(id)!).applyMatrix4(transform);
    },
    dispose() {
      disputed.dispose();
      textures.forEach((t) => t.dispose());
      faces.forEach((f) => f.material.dispose());
      geometry.dispose();
      background.geometry.dispose();
      stage.dispose();
    },
  };
}
