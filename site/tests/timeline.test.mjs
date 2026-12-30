import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {frameAt, loopTime, chapters, descriptiveCounts, sampleAt, framing, slidePose} from '../src/scene/timeline.ts';
import {project, samplePosition, scoreX} from '../src/scene/projection.ts';

const read = file => JSON.parse(readFileSync(new URL('../src/data/'+file+'.json',import.meta.url)));
const film = read('film'), summary=read('summary'), n=film.model_names.length;
const at=t=>frameAt(t,n);

test('chapter boundaries, camera dwell and return to the opening',()=>{
  for(const [i,c] of chapters.entries()){
    assert.equal(at(c.start).chapter,i);
    assert.equal(at(c.still).chapter,i);
  }
  assert.equal(at(-1).chapter,0);
  assert.equal(at(30).chapter,0);
  for(const key of ['entrance','cluster','truth','border','change','votes','zoom','score','threshold'])
    assert.ok(Math.abs(at(25)[key]-at(0)[key])<1e-12,key);
  assert.equal(at(20).zoom,at(21).zoom);
  assert.ok(at(20).zoom>at(15).zoom);
  for(let m=0;m<n;m++){
    const t=15+4.55*(m+2)/(n+3);
    assert.ok(Math.abs(at(t).sweep-m)<1e-10);
  }
});

test('the projected contour precedes the recorded class and each split vote',()=>{
  let split=0;
  for(const row of film.samples){
    const first=row.votes.findIndex(v=>v!==row.votes[0]);
    assert.equal(sampleAt(row,at(8),first).assignment,row.cluster_malignant);
    assert.equal(sampleAt(row,at(13),first).assignment,row.malignant);
    assert.equal(sampleAt(row,at(13),first).changed,Number(row.cluster_malignant!==row.malignant));
    if(first>=0) {
      split++;
      assert.equal(sampleAt(row,at(15),first).reveal,0);
      assert.equal(sampleAt(row,at(20),first).reveal,1);
    } else assert.equal(sampleAt(row,at(20),first).reveal,0);
  }
  assert.equal(split,summary.disagree);
});

test('all sample outlines fit the viewport throughout the film',()=>{
  for(const [w,h] of [[1200,675],[960,720],[768,900],[390,844],[320,568]]) {
    for(let tick=0;tick<=100;tick++){
      const f=at(tick/4), camera=framing(w,h,f.zoom);
      for(const row of film.samples){
        const p=project(...row.pc);
        const [u,v]=samplePosition(row,p,f);
        const x=camera.x+camera.scale*u,y=camera.y+camera.scale*v;
        const radius=.020*row.mean_radius*p.magnification*camera.scale;
        assert.ok(x-radius>=0 && x+radius<=w && y-radius>=0 && y+radius<=h,
          JSON.stringify({w,h,t:f.t,id:row.id,x,y,radius}));
        if(h>w && w<=650){
          assert.ok(y-radius>=119 && h-y-radius>=Math.min(h*.46,320));
        }else{
          assert.ok(x-radius>=w*.46,'Sample under the title');
          assert.ok(y-radius>=82,'Sample under the film controls');
        }
        if(f.score===1) assert.ok(Math.abs(u-scoreX(row.probability))<1e-12);
      }
    }
  }
});

test('film thresholds use descriptive probabilities and keep training counts separate',()=>{
  const training=read('oof'), model=film.probability_model;
  const table=read('thresholds')[model];
  assert.equal(training.ids.length,summary.training);
  assert.equal(film.samples.length,summary.samples);
  let differs=false;
  for(const {threshold,fn,fp} of table){
    const scores=training.models[model].mean;
    assert.equal(scores.filter((p,i)=>training.malignant[i] && p<threshold).length,fn);
    assert.equal(scores.filter((p,i)=>!training.malignant[i] && p>=threshold).length,fp);
    const d=descriptiveCounts(film.samples,threshold);
    assert.equal(d.population,summary.samples);
    assert.equal(d.missed,film.samples.filter(r=>r.malignant && r.probability<threshold).length);
    assert.equal(d.falseAlarms,film.samples.filter(r=>!r.malignant && r.probability>=threshold).length);
    differs ||= d.missed!==fn || d.falseAlarms!==fp;
  }
  assert.ok(differs);
});

test('the opening stack returns, registers and reveals split votes before the threshold',()=>{
  for (const key of ['glass','spread','inspection','tilt'])
    assert.ok(Math.abs(at(0)[key]-at(25)[key])<1e-12,key);
  assert.equal(at(0).glass,1);
  assert.equal(at(0).spread,1);
  assert.equal(at(4.9).glass,0);
  assert.equal(at(3.45).spread,0);
  assert.equal(at(19.95).spread,1);
  assert.equal(at(19.95).inspection,1);
  assert.equal(at(22.8).glass,0);
  for(let tick=0;tick<=250;tick++) {
    const f=at(tick/10);
    for(const key of ['glass','spread','inspection']) assert.ok(f[key]>=0 && f[key]<=1,key);
  }
});

test('seeking preserves the threshold at its pictured time',()=>{
  assert.equal(loopTime(22.8),22.8);
  assert.equal(loopTime(25),0);
  assert.equal(loopTime(-1),24);
  assert.equal(loopTime(25.5),.5);
});

test('the selected sample opens with its measured outline and votes in model order', async () => {
  const { featuredRow, outlineRadius } = await import('../src/lib/illustration.ts');
  const sample = film.samples.find(r => r.id === featuredRow);
  assert.ok(sample.votes.includes(0) && sample.votes.includes(1));
  assert.equal(sample.votes.length, film.model_names.length);
  assert.equal(sample.votes.filter(Boolean).length * 2, sample.votes.length);
  assert.ok(Math.abs(outlineRadius(sample, -sample.id/3) -
    sample.mean_radius * (1 + sample.mean_concavity)) < 1e-9);
});

test('plates close in sequence without overtaking and reopen on the disputed rows',()=>{
  for(let step=0;step<=2*n;step++){
    const f={...at(0),spread:step/(2*n)};
    const poses=film.model_names.map((_,i)=>slidePose(f,i,n));
    const gaps=poses.slice(1).map((p,i)=>p.y-poses[i].y);
    assert.ok(gaps.every(gap=>gap>=0));
    assert.ok(gaps.filter(gap=>gap>1e-7 && gap<5.6/(n-1)-1e-7).length<=1);
    assert.ok(poses.slice(1).every((p,i)=>poses[i].z-p.z>=.094-1e-9));
  }
  for(let i=0;i<n;i++){
    assert.deepEqual(slidePose(at(0),i,n),slidePose(at(25),i,n));
    assert.equal(slidePose(at(3.45),i,n).angle,0);
  }
  assert.equal(at(19.65).inspection,1);
});
