import { columns, names } from "../lib/votes";
export function GET() {
  return new Response(
    [
      ["Sample", "Recorded class", ...names],
      ...columns.map((r) => [r.id, r.malignant, ...r.votes]),
    ]
      .map((row) => row.join(","))
      .join("\n") + "\n",
    { headers: { "content-type": "text/csv" } },
  );
}
