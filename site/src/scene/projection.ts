import type { Frame, Sample } from './timeline';

const pitch = .36, yaw = -.68, roll = .16;
const cx = Math.cos(pitch), sx = Math.sin(pitch);
const cy = Math.cos(yaw), sy = Math.sin(yaw);
const cz = Math.cos(roll), sz = Math.sin(roll);

// Roll after yaw and pitch. Positive depth recedes into the microscope field.
export function project(x: number, y: number, z: number) {
  const u = cy*x+sy*z, depth = -sy*x+cy*z;
  const v = cx*y-sx*depth, d = sx*y+cx*depth;
  const magnification = 1/(1+.07*d);
  return {x:(cz*u-sz*v)*magnification, y:(sz*u+cz*v)*magnification, depth:d, magnification};
}

export function samplePosition(row: Sample, p: ReturnType<typeof project>, f: Frame) {
  const loose = 1-f.entrance;
  const x = p.x + loose*.83*Math.sin(row.id*2.4) + f.drift*p.depth*.19;
  const y = p.y + loose*.65*Math.cos(row.id*1.91) + f.drift*.19*p.x;
  // The final view has an explicit probability axis. Height retains the PCA view.
  return [x+(scoreX(row.probability)-x)*f.score, y*(1-.19*f.score)];
}

export function scoreX(probability: number) {
  return (probability-.5)*11;
}
