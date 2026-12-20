export interface ReviewModel {
  id: number;
  bookId: number;
  rating: 1 | 2 | 3 | 4 | 5;
  body: string;
  createdAt: Date;
}

export type NewReview = Omit<ReviewModel, "id" | "createdAt">;
