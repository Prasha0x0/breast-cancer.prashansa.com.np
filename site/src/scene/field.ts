import * as THREE from "three";

interface Point {
  x: number;
  y: number;
}

// Two standard deviations along the principal axes of each projected group.
// The outline describes its spread in this view of a 30-dimensional fit.
function contour(group: Point[]) {
  const n = group.length;
  const x = group.reduce((s, p) => s + p.x, 0) / n,
    y = group.reduce((s, p) => s + p.y, 0) / n;
  let xx = 0,
    xy = 0,
    yy = 0;
  for (const p of group) {
    xx += (p.x - x) ** 2 / n;
    xy += ((p.x - x) * (p.y - y)) / n;
    yy += (p.y - y) ** 2 / n;
  }
  const det = 4 * Math.max(0.0001, xx * yy - xy * xy);
  return {
    center: new THREE.Vector2(x, y),
    form: new THREE.Vector3(yy / det, (-2 * xy) / det, xx / det),
  };
}

export function microscopeField(groups: Point[][]) {
  const [a, b] = groups.map(contour);
  const uniforms = {
    origin: { value: new THREE.Vector2() },
    scale: { value: 1 },
    border: { value: 0 },
    score: { value: 0 },
    plane: { value: 0 },
    detail: { value: 1 },
    ca: { value: a.center },
    cb: { value: b.center },
    qa: { value: a.form },
    qb: { value: b.form },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    depthTest: false,
    depthWrite: false,
    vertexShader: "void main(){ gl_Position=vec4(position.xy,0.,1.); }",
    fragmentShader: `
      uniform vec2 origin,ca,cb;
      uniform vec3 qa,qb;
      uniform float scale,border,score,plane,detail;
      float contour(vec2 p,vec3 form){
        float r=sqrt(max(0.,dot(form,vec3(p.x*p.x,p.x*p.y,p.y*p.y))));
        return .048*(1.-smoothstep(.8,1.1,r))+.30*exp(-42.*abs(r-1.));
      }
      void main(){
        vec2 p=(gl_FragCoord.xy-origin)/scale;
        float light=exp(-.012*dot(p-vec2(0.,1.),p-vec2(0.,1.)));
        vec3 c=mix(vec3(.044,.077,.084),vec3(.125,.202,.208),light);
        if(detail>.5){
          float rim=exp(-4.*abs(length(p*vec2(.96,1.))-7.3))*(.5+.5*sin(atan(p.y,p.x)+1.3));
          float grain=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
          c+=vec3(.035,.047,.044)*rim+(grain-.5)*.011;
        }
        if(border>.001){
          c+=border*(vec3(.27,.53,.48)*contour(p-ca,qa)+vec3(.60,.46,.29)*contour(p-cb,qb));
        }
        if(score>.001){
          float dx=p.x-plane;
          float height=1.-smoothstep(4.7,6.3,abs(p.y));
          float thickness=max(.022,1./scale);
          float face=exp(-5.*abs(dx+.19))*smoothstep(-.52,-.41,dx)*(1.-smoothstep(-.025,.0,dx));
          float line=1.-smoothstep(thickness*.45,thickness*1.6,abs(dx));
          c+=score*height*vec3(.76,.79,.73)*(.16*face+.79*line);
        }
        gl_FragColor=vec4(c,1.);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  mesh.frustumCulled = false;
  let plate: THREE.DataTexture | undefined;
  let lowMaterial: THREE.ShaderMaterial | undefined;
  function setDetail(detail: number) {
    if (detail > 0.5) {
      mesh.material = material;
      return;
    }
    if (!lowMaterial) {
      // Illumination and the two fitted contours are fixed in microscope
      // coordinates. Sample their optical density once for the low tier.
      const side = 512,
        bytes = new Uint8Array(4 * side * side);
      const density = (x: number, y: number, group: typeof a) => {
        const u = x - group.center.x,
          v = y - group.center.y,
          q = group.form;
        const r = Math.sqrt(
          Math.max(0, q.x * u * u + q.y * u * v + q.z * v * v),
        );
        const blend = Math.max(0, Math.min(1, (r - 0.8) / 0.3));
        return (
          0.048 * (1 - blend * blend * (3 - 2 * blend)) +
          0.3 * Math.exp(-42 * Math.abs(r - 1))
        );
      };
      for (let j = 0; j < side; j++)
        for (let i = 0; i < side; i++) {
          const x = 32 * ((i + 0.5) / side - 0.5),
            y = 32 * ((j + 0.5) / side - 0.5),
            k = 4 * (j * side + i);
          bytes[k] = Math.round(
            255 * Math.exp(-0.012 * (x * x + (y - 1) * (y - 1))),
          );
          bytes[k + 1] = Math.round((255 * density(x, y, a)) / 0.35);
          bytes[k + 2] = Math.round((255 * density(x, y, b)) / 0.35);
          bytes[k + 3] = 255;
        }
      plate = new THREE.DataTexture(bytes, side, side);
      plate.minFilter = plate.magFilter = THREE.LinearFilter;
      plate.needsUpdate = true;
      lowMaterial = new THREE.ShaderMaterial({
        uniforms: { ...uniforms, densityMap: { value: plate } },
        depthTest: false,
        depthWrite: false,
        vertexShader: material.vertexShader,
        fragmentShader: `
          uniform vec2 origin;
          uniform float scale,border,score,plane;
          uniform sampler2D densityMap;
          void main(){
            vec2 p=(gl_FragCoord.xy-origin)/scale;
            vec3 layer=texture2D(densityMap,p/32.+.5).rgb;
            vec3 c=mix(vec3(.044,.077,.084),vec3(.125,.202,.208),layer.r);
            c+=.35*border*(layer.g*vec3(.27,.53,.48)+layer.b*vec3(.60,.46,.29));
            if(score>.001){
              float dx=p.x-plane;
              float height=1.-smoothstep(4.7,6.3,abs(p.y));
              float line=1.-smoothstep(.45,1.6,abs(dx)*scale);
              float face=smoothstep(-.52,-.2,dx)*(1.-smoothstep(-.2,0.,dx));
              c+=score*height*vec3(.76,.79,.73)*(.16*face+.79*line);
            }
            gl_FragColor=vec4(c,1.);
          }`,
      });
    }
    mesh.material = lowMaterial;
  }
  return {
    mesh,
    uniforms,
    setDetail,
    dispose() {
      mesh.geometry.dispose();
      material.dispose();
      lowMaterial?.dispose();
      plate?.dispose();
    },
  };
}
