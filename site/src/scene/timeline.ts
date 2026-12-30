export interface Sample {
  id: number;
  pc: number[];
  mean_radius: number;
  mean_concavity: number;
  cluster_malignant: number;
  malignant: number;
  votes: number[];
  probability: number;
}

export interface FilmData {
  samples: Sample[];
  model_names: string[];
  probability_model: string;
}

export const duration = 25;
// Adding a whole duration to an already positive time can move a threshold
// across a rounding boundary. Preserve times within the film exactly.
export function loopTime(seconds: number) {
  const remainder = seconds % duration;
  return remainder < 0 ? remainder + duration : remainder;
}
export const chapters = [
  { start: 0, still: 0, slug: 'slides' },
  { start: 3.2, still: 4.9, slug: 'measurements' },
  { start: 5.8, still: 8.1, slug: 'groups' },
  { start: 9, still: 12.7, slug: 'classes' },
  { start: 15, still: 19.65, slug: 'votes' },
  { start: 21, still: 22.8, slug: 'threshold' },
] as const;

function ease(start: number, end: number, t: number) {
  const u = Math.min(1, Math.max(0, (t-start)/(end-start)));
  return u*u*(3-2*u);
}

export function frameAt(seconds: number, models: number) {
  const t = Number.isFinite(seconds) ? Math.max(0, Math.min(duration, seconds)) : 0;
  const reset = 1-ease(23.6,25,t);
  const entrance = ease(0,4.6,t)*reset;
  const votes = ease(15,18.7,t)*reset;
  // The opening closes one gap at a time. The votes chapter reopens the
  // registered stack as the unanimous records fade from its prints.
  const opening = 1-ease(3.45,4.65,t);
  const assembly = ease(13.9,15.4,t)*(1-ease(20.2,21.85,t));
  const returnToStart = ease(23.65,24.9,t);
  const glass = opening+assembly+returnToStart;
  const spread = (1-ease(.45,3.45,t)) +
    ease(15.25,18.95,t)*(1-ease(21,22,t)) + ease(23.7,24.95,t);
  const inspection = ease(15.25,18.95,t)*(1-ease(21.5,22.2,t));
  return {
    glass, spread, inspection, tilt: .033*Math.sin(2*Math.PI*t/duration),
    t, chapter: t===duration ? 0 : chapters.findLastIndex(c => t >= c.start),
    entrance,
    cluster: ease(5,7.5,t)*reset,
    truth: ease(9.35,12.1,t)*reset,
    border: ease(5.2,7.8,t)*(1-ease(10.8,14.95,t)),
    change: ease(9.1,10.7,t)*(1-ease(13.4,15,t)),
    sweep: -2 + (models+3)*Math.min(1, Math.max(0,(t-15)/4.55)),
    votes, zoom: 1+.12*ease(15.4,19.4,t)*reset,
    score: ease(21,21.85,t)*(1-ease(23.8,25,t)),
    threshold: (.5-.32*ease(21.7,22.25,t)+.65*ease(22.25,23.35,t)-.33*ease(23.35,24.2,t)),
    drift: Math.sin(Math.PI*2*t/duration)*(.16-.1*votes),
  };
}

export type Frame = ReturnType<typeof frameAt>;

export function sampleAt(row: Sample, frame: Frame, firstSplit: number) {
  const reveal = firstSplit < 0 ? 0 : ease(firstSplit-.45,firstSplit+.45,frame.sweep)*frame.votes;
  const assignment = row.cluster_malignant+(row.malignant-row.cluster_malignant)*frame.truth;
  return { reveal, assignment, changed: Number(row.cluster_malignant !== row.malignant)*frame.change };
}

// These counts use the whole-data descriptive folds, just like the vote chapter.
// The training threshold table uses separate folds and probabilities.
export function descriptiveCounts(samples: Sample[], threshold: number) {
  let missed = 0, falseAlarms = 0;
  for (const row of samples) {
    const positive = row.probability >= threshold;
    if (row.malignant && !positive) missed++;
    if (!row.malignant && positive) falseAlarms++;
  }
  return { population: samples.length, missed, falseAlarms };
}

export function framing(w: number, h: number, zoom: number) {
  const portrait = h >= w && w <= 650;
  // The extrema include the illustrated outlines as well as the sample centres.
  // Keep them inside the part of the field left free by the title and transport.
  const top = portrait ? Math.min(h*.46,320) : Math.min(76,h*.20);
  const bottom = h-(portrait ? 119 : 82);
  const scale = Math.min(portrait ? w/19.8 : w/34.5, Math.max(1,bottom-top)/16.7);
  return {
    x: w*(portrait ? .49 : .735),
    y: h-(top+bottom)/2,
    scale: zoom*scale,
  };
}

// Each model has its own interval of motion. The nearest face stays registered
// while the others close onto it and later fan out from it.
export function slidePose(frame: Frame, model: number, count: number) {
  const gaps = Math.max(1, count - 1);
  // Each gap closes before the next one starts. A seated slide travels with
  // its neighbours, so their faces never pass through one another.
  const phase = frame.spread * gaps;
  const whole = Math.floor(phase);
  const opened = (Math.min(model, whole) + (model > whole ? ease(0, 1, phase - whole) : 0)) / gaps;
  return {
    x: 1.55 * opened,
    y: 5.6 * opened,
    z: -model * .094 - 1.1 * opened,
    angle: .22 * opened,
  };
}
