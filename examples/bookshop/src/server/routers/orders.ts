import { z } from "zod";
import { OrderService } from "../../services/OrderService";
import { publicProcedure, router } from "../trpc";

const orders = new OrderService();

export const ordersRouter = router({
  create: publicProcedure
    .input(z.object({ bookId: z.number(), quantity: z.number().int().positive() }))
    .mutation(({ input }) => orders.placeOrder(input.bookId, input.quantity)),
  history: publicProcedure.query(() => orders.history()),
});
