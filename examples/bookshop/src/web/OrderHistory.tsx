import { formatPrice } from "./format";
import { trpc } from "./trpc";

export function OrderHistory() {
  const orders = trpc.orders.history.useQuery();
  return (
    <table>
      <tbody>
        {orders.data?.map((order) => (
          <tr key={order.id}>
            <td>#{order.id}</td>
            <td>{order.quantity}</td>
            <td>{formatPrice(order.totalCents)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
