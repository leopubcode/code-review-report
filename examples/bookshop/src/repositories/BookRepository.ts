import { query } from "../lib/db";
import type { BookModel } from "../models/Book";

export class BookRepository {
  async list(): Promise<BookModel[]> {
    return query<BookModel>("SELECT id, title, author, price_cents AS \"priceCents\" FROM books ORDER BY title");
  }

  async findById(id: number): Promise<BookModel | undefined> {
    const [book] = await query<BookModel>("SELECT id, title, author, price_cents AS \"priceCents\" FROM books WHERE id = $1", [id]);
    return book;
  }
}
