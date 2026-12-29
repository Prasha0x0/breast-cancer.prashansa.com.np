export const cells = `
  uniform float cloudOpacity;
  varying vec4 vCell;
  varying vec2 vStage;
  varying float lightLevel;
  void main() {
    vec2 p = (gl_PointCoord - .5) * 2.;
    float angle = atan(p.y,p.x);
    float phase = vCell.z;
    float focus = vCell.x;
    float scallop = vCell.y * (.62*cos(3.*angle+phase)+.38*sin(5.*angle-phase));
    vec2 oval = p*mix(vec2(1.01,.98),vec2(.88,1.21),vCell.w);
    float r = length(oval) / (.72+scallop);
    float blur = mix(.16,.028,focus);
    float aa = max(fwidth(r),blur);
    float body = 1.-smoothstep(.95-aa,1.+aa,r);
    float membrane = exp(-pow(abs(r-.96)/(aa+.036),2.));
    float inner = exp(-pow(abs(r-.79)/(aa+.022),2.));
    float glint = .5+.5*cos(angle+2.1);
    vec3 dye = mix(vec3(.39,.71,.68),vec3(.85,.67,.43),vCell.w);
    dye = mix(vec3(.65,.74,.73),dye,vStage.x);
    vec3 shell = mix(dye,vec3(.95,.96,.90),focus*.85);
    float halo = focus*.13*exp(-12.*abs(r-1.04));
    float center = length(p-vec2(.11*sin(phase),.13*cos(phase)));
    float core = 1.-smoothstep(.09,.24+blur,center);
    float ink = body*(.10+.14*glint+.06*sin(9.*p.y+phase))
                +core*(.16+.15*vCell.w)*body;
    // Benign forms have an open inner ring, malignant forms a filled centre.
    ink += inner*(1.-vCell.w)*.44;
    ink += core*vCell.w*.32;
    float oldRim = exp(-pow(abs(r-1.19)/(.045+aa),2.))*vStage.y*.72;
    float changeGlow = vStage.y*.56*(1.-smoothstep(1.,1.43,r));
    vec3 pale = vec3(.95,.96,.90);
    float edge = membrane*(.27+.73*glint)+halo;
    float alpha = (ink+edge)*mix(.53,1.,focus);
    alpha += oldRim + changeGlow;
    if(alpha < .003) discard;
    gl_FragColor = vec4(mix(mix(dye,shell,edge/(ink+edge+.001)),pale,(oldRim+changeGlow)/(alpha+.001)),cloudOpacity*lightLevel*min(alpha,.97));
  }
`;

// At half resolution a single antialiased membrane and core carry the two
// classes. Size, unevenness, class changes and split votes retain their data.
export const lowCells = `
  uniform float cloudOpacity;
  varying vec4 vCell;
  varying vec2 vStage;
  varying float lightLevel;
  void main(){
    vec2 p=(gl_PointCoord-.5)*2.;
    vec2 oval=p*mix(vec2(1.01,.98),vec2(.88,1.21),vCell.w);
    float wave=p.x*(p.x*p.x-3.*p.y*p.y);
    float r=length(oval)/(.72+vCell.y*wave);
    float aa=max(fwidth(r),.08);
    float body=1.-smoothstep(1.-aa,1.+aa,r);
    float rim=1.-smoothstep(.045,.045+aa,abs(r-.91));
    float core=1.-smoothstep(.16,.34,r);
    float inner=1.-smoothstep(.025,.025+aa,abs(r-.64));
    vec3 dye=mix(vec3(.39,.71,.68),vec3(.85,.67,.43),vCell.w);
    dye=mix(vec3(.65,.74,.73),dye,vStage.x);
    float old=(1.-smoothstep(.04,.04+aa,abs(r-1.17)))*vStage.y;
    float changeGlow=vStage.y*.55*(1.-smoothstep(1.,1.43,r));
    float ink=body*.2+rim*(.6-.25*p.y)+mix(inner*.3,core*.7,vCell.w);
    vec3 pale=mix(dye,vec3(.95,.96,.9),clamp(vCell.x,0.,1.)*.9);
    gl_FragColor=vec4(mix(pale,vec3(.95,.96,.90),max(old,changeGlow)),cloudOpacity*lightLevel*clamp(ink+old*.7+changeGlow,0.,1.));
  }
`;
