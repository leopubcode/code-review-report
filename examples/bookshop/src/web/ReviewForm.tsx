import { useState } from "react";
import { analytics } from "../lib/analytics";
import { trpc } from "./trpc";
import { Form } from "./ui/Form";

export function ReviewForm({ bookId }: { bookId: number }) {
  const [rating, setRating] = useState(5);
  const [body, setBody] = useState("");
  const utils = trpc.useUtils();
  const addReview = trpc.reviews.add.useMutation({
    onSuccess: () => utils.reviews.forBook.invalidate({ bookId }),
  });

  const submit = () => {
    analytics.track("Review Submitted", { bookId, rating });
    addReview.mutate({ bookId, rating, body });
  };

  return (
    <Form onSubmit={submit}>
      <select value={rating} onChange={(e) => setRating(Number(e.target.value))}>
        {[5, 4, 3, 2, 1].map((n) => (
          <option key={n} value={n}>
            {"★".repeat(n)}
          </option>
        ))}
      </select>
      <textarea value={body} onChange={(e) => setBody(e.target.value)} />
      <button type="submit">Post review</button>
    </Form>
  );
}
