export interface OrderModel {
  id: number;
  bookId: number;
  quantity: number;
  totalCents: number;
  discountCode: string | null;
  createdAt: Date;
  cancelledAt: Date | null;
}

export type NewOrder = Omit<OrderModel, "id" | "createdAt" | "cancelledAt">;
