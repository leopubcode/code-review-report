import { logger } from "../lib/logger";
import type { OrderModel } from "../models/Order";
import { BookRepository } from "../repositories/BookRepository";
import { OrderRepository } from "../repositories/OrderRepository";
import { DiscountService } from "./DiscountService";

export class OrderService {
  constructor(
    private readonly books = new BookRepository(),
    private readonly orders = new OrderRepository(),
    private readonly discounts = new DiscountService(),
  ) {}

  async placeOrder(bookId: number, quantity: number, discountCode?: string): Promise<OrderModel> {
    const book = await this.books.findById(bookId);
    if (!book) throw new Error(`no book ${bookId}`);
    const totalCents = this.discounts.apply(book.priceCents * quantity, discountCode);
    console.log("placing order", { bookId, quantity, totalCents });
    const order = await this.orders.create({ bookId, quantity, totalCents, discountCode: discountCode ?? null });
    logger.info("order placed", { orderId: order.id, discountCode });
    return order;
  }

  async cancelOrder(id: number): Promise<OrderModel> {
    // TODO: refund the payment once payments exist
    const order = await this.orders.cancel(id);
    if (!order) throw new Error(`no order ${id}`);
    logger.warn("order cancelled", { orderId: id });
    return order;
  }
}
