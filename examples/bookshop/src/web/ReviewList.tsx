import { formatDistanceToNow } from "date-fns";
import { trpc } from "./trpc";

export function ReviewList({ bookId }: { bookId: number }) {
  const reviews = trpc.reviews.forBook.useQuery({ bookId });
  return (
    <ul className="reviews">
      {reviews.data?.map((review) => (
        <li key={review.id}>
          {"★".repeat(review.rating)} {review.body}
          <small>{formatDistanceToNow(review.createdAt as any, { addSuffix: true })}</small>
        </li>
      ))}
    </ul>
  );
}
