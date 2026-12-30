import summary from "./src/data/summary.json" with { type: "json" };
import { chapters as sequence, duration } from "./src/scene/timeline.ts";
const slug = "breast-cancer";
const domain = slug + ".prashansa.com.np";
const repo = "https://github.com/Prasha0x0/" + domain;
const text = [
  [
    "Sample votes",
    "One sample, fourteen votes",
    "I drew the outline on each slide from this sample’s mean radius and mean concavity. Each numbered slide carries a different model’s vote.",
    "Teal rings mark votes for benign. Ochre centres mark votes for malignant. Each vote comes from a fit that excluded that sample.",
  ],
  [
    "Measurements",
    "A field of measurements",
    "Each outline stands for a sample. Its size follows mean radius and its uneven edge follows mean concavity.",
    "I place the outlines using the first three principal components, combinations of measurements from images of cell nuclei. These shapes are illustrations.",
  ],
  [
    "Groups",
    "Two groups emerge",
    "The contours trace two groups found from the measurements alone.",
    "K-Means assigns each sample to the nearer group centre before I show the recorded classes.",
  ],
  [
    "Classes",
    "The recorded classes appear",
    "Benign samples appear as rings. Malignant samples have a filled centre.",
    "A pale glow marks the samples whose group assignments differ from their recorded classes.",
  ],
  [
    "Votes",
    `All fourteen agree on ${summary.unanimous} of ${summary.samples}.`,
    "As the slides fan apart, light stays at the records where votes split.",
    "I bring the matching positions together. A milky outline marks each sample on which the votes split. Even a unanimous vote can differ from the recorded class. The film includes the paper’s held-out rows in its whole-dataset view. The paper reports a separate evaluation.",
  ],
  [
    "Threshold",
    "A line through the scores",
    "A sample at or above the line counts as a malignant prediction.",
    "The last view uses the RBF support vector machine score on the horizontal axis. The plane moves, then the field returns to its opening position.",
  ],
];
export default {
  name: "Where fourteen models disagree",
  slug,
  domain,
  worker: domain.replaceAll(".", "-"),
  description:
    "Study project, not for medical use. I compare model predictions on the Wisconsin Diagnostic Breast Cancer dataset.",
  author: "Prashansa Tuladhar",
  repo,
  licence: "MIT",
  links: {
    repository: repo,
    portfolio: "https://prashansa.com.np",
    "Project collection": "https://wia.prashansa.com.np",
    notebook:
      "https://colab.research.google.com/github/Prasha0x0/" +
      domain +
      "/blob/main/notebooks/breast-cancer.ipynb",
    dataset: "https://doi.org/10.24432/C5DW2B",
  },
  palette: {
    light: {
      paper: "#f7f5ed",
      ink: "#182b2d",
      muted: "#505e5b",
      line: "#9aaba4",
    },
    dark: {
      paper: "#102125",
      ink: "#f3f1e7",
      muted: "#bbc8c1",
      line: "#667c79",
    },
  },
  accent: { light: "#235e5a", dark: "#a2d4cb" },
  classes: ["#548882", "#be9456"],
  fonts: {
    display: "Newsreader, Georgia, serif",
    body: "Manrope, system-ui, sans-serif",
  },
  pages: { story: true, lab: true, paper: true, about: true },
  film: {
    duration,
    opening: sequence[0],
    chapters: sequence.map(({ slug: id, start, still }, i) => ({
      id,
      start,
      still,
      label: text[i][0],
      title: text[i][1],
      detail: text[i][2],
      reading: text[i][3],
    })),
    poster: { wide: 0, tall: 0, og: 0, card: 0 },
    loop: { start: 0, turn: 4.9, length: 7.5 },
  },
};
export const routes = ["/", "/lab/", "/paper/", "/about/"];
