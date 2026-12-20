import { createHTTPServer } from "@trpc/server/adapters/standalone";
import { logger } from "../lib/logger";
import { env } from "./env";
import { appRouter } from "./root";

createHTTPServer({ router: appRouter }).listen(env.port);
logger.info(`listening on ${env.port}`);
