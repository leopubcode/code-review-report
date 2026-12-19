import ts from "typescript";
import type { Block, Plugin } from "../types.js";
import { calleeRegExp } from "./callee.js";
import { SCRIPT_GLOBS, expressionText, parseScript } from "./script.js";

export interface TrpcServerOptions {
  // The functions that create a router from an object of operations, as
  // callee patterns where `*` stands for any name or dotted path. Default:
  // ["router", "*.router", "createTRPCRouter"].
  routers?: string[];
  // Globs of the files to scan. Default: every script file.
  include?: string[];
  // The section's title and id, to tell several instances apart.
  label?: string;
  id?: string;
}

const PROCEDURE_TYPES = ["query", "mutation", "subscription"];

interface Parts {
  procedure: string;
  input: string;
  output: string;
  handler: string;
}

export interface Operation {
  router: string;
  // The operation's name, with its sub-routers: "posts.list".
  path: string;
  // query, mutation or subscription; "reference" for a router or procedure
  // that's defined elsewhere and mounted by name.
  type: string;
  // The operation's source printed without comments and with whitespace
  // collapsed, so that only real changes differ.
  code: string;
  parts?: Parts;
}

interface Change {
  status: "added" | "modified" | "renamed" | "removed";
  operation: Operation;
  before?: Operation;
  note: string;
}

const collapse = (text: string) => text.replace(/\s+/g, " ").trim();

function propertyName(name: ts.PropertyName): string | undefined {
  return ts.isIdentifier(name) || ts.isStringLiteralLike(name) || ts.isNumericLiteral(name) ? name.text : undefined;
}

// A procedure chain ending in .query(), .mutation() or .subscription(), split
// into the procedure it's built on (with middleware), its input and output
// schemas, and its handler.
function procedureOf(node: ts.Expression, source: ts.SourceFile): { type: string; parts: Parts } | undefined {
  if (!ts.isCallExpression(node) || !ts.isPropertyAccessExpression(node.expression)) return undefined;
  const type = node.expression.name.text;
  if (!PROCEDURE_TYPES.includes(type)) return undefined;
  const text = (nodes: readonly ts.Node[]) => collapse(nodes.map((n) => n.getText(source)).join(", "));
  const input: string[] = [];
  const output: string[] = [];
  const middleware: string[] = [];
  let chain: ts.Expression = node.expression.expression;
  while (ts.isCallExpression(chain) && ts.isPropertyAccessExpression(chain.expression)) {
    const name = chain.expression.name.text;
    if (name === "input") input.unshift(text(chain.arguments));
    else if (name === "output") output.unshift(text(chain.arguments));
    else middleware.unshift(`.${name}(${text(chain.arguments)})`);
    chain = chain.expression.expression;
  }
  return { type, parts: { procedure: collapse(chain.getText(source)) + middleware.join(""), input: input.join(", "), output: output.join(", "), handler: text(node.arguments) } };
}

// The name of what a router is assigned to, or declared in.
function routerName(node: ts.Node): string {
  for (let parent = node.parent; parent; parent = parent.parent) {
    if (ts.isVariableDeclaration(parent) && ts.isIdentifier(parent.name)) return parent.name.text;
    if (ts.isFunctionDeclaration(parent) && parent.name) return parent.name.text;
    if (ts.isExportAssignment(parent)) return "default";
  }
  return "(router)";
}

// The operations of the routers in a file, by router and path.
export function routerOperations(text: string | undefined, file: string, routers: RegExp[]): Map<string, Operation> {
  const operations = new Map<string, Operation>();
  if (text === undefined) return operations;
  const source = parseScript(text, file);
  const printer = ts.createPrinter({ removeComments: true });
  const handled = new Set<ts.Node>();
  const isRouter = (node: ts.Node): node is ts.CallExpression =>
    ts.isCallExpression(node) && routers.some((p) => p.test(expressionText(node.expression, source))) && !!node.arguments[0] && ts.isObjectLiteralExpression(node.arguments[0]);

  const add = (router: string, path: string, type: string, node: ts.Node, parts?: Parts) => {
    operations.set(`${router}\0${path}`, { router, path, type, parts, code: collapse(printer.printNode(ts.EmitHint.Unspecified, node, source)) });
  };
  const walk = (call: ts.CallExpression, router: string, prefix: string): void => {
    handled.add(call);
    for (const property of (call.arguments[0] as ts.ObjectLiteralExpression).properties) {
      if (ts.isShorthandPropertyAssignment(property)) {
        add(router, prefix + property.name.text, "reference", property.name);
      } else if (ts.isPropertyAssignment(property)) {
        const name = propertyName(property.name);
        if (name === undefined) continue;
        const path = prefix + name;
        const procedure = procedureOf(property.initializer, source);
        if (procedure) add(router, path, procedure.type, property.initializer, procedure.parts);
        else if (isRouter(property.initializer)) walk(property.initializer, router, `${path}.`);
        else if (ts.isIdentifier(property.initializer) || ts.isPropertyAccessExpression(property.initializer)) add(router, path, "reference", property.initializer);
      }
    }
  };
  const visit = (node: ts.Node): void => {
    if (isRouter(node) && !handled.has(node)) walk(node, routerName(node), "");
    ts.forEachChild(node, visit);
  };
  visit(source);
  return operations;
}

// Lists the changes to the operations of tRPC routers in changed files:
// queries, mutations and subscriptions that are added, removed, modified (its
// procedure with middleware, input, output or handler changed) or renamed (an
// operation that disappeared and one that appeared in the same file with
// identical code). Routers mounted inside others are listed with their path.
export function trpcServer(options: TrpcServerOptions = {}): Plugin {
  const routers = (options.routers ?? ["router", "*.router", "createTRPCRouter"]).map(calleeRegExp);

  const operationsOf = (text: string | undefined, file: string) => routerOperations(text, file, routers);

  return {
    id: options.id ?? "trpc-server",
    label: options.label ?? "tRPC operations",
    include: options.include ?? SCRIPT_GLOBS,
    analyze(file) {
      const before = operationsOf(file.before, file.path);
      const after = operationsOf(file.after, file.path);
      const gone = [...before].filter(([key]) => !after.has(key));
      const changes: Change[] = [];
      for (const [key, operation] of after) {
        const old = before.get(key);
        if (old) {
          if (old.code === operation.code) continue;
          const changed = old.parts && operation.parts ? (Object.keys(operation.parts) as (keyof Parts)[]).filter((part) => old.parts![part] !== operation.parts![part]) : [];
          changes.push({ status: "modified", operation, before: old, note: changed.length > 0 ? `changed: ${changed.join(", ")}` : "changed" });
          continue;
        }
        const renamed = gone.findIndex(([, candidate]) => candidate.code === operation.code && candidate.type === operation.type);
        if (renamed >= 0) {
          const [from] = gone.splice(renamed, 1);
          changes.push({ status: "renamed", operation, before: from[1], note: `from ${from[1].router === operation.router ? "" : `${from[1].router}.`}${from[1].path}` });
        } else {
          changes.push({ status: "added", operation, note: operation.parts?.input ? `input: ${operation.parts.input}` : "" });
        }
      }
      for (const [, operation] of gone) {
        changes.push({ status: "removed", operation, note: operation.parts?.input ? `input: ${operation.parts.input}` : "" });
      }
      if (changes.length === 0) return undefined;

      const count = (status: string) => changes.filter((c) => c.status === status).length;
      const breaking = count("removed") + count("renamed") > 0;
      const details: Block[] = [
        {
          type: "table",
          columns: ["Router", "Operation", "Type", "Status", "Details"],
          rows: changes.map((c) => [c.operation.router, c.operation.path, c.operation.type, c.status, c.note]),
        },
        ...changes
          .filter((c) => c.status === "modified")
          .map((c): Block => ({ type: "collapsible", title: `${c.operation.router}.${c.operation.path}`, blocks: [{ type: "compare", before: c.before!.code, after: c.operation.code }] })),
      ];
      return {
        summary: (["added", "renamed", "modified", "removed"] as const).filter(count).map((s) => `${count(s)} ${s}`).join(", "),
        badge: breaking ? { text: "breaking", tone: "danger" } : undefined,
        details,
      };
    },
  };
}
