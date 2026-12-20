import { z } from "zod";
import { BookRepository } from "../../repositories/BookRepository";
import { publicProcedure, router } from "../trpc";

const books = new BookRepository();

export const booksRouter = router({
  list: publicProcedure.query(() => books.list()),
  byId: publicProcedure.input(z.object({ id: z.number() })).query(({ input }) => books.findById(input.id)),
});
