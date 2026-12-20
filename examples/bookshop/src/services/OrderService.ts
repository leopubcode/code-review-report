import { logger } from "../lib/logger";
import type { OrderModel } from "../models/Order";
import { BookRepository } from "../repositories/BookRepository";
import { OrderRepository } from "../repositories/OrderRepository";

export class OrderService {
  constructor(
    private readonly books = new BookRepository(),
    private readonly orders = new OrderRepository(),
  ) {}

  async placeOrder(bookId: number, quantity: number): Promise<OrderModel> {
    const book = await this.books.findById(bookId);
    if (!book) throw new Error(`no book ${bookId}`);
    const order = await this.orders.create({ bookId, quantity, totalCents: book.priceCents * quantity });
    logger.info("order placed", { orderId: order.id });
    return order;
  }

  async history(): Promise<OrderModel[]> {
    return this.orders.list();
  }
}
