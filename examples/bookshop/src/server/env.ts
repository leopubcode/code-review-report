export const env = {
  databaseUrl: process.env.DATABASE_URL ?? "postgres://localhost/bookshop",
  port: Number(process.env.PORT ?? 3000),
  legacyCartUrl: process.env.LEGACY_CART_URL,
};
