import pg from "pg";
import { env } from "../server/env";

export const db = new pg.Pool({ connectionString: env.databaseUrl });

export async function query<T>(text: string, values: unknown[] = []): Promise<T[]> {
  const result = await db.query(text, values);
  return result.rows as T[];
}
