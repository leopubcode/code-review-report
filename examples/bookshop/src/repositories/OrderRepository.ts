import { query } from "../lib/db";
import type { NewOrder, OrderModel } from "../models/Order";

export class OrderRepository {
  async create(order: NewOrder): Promise<OrderModel> {
    const [created] = await query<OrderModel>(
      "INSERT INTO orders (book_id, quantity, total_cents, discount_code) VALUES ($1, $2, $3, $4) RETURNING *",
      [order.bookId, order.quantity, order.totalCents, order.discountCode],
    );
    return created;
  }

  async cancel(id: number): Promise<OrderModel | undefined> {
    const [cancelled] = await query<OrderModel>("UPDATE orders SET cancelled_at = now() WHERE id = $1 RETURNING *", [id]);
    return cancelled;
  }
}
