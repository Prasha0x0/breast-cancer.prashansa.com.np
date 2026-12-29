import film from "../data/film.json";
export const names = film.model_names;
const minority = (votes: number[]) => {
  const positives = votes.reduce((a, b) => a + b, 0);
  return Math.min(positives, votes.length - positives);
};
export const columns = [...film.samples].sort(
  (a, b) =>
    minority(a.votes) - minority(b.votes) ||
    a.malignant - b.malignant ||
    a.id - b.id,
);
export function rowPath(model: number, vote: number) {
  let path = "",
    start = 0;
  while (start < columns.length) {
    let end = start + 1;
    while (
      end < columns.length &&
      columns[end].votes[model] === columns[start].votes[model]
    )
      end++;
    if (columns[start].votes[model] === vote)
      path +=
        "M" +
        start +
        " " +
        (model * 10 + (vote ? 5 : 1)) +
        "h" +
        (end - start) +
        "v4H" +
        start +
        "Z";
    start = end;
  }
  return path;
}
