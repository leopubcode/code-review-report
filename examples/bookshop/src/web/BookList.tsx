import { formatPrice } from "./format";
import { ReviewForm } from "./ReviewForm";
import { ReviewList } from "./ReviewList";
import { trpc } from "./trpc";

export function BookList({ onSelect }: { onSelect: (id: number) => void }) {
  const books = trpc.books.list.useQuery();
  if (books.isLoading) return <p>Loading…</p>;
  return (
    <ul>
      {books.data?.map((book) => (
        <li key={book.id} onClick={() => onSelect(book.id)}>
          {book.title} by {book.author}, {formatPrice(book.priceCents)}
        </li>
      ))}
    </ul>
  );
}

const reviewsEnabled = import.meta.env.VITE_REVIEWS_ENABLED === "true";

export function BookDetails({ id }: { id: number }) {
  const book = trpc.books.get.useQuery({ id });
  if (!book.data) return null;
  return (
    <section>
      <h2>{book.data.title}</h2>
      <p>{book.data.author}</p>
      {reviewsEnabled && (
        <>
          <ReviewList bookId={id} />
          <ReviewForm bookId={id} />
        </>
      )}
    </section>
  );
}
