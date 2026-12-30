import { ReviewPage } from "../review/ReviewPage.tsx";

export default function Review({ id, room: itemId = "" }: { id: string; room?: string }) {
  return <ReviewPage id={id} itemId={itemId} />;
}
