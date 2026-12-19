import ts from "typescript";
import type { Plugin } from "../types.js";
import { calleeRegExp } from "./callee.js";
import { SCRIPT_GLOBS, expressionText, lineOf, parseScript } from "./script.js";

export interface EnvVariablesOptions {
  // The objects holding environment variables, as expression text where `*`
  // stands for any name or dotted path: `process.env.NAME`,
  // `process.env["NAME"]` and `const { NAME } = process.env` reference NAME.
  // Default: ["process.env", "import.meta.env", "Bun.env"].
  objects?: string[];
  // Functions that read a variable by the name in their first argument, e.g.
  // `Deno.env.get("NAME")` or your own `getEnv("NAME")`. Default: ["Deno.env.get"].
  functions?: string[];
  // Globs of the files to scan. Default: every script file.
  include?: string[];
  // The section's title and id, to tell several instances apart.
  label?: string;
  id?: string;
}

interface Reference {
  // The variable, or the expression for a name that's only known at runtime.
  name: string;
  dynamic: boolean;
  reference: string;
  line: number;
}

const collapse = (text: string) => text.replace(/\s+/g, " ").trim();

// Lists the environment variables that the changed script files reference:
// those a file starts or stops referencing, each by name with the expression
// and line of its first reference. A variable that was already referenced
// elsewhere in the file isn't listed again.
export function envVariables(options: EnvVariablesOptions = {}): Plugin {
  const objects = (options.objects ?? ["process.env", "import.meta.env", "Bun.env"]).map(calleeRegExp);
  const functions = (options.functions ?? ["Deno.env.get"]).map(calleeRegExp);
  const isObject = (node: ts.Node, source: ts.SourceFile) => objects.some((p) => p.test(expressionText(node, source)));

  const referencesIn = (text: string | undefined, file: string): Map<string, Reference> => {
    const references = new Map<string, Reference>();
    if (text === undefined) return references;
    const source = parseScript(text, file);
    const add = (node: ts.Node, key: ts.Node | undefined) => {
      const known = key && ts.isStringLiteralLike(key) ? key.text : undefined;
      const reference = collapse(node.getText(source));
      const name = known ?? (key ? collapse(key.getText(source)) : reference);
      if (!references.has(name)) references.set(name, { name, dynamic: known === undefined, reference, line: lineOf(node, source) });
    };
    const visit = (node: ts.Node): void => {
      if (ts.isPropertyAccessExpression(node) && isObject(node.expression, source)) {
        references.has(node.name.text) || references.set(node.name.text, { name: node.name.text, dynamic: false, reference: expressionText(node, source), line: lineOf(node, source) });
      } else if (ts.isElementAccessExpression(node) && isObject(node.expression, source)) {
        add(node, node.argumentExpression);
      } else if (ts.isCallExpression(node) && functions.some((p) => p.test(expressionText(node.expression, source)))) {
        add(node, node.arguments[0]);
      } else if (ts.isVariableDeclaration(node) && ts.isObjectBindingPattern(node.name) && node.initializer && isObject(node.initializer, source)) {
        for (const element of node.name.elements) {
          if (element.dotDotDotToken) continue;
          const key = element.propertyName ?? element.name;
          const name = ts.isIdentifier(key) || ts.isStringLiteralLike(key) ? key.text : undefined;
          if (name !== undefined && !references.has(name)) {
            references.set(name, { name, dynamic: false, reference: collapse(node.getText(source)), line: lineOf(element, source) });
          }
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
    return references;
  };

  return {
    id: options.id ?? "env-variables",
    label: options.label ?? "Environment variables",
    include: options.include ?? SCRIPT_GLOBS,
    analyze(file) {
      const before = referencesIn(file.before, file.path);
      const after = referencesIn(file.after, file.path);
      const rows = [
        ...[...after.values()].filter((r) => !before.has(r.name)).map((r) => ["added", r] as const),
        ...[...before.values()].filter((r) => !after.has(r.name)).map((r) => ["removed", r] as const),
      ];
      if (rows.length === 0) return undefined;
      const added = rows.filter(([status]) => status === "added").length;
      return {
        summary: [added && `${added} added`, rows.length - added && `${rows.length - added} removed`].filter(Boolean).join(", "),
        badge: added ? { text: "new", tone: "warn" } : undefined,
        details: [
          {
            type: "table",
            columns: ["Status", "Variable", "Reference", "Line"],
            rows: rows.map(([status, r]) => [status, r.dynamic ? `(dynamic) ${r.name}` : r.name, r.reference, String(r.line)]),
          },
        ],
      };
    },
  };
}
