export const env = {
  databaseUrl: process.env.DATABASE_URL ?? "postgres://localhost/bookshop",
  port: Number(process.env.PORT ?? 3000),
  discountSecret: process.env.DISCOUNT_SECRET ?? "",
};
