import { useState } from "react";
import { analytics } from "../lib/analytics";
import { trpc } from "./trpc";

export function CheckoutForm({ bookId }: { bookId: number }) {
  const [quantity, setQuantity] = useState(1);
  const createOrder = trpc.orders.create.useMutation();

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    analytics.track("Checkout Submitted", { bookId, quantity });
    createOrder.mutate({ bookId, quantity });
  };

  return (
    <form onSubmit={submit}>
      <label>
        Quantity
        <input type="number" min={1} value={quantity} onChange={(e) => setQuantity(Number(e.target.value))} />
      </label>
      <button type="submit" disabled={createOrder.isPending}>
        Buy
      </button>
    </form>
  );
}
