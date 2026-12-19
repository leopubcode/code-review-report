import path from "node:path";
import ts from "typescript";
import type { Block, Plugin } from "../types.js";
import { calleeRegExp } from "./callee.js";

export type AnalyticsCall = string | { pattern: string; arg?: number };

export interface AnalyticsEventsOptions {
  // The calls to look for, as the text of the callee, where `*` stands for
  // any name or dotted path: "*.track" matches mixpanel.track and
  // this.analytics.track. An entry can say which argument names the event
  // (0 is the first, the default). Default: ["*.track", "*.identify"].
  calls?: AnalyticsCall[];
  // Globs of the files to scan. Default: every script file.
  include?: string[];
  // The section's title and id, to tell several instances apart.
  label?: string;
  id?: string;
}

interface Call {
  callee: string;
  event: string;
  code: string;
  line: number;
}

interface EventChange {
  status: "added" | "removed" | "modified";
  call: Call;
  before?: Call;
}

const SCRIPT_GLOBS = ["**/*.ts", "**/*.tsx", "**/*.js", "**/*.jsx", "**/*.mjs", "**/*.cjs", "**/*.mts", "**/*.cts"];
const collapse = (text: string) => text.replace(/\s+/g, " ").trim();

// The event a call names: a string argument as it is; an object argument
// (Segment's `track({ event, properties })`) by its `event` or `name`
// property; anything else (a constant, a template) as source text.
function eventName(arg: ts.Expression | undefined, source: ts.SourceFile): string {
  if (!arg) return "(no arguments)";
  if (ts.isStringLiteralLike(arg)) return arg.text;
  if (ts.isObjectLiteralExpression(arg)) {
    for (const key of ["event", "name"]) {
      const property = arg.properties.find(
        (p): p is ts.PropertyAssignment => ts.isPropertyAssignment(p) && (ts.isIdentifier(p.name) || ts.isStringLiteralLike(p.name)) && p.name.text === key,
      );
      if (property) return eventName(property.initializer, source);
    }
  }
  return collapse(arg.getText(source));
}

function callsIn(text: string | undefined, file: string, matchers: { pattern: RegExp; arg: number }[]): Call[] {
  if (text === undefined) return [];
  const extension = path.posix.extname(file);
  const kind = { ".tsx": ts.ScriptKind.TSX, ".jsx": ts.ScriptKind.JSX, ".ts": ts.ScriptKind.TS, ".mts": ts.ScriptKind.TS, ".cts": ts.ScriptKind.TS }[extension] ?? ts.ScriptKind.JS;
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind);
  const calls: Call[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node)) {
      const callee = node.expression.getText(source).replace(/\s+/g, "").replace(/\?\./g, ".").replace(/!/g, "");
      const matcher = matchers.find(({ pattern }) => pattern.test(callee));
      if (matcher) {
        calls.push({
          callee,
          event: eventName(node.arguments[matcher.arg], source),
          code: collapse(node.getText(source)),
          line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1,
        });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return calls;
}

// Added, modified and removed calls: an identical call on both sides is
// unchanged, and a removed and an added call of the same callee and event are
// one modified call (its properties changed).
function diffCalls(before: Call[], after: Call[]): EventChange[] {
  const unmatched = [...before];
  const added: Call[] = [];
  for (const call of after) {
    const same = unmatched.findIndex((b) => b.code === call.code);
    if (same >= 0) unmatched.splice(same, 1);
    else added.push(call);
  }
  const changes: EventChange[] = [];
  for (const call of added) {
    const old = unmatched.findIndex((b) => b.callee === call.callee && b.event === call.event);
    if (old >= 0) changes.push({ status: "modified", call, before: unmatched.splice(old, 1)[0] });
    else changes.push({ status: "added", call });
  }
  return [...changes, ...unmatched.map((call): EventChange => ({ status: "removed", call }))];
}

// Lists the analytics events tracked by the changed files (Mixpanel, Segment
// and the like), each as added, modified or removed, by the event name in the
// call's arguments.
export function analyticsEvents(options: AnalyticsEventsOptions = {}): Plugin {
  const calls = options.calls ?? ["*.track", "*.identify"];
  if (calls.length === 0) throw new Error("analyticsEvents: calls must not be empty");
  const matchers = calls.map((call) => {
    const { pattern, arg = 0 } = typeof call === "string" ? { pattern: call } : call;
    if (pattern.trim() === "") throw new Error("analyticsEvents: call patterns must be non-empty strings");
    return { pattern: calleeRegExp(pattern), arg };
  });
  return {
    id: options.id ?? "analytics-events",
    label: options.label ?? "Analytics events",
    include: options.include ?? SCRIPT_GLOBS,
    analyze(file) {
      const changes = diffCalls(callsIn(file.before, file.path, matchers), callsIn(file.after, file.path, matchers));
      if (changes.length === 0) return undefined;
      const count = (status: string) => changes.filter((c) => c.status === status).length;
      const details: Block[] = [
        {
          type: "table",
          columns: ["Status", "Event", "Call", "Line"],
          rows: changes.map((c) => [c.status, c.call.event, c.call.callee, String(c.call.line)]),
        },
        ...changes
          .filter((c) => c.status === "modified")
          .map((c): Block => ({ type: "collapsible", title: `${c.call.event} (${c.call.callee})`, blocks: [{ type: "compare", before: c.before!.code, after: c.call.code }] })),
      ];
      return {
        summary: (["added", "modified", "removed"] as const).filter(count).map((s) => `${count(s)} ${s}`).join(", "),
        badge: count("added") ? { text: "new", tone: "warn" } : undefined,
        details,
      };
    },
  };
}
