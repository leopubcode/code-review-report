import ts from "typescript";
import { globToRegExp } from "../plugin.js";
import type { Block, Plugin, PluginContext } from "../types.js";
import { calleeRegExp } from "./callee.js";
import { SCRIPT_GLOBS, expressionText, lineOf, parseScript } from "./script.js";
import { routerOperations, type Operation } from "./trpc-server.js";

export interface TrpcClientOptions {
  // The objects that tRPC clients and utils are reached through, as callee
  // patterns where `*` stands for any name or dotted path. Calls like
  // `api.user.get.query()` and `utils.user.get.invalidate()` count when what
  // precedes the operation's path matches. The React hooks (`useQuery` and
  // the like) and the `queryOptions()` family count on any object. Default: trpc, api, client, trpcClient,
  // utils, and those on any object (`ctx.trpc`).
  clients?: string[];
  // The functions that create a router on the server, as for trpcServer.
  // Default: ["router", "*.router", "createTRPCRouter"].
  routers?: string[];
  // Globs of the server files that define routers. Default: every script file.
  server?: string[];
  // List the operations a changed file consumes even if it didn't start or
  // stop consuming them. Default: false.
  includeUnchanged?: boolean;
  // Globs of the files to scan. Default: every script file.
  include?: string[];
  // The section's title and id, to tell several instances apart.
  label?: string;
  id?: string;
}

// What each method of the tRPC React client, utils and vanilla client does.
const METHODS: Record<string, "query" | "mutation" | "subscription"> = {
  useQuery: "query", useSuspenseQuery: "query", useInfiniteQuery: "query", useSuspenseInfiniteQuery: "query",
  usePrefetchQuery: "query", usePrefetchInfiniteQuery: "query", useMutation: "mutation", useSubscription: "subscription",
  query: "query", mutate: "mutation", subscribe: "subscription",
  fetch: "query", fetchInfinite: "query", prefetch: "query", prefetchInfinite: "query", ensureData: "query",
  invalidate: "query", refetch: "query", cancel: "query", reset: "query",
  setData: "query", setInfiniteData: "query", getData: "query", getInfiniteData: "query",
  // The TanStack React Query integration: `useQuery(trpc.user.get.queryOptions())`.
  queryOptions: "query", infiniteQueryOptions: "query", mutationOptions: "mutation", subscriptionOptions: "subscription",
  queryKey: "query", queryFilter: "query", infiniteQueryKey: "query", infiniteQueryFilter: "query", mutationKey: "mutation",
};
// These are tRPC's own, so they count on any object.
const HOOKS = new Set([
  "useQuery", "useSuspenseQuery", "useInfiniteQuery", "useSuspenseInfiniteQuery", "usePrefetchQuery", "usePrefetchInfiniteQuery", "useMutation", "useSubscription",
  "queryOptions", "infiniteQueryOptions", "mutationOptions", "subscriptionOptions",
]);

interface Usage {
  // The operation's full path: "user.get".
  path: string;
  method: string;
  type: string;
  line: number;
}

interface Origin {
  file: string;
  router: string;
  path: string;
}

const last = (text: string) => text.slice(text.lastIndexOf(".") + 1);

// Lists the tRPC operations that changed client files consume (a query,
// mutation or subscription, through the React hooks, the utils or the
// vanilla client), each with the file and router that define it, found by
// following the routers mounted in one another from the root routers. An
// operation the server doesn't define is shown as "not found".
export function trpcClient(options: TrpcClientOptions = {}): Plugin {
  const clients = (options.clients ?? ["trpc", "api", "client", "trpcClient", "utils", "*.trpc", "*.api", "*.client", "*.trpcClient", "*.utils"]).map(calleeRegExp);
  const routers = (options.routers ?? ["router", "*.router", "createTRPCRouter"]).map(calleeRegExp);
  const serverPatterns = (options.server ?? SCRIPT_GLOBS).map(globToRegExp);

  const usagesOf = (text: string | undefined, file: string): Map<string, Usage> => {
    const usages = new Map<string, Usage>();
    if (text === undefined) return usages;
    const source = parseScript(text, file);
    const visit = (node: ts.Node): void => {
      if (ts.isCallExpression(node)) {
        const callee = expressionText(node.expression, source).replace(/\.use(?:Utils|Context)\(\)/g, "");
        const segments = /^[\w$]+(\.[\w$]+)+$/.test(callee) ? callee.split(".") : [];
        const method = segments.at(-1)!;
        if (segments.length >= 3 && Object.hasOwn(METHODS, method)) {
          let split = 1;
          for (; split <= segments.length - 2; split++) if (clients.some((p) => p.test(segments.slice(0, split).join(".")))) break;
          if (split > segments.length - 2) split = HOOKS.has(method) ? 1 : 0;
          if (split > 0) {
            const path = segments.slice(split, -1).join(".");
            const key = `${path}\0${method}`;
            if (!usages.has(key)) usages.set(key, { path, method, type: METHODS[method], line: lineOf(node, source) });
          }
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
    return usages;
  };

  // The files and routers that define each operation, by full path, found
  // from the routers nobody mounts.
  const indexes = new WeakMap<PluginContext, Map<string, Origin[]>>();
  const originsOf = (context: PluginContext): Map<string, Origin[]> => {
    let index = indexes.get(context);
    if (index) return index;
    index = new Map();
    const byName = new Map<string, { file: string; operations: Operation[] }[]>();
    const mounted = new Set<string>();
    for (const file of context.files()) {
      if (!serverPatterns.some((p) => p.test(file))) continue;
      const text = context.read(file);
      if (!text?.includes("outer")) continue;
      const perRouter = new Map<string, Operation[]>();
      for (const operation of routerOperations(text, file, routers).values()) {
        if (!perRouter.has(operation.router)) perRouter.set(operation.router, []);
        perRouter.get(operation.router)!.push(operation);
        if (operation.type === "reference") mounted.add(last(operation.code));
      }
      for (const [name, operations] of perRouter) byName.set(name, [...(byName.get(name) ?? []), { file, operations }]);
    }
    const add = (path: string, origin: Origin) => index!.set(path, [...(index!.get(path) ?? []), origin]);
    const resolve = (name: string, prefix: string, stack: string[]): void => {
      for (const { file, operations } of byName.get(name) ?? []) {
        for (const operation of operations) {
          const path = prefix + operation.path;
          const target = operation.type === "reference" ? last(operation.code) : undefined;
          if (target && byName.has(target)) {
            if (!stack.includes(target)) resolve(target, `${path}.`, [...stack, target]);
          } else {
            add(path, { file, router: name, path: operation.path });
          }
        }
      }
    };
    const roots = [...byName.keys()].filter((name) => !mounted.has(name));
    for (const name of roots.length > 0 ? roots : byName.keys()) resolve(name, "", [name]);
    indexes.set(context, index);
    return index;
  };

  return {
    id: options.id ?? "trpc-client",
    label: options.label ?? "tRPC client usage",
    include: options.include ?? SCRIPT_GLOBS,
    analyze(file, context) {
      const before = usagesOf(file.before, file.path);
      const after = usagesOf(file.after, file.path);
      const rows: { status: string; usage: Usage }[] = [
        ...[...after].filter(([key]) => options.includeUnchanged || !before.has(key)).map(([key, usage]) => ({ status: before.has(key) ? "unchanged" : "added", usage })),
        ...[...before].filter(([key]) => !after.has(key)).map(([, usage]) => ({ status: "removed", usage })),
      ];
      if (rows.length === 0) return undefined;
      const origins = originsOf(context);
      const definedIn = (path: string) => {
        const found = origins.get(path);
        return found ? found.map((o) => `${o.file} (${o.router}.${o.path})`).join(", ") : "(not found)";
      };
      const count = (status: string) => rows.filter((r) => r.status === status).length;
      const details: Block[] = [
        {
          type: "table",
          columns: ["Status", "Operation", "Usage", "Type", "Defined in", "Line"],
          rows: rows.map(({ status, usage }) => [status, usage.path, usage.method, usage.type, definedIn(usage.path), String(usage.line)]),
        },
      ];
      const missing = rows.filter((r) => r.status !== "removed" && !origins.has(r.usage.path)).length;
      return {
        summary: (["added", "removed", "unchanged"] as const).filter(count).map((s) => `${count(s)} ${s}`).join(", "),
        badge: missing ? { text: `${missing} not found`, tone: "warn" } : undefined,
        details,
      };
    },
  };
}
