export interface OrderModel {
  id: number;
  bookId: number;
  quantity: number;
  totalCents: number;
  createdAt: Date;
}

export type NewOrder = Omit<OrderModel, "id" | "createdAt">;
