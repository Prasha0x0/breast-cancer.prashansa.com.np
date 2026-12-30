// The first matching picture source wins. Short phones need extra room for
// the threshold caption, while narrow tablets keep the text beside the art.
export const stillFormats = [
  {
    suffix: "square",
    media:
      "(max-width:650px) and (min-aspect-ratio:2/3) and (orientation:portrait)",
    width: 650,
    height: 660,
  },
  {
    suffix: "short",
    media:
      "(max-width:650px) and (max-height:660px) and (orientation:portrait)",
    width: 320,
    height: 568,
  },
  {
    suffix: "portrait",
    media: "(max-width:650px) and (orientation:portrait)",
    width: 640,
    height: 1384,
  },
  {
    suffix: "tablet",
    media: "(min-width:651px) and (max-aspect-ratio:4/3)",
    width: 768,
    height: 900,
  },
] as const;
