import {featuredRow} from "../lib/illustration";
import {descriptiveCounts, type FilmData, type Frame} from './timeline';

// The same description can accompany a chapter still when WebGL is unavailable.
export function filmCaptions(data: FilmData) {
  const total=data.samples.length;
  const unanimous=data.samples.filter(row=>row.votes.every(v=>v===row.votes[0])).length;
  const changed=data.samples.filter(row=>row.cluster_malignant!==row.malignant).length;
  const sample = data.samples.find(row => row.id === featuredRow)!;
  const malignant = sample.votes.reduce((sum, vote) => sum + vote, 0);
  const benign = sample.votes.length - malignant;
  const chapters=[
    {title:`Sample ${sample.id}`,
      body:`${benign} models voted benign. ${malignant} voted malignant. Each illustrated slide carries one model’s vote on this row.` },
    {title:'Measurements in three dimensions',
      body:'Each outline illustrates a sample in principal component space. Size follows mean radius. Uneven edges follow mean concavity.'},
    {title:'Two groups emerge',
      body:'K-Means groups the samples by their measurements. Each contour shows the spread of a group in this view.'},
    {title:'The recorded classes appear',
      body:`I named each group after its most frequent recorded class. A pale glow marks ${changed} samples whose group assignments differ from their recorded classes. Benign samples have an inner ring. Malignant samples have a filled centre.`},
    {title:`All fourteen agree on ${unanimous} of ${total}.`,
      body:'The rest is the reason for this page. Split votes stay in focus. The paper reports a separate evaluation.'},
  ];
  return (frame: Frame) => {
    if(frame.chapter<5) return chapters[frame.chapter];
    const threshold=displayThreshold(frame);
    const {missed,falseAlarms}=descriptiveCounts(data.samples,threshold);
    return {
      title:'A threshold moves through the scores',
      body:`${data.probability_model} · ${total} descriptive samples · threshold ${threshold.toFixed(2)}. Recorded malignant, predicted benign: ${missed}. Recorded benign, predicted malignant: ${falseAlarms}.`,
    };
  };
}

export function displayThreshold(frame: Frame) {
  return Math.round(frame.threshold*100)/100;
}
