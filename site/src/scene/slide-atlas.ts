import * as THREE from "three";

// Bake the fixed strip light and the real stains together for the low tier.
// The plates retain their separate transforms, back-to-front draw order and
// model textures, but the renderer can submit them in one draw.
export function slideAtlas(
  textures: THREE.CanvasTexture<HTMLCanvasElement | OffscreenCanvas>[],
  merged: THREE.CanvasTexture<HTMLCanvasElement | OffscreenCanvas>,
  labels: boolean,
) {
  const tileWidth = 384,
    tileHeight = 128,
    count = textures.length;
  const columns = 4,
    rows = Math.ceil((count + 1) / columns);
  const surface =
    typeof OffscreenCanvas === "undefined"
      ? document.createElement("canvas")
      : new OffscreenCanvas(1, 1);
  surface.width = columns * tileWidth;
  surface.height = rows * tileHeight;
  const ctx = surface.getContext("2d")!;
  for (const [index, texture] of [...textures, merged].entries()) {
    ctx.save();
    ctx.translate(
      (index % columns) * tileWidth,
      Math.floor(index / columns) * tileHeight,
    );
    ctx.beginPath();
    ctx.roundRect(1, 1, tileWidth - 2, tileHeight - 2, 3);
    ctx.clip();
    const glass = ctx.createLinearGradient(0, tileHeight, tileWidth, 0);
    glass.addColorStop(0, "rgba(22,50,54,.48)");
    glass.addColorStop(0.65, "rgba(65,103,104,.54)");
    glass.addColorStop(1, "rgba(35,70,73,.42)");
    ctx.fillStyle = glass;
    ctx.fillRect(0, 0, tileWidth, tileHeight);
    ctx.fillStyle = "rgba(183,198,185,.91)";
    ctx.fillRect(0, 0, 0.175 * tileWidth, tileHeight);
    ctx.save();
    if (!labels) {
      ctx.beginPath();
      ctx.rect(
        0.18 * tileWidth,
        0.08 * tileHeight,
        0.82 * tileWidth,
        0.92 * tileHeight,
      );
      ctx.clip();
    }
    ctx.drawImage(texture.image, 0, 0, tileWidth, tileHeight);
    ctx.restore();
    const rim = ctx.createLinearGradient(0, tileHeight, tileWidth, 0);
    rim.addColorStop(0, "rgba(141,174,171,.35)");
    rim.addColorStop(0.46, "rgba(159,193,185,.32)");
    rim.addColorStop(0.8, "rgba(225,242,229,.98)");
    rim.addColorStop(1, "rgba(182,217,209,.82)");
    ctx.strokeStyle = rim;
    ctx.lineWidth = 2.6;
    ctx.strokeRect(1.9, 1.9, tileWidth - 3.8, tileHeight - 3.8);
    ctx.restore();
  }
  const atlas = new THREE.CanvasTexture(surface);
  const geometry = new THREE.PlaneGeometry(7.5, 2.5);
  const layer = new THREE.InstancedBufferAttribute(
    new Float32Array(count * 4),
    4,
  ).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute("layer", layer);
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      atlas: { value: atlas },
      grid: { value: new THREE.Vector2(columns, rows) },
      mergedIndex: { value: count },
    },
    vertexShader: `
      attribute vec4 layer;
      varying vec2 sampleUV, mergedUV;
      varying vec3 surfaceState;
      uniform vec2 grid;
      uniform float mergedIndex;
      vec2 tile(float index) {
        vec2 loc=vec2(mod(index,grid.x),grid.y-1.-floor(index/grid.x));
        return (loc+clamp(uv,vec2(.0014,.004),vec2(.9986,.996)))/grid;
      }
      void main(){
        surfaceState=layer.yzw;
        sampleUV=tile(layer.x);mergedUV=tile(mergedIndex);
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      uniform sampler2D atlas;
      varying vec2 sampleUV, mergedUV;
      varying vec3 surfaceState;
      void main(){
        vec4 ink=texture2D(atlas,sampleUV);
        if(surfaceState.z>0.) ink=mix(ink,texture2D(atlas,mergedUV),surfaceState.z);
        gl_FragColor=vec4(ink.rgb*(1.-.19*surfaceState.x),ink.a*surfaceState.y);
      }`,
  });
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  return {
    mesh,
    update(faces: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>[]) {
      let slot = 0;
      for (let i = count - 1; i >= 0; i--) {
        const face = faces[i],
          u = face.material.uniforms;
        if (u.opacityScale.value <= 0.0001) continue;
        face.updateMatrix();
        mesh.setMatrixAt(slot, face.matrix);
        layer.setXYZW(
          slot,
          i,
          u.depth.value,
          u.opacityScale.value,
          u.inspect.value,
        );
        slot++;
      }
      mesh.count = slot;
      mesh.instanceMatrix.needsUpdate = true;
      layer.needsUpdate = true;
    },
    dispose() {
      mesh.dispose();
      geometry.dispose();
      material.dispose();
      atlas.dispose();
    },
  };
}
