import { query } from "../lib/db";
import type { NewOrder, OrderModel } from "../models/Order";

export class OrderRepository {
  async create(order: NewOrder): Promise<OrderModel> {
    const [created] = await query<OrderModel>(
      "INSERT INTO orders (book_id, quantity, total_cents) VALUES ($1, $2, $3) RETURNING *",
      [order.bookId, order.quantity, order.totalCents],
    );
    return created;
  }

  async list(): Promise<OrderModel[]> {
    return query<OrderModel>("SELECT * FROM orders ORDER BY created_at DESC");
  }
}
