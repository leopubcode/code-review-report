import { query } from "../lib/db";
import type { NewReview, ReviewModel } from "../models/Review";

export class ReviewRepository {
  async forBook(bookId: number): Promise<ReviewModel[]> {
    return query<ReviewModel>(
      "SELECT id, book_id AS \"bookId\", rating, body, created_at AS \"createdAt\" FROM reviews WHERE book_id = $1 ORDER BY created_at DESC",
      [bookId],
    );
  }

  async create(review: NewReview): Promise<ReviewModel> {
    const [created] = await query<ReviewModel>(
      "INSERT INTO reviews (book_id, rating, body) VALUES ($1, $2, $3) RETURNING *",
      [review.bookId, review.rating, review.body],
    );
    return created;
  }
}
