import { z } from "zod";
import { OrderService } from "../../services/OrderService";
import { publicProcedure, router } from "../trpc";

const orders = new OrderService();

export const ordersRouter = router({
  create: publicProcedure
    .input(z.object({ bookId: z.number(), quantity: z.number().int().positive(), discountCode: z.string().optional() }))
    .mutation(({ input }) => orders.placeOrder(input.bookId, input.quantity, input.discountCode)),
  cancel: publicProcedure.input(z.object({ id: z.number() })).mutation(({ input }) => orders.cancelOrder(input.id)),
});
