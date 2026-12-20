import { z } from "zod";
import { ReviewRepository } from "../../repositories/ReviewRepository";
import { publicProcedure, router } from "../trpc";

const reviews = new ReviewRepository();

export const reviewsRouter = router({
  forBook: publicProcedure.input(z.object({ bookId: z.number() })).query(({ input }) => reviews.forBook(input.bookId)),
  add: publicProcedure
    .input(z.object({ bookId: z.number(), rating: z.number().int().min(1).max(5), body: z.string().min(1).max(2000) }))
    // @ts-expect-error zod infers rating as number, not 1 | 2 | 3 | 4 | 5
    .mutation(({ input }) => reviews.create(input)),
});
