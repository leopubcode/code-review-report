import { booksRouter } from "./routers/books";
import { ordersRouter } from "./routers/orders";
import { reviewsRouter } from "./routers/reviews";
import { router } from "./trpc";

export const appRouter = router({
  books: booksRouter,
  orders: ordersRouter,
  reviews: reviewsRouter,
});

export type AppRouter = typeof appRouter;
