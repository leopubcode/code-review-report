import { useState } from "react";
import { BookDetails, BookList } from "./BookList";
import { CheckoutForm } from "./CheckoutForm";
import { OrderHistory } from "./OrderHistory";

export function App() {
  const [selected, setSelected] = useState<number>();
  return (
    <main>
      <h1>Bookshop</h1>
      <BookList onSelect={setSelected} />
      {selected !== undefined && (
        <>
          <BookDetails id={selected} />
          <CheckoutForm bookId={selected} />
        </>
      )}
      <OrderHistory />
    </main>
  );
}
