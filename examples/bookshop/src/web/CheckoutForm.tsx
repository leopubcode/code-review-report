import { useState } from "react";
import { analytics } from "../lib/analytics";
import { trpc } from "./trpc";

export function CheckoutForm({ bookId, userId }: { bookId: number; userId: string }) {
  const [quantity, setQuantity] = useState(1);
  const [discountCode, setDiscountCode] = useState("");
  const discount = trpc.orders.validateDiscount.useQuery({ code: discountCode }, { enabled: discountCode !== "" });
  const createOrder = trpc.orders.create.useMutation();

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    analytics.identify(userId);
    analytics.track("Checkout Submitted", { bookId, quantity, discounted: discountCode !== "" });
    createOrder.mutate({ bookId, quantity, discountCode: discountCode || undefined });
  };

  return (
    <form onSubmit={submit}>
      <label>
        Quantity
        <input type="number" min={1} value={quantity} onChange={(e) => setQuantity(Number(e.target.value))} />
      </label>
      <label>
        Discount code
        <input value={discountCode} onChange={(e) => setDiscountCode(e.target.value.toUpperCase())} />
        {discount.data && <span>{discount.data.percentOff}% off</span>}
      </label>
      <button type="submit" disabled={createOrder.isPending}>
        Buy
      </button>
    </form>
  );
}
