import { models, trainingData, type Model } from "../../lib/training-data";
export function getStaticPaths() {
  return models.map((model, index) => ({
    params: { index: String(index) },
    props: { model },
  }));
}
export function GET({ props }: { props: { model: Model } }) {
  return Response.json(trainingData(props.model));
}
