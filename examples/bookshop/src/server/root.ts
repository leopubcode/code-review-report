import { booksRouter } from "./routers/books";
import { ordersRouter } from "./routers/orders";
import { router } from "./trpc";

export const appRouter = router({
  books: booksRouter,
  orders: ordersRouter,
});

export type AppRouter = typeof appRouter;
