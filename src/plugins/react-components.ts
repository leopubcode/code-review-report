import ts from "typescript";
import type { Plugin } from "../types.js";

// The top-level React components of a file by name, each as its source
// printed without comments and with whitespace collapsed, so that only real
// changes differ.
// A component is a capitalized function, arrow function (possibly wrapped in
// memo, forwardRef or similar) or class that renders JSX, or a class
// extending Component or PureComponent.
function componentsOf(text: string, file: string): Map<string, string> {
  const kind = file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.JSX;
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind);
  const printer = ts.createPrinter({ removeComments: true });
  const components = new Map<string, string>();
  const add = (name: ts.Identifier | undefined, node: ts.Node) => {
    if (name && /^[A-Z]/.test(name.text)) components.set(name.text, printer.printNode(ts.EmitHint.Unspecified, node, source).replace(/\s+/g, " "));
  };
  for (const statement of source.statements) {
    if (ts.isFunctionDeclaration(statement) && rendersJsx(statement)) {
      add(statement.name, statement);
    } else if (ts.isClassDeclaration(statement) && (extendsComponent(statement) || rendersJsx(statement))) {
      add(statement.name, statement);
    } else if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        if (ts.isIdentifier(declaration.name) && declaration.initializer && rendersJsx(declaration.initializer)) add(declaration.name, declaration);
      }
    }
  }
  return components;
}

function extendsComponent(node: ts.ClassDeclaration): boolean {
  return (node.heritageClauses ?? []).some(
    (clause) => clause.token === ts.SyntaxKind.ExtendsKeyword && clause.types.some((t) => /(^|\.)(Pure)?Component$/.test(t.expression.getText())),
  );
}

function rendersJsx(node: ts.Node): boolean {
  if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node) || ts.isJsxFragment(node)) return true;
  if (ts.isCallExpression(node) && /(^|\.)createElement$/.test(node.expression.getText())) return true;
  return ts.forEachChild(node, rendersJsx) ?? false;
}

// Lists the React components of changed .tsx and .jsx files, each as added,
// removed or modified, with the before and after code of modified ones.
export const reactComponents: Plugin = {
  id: "react-components",
  label: "React components",
  include: ["**/*.tsx", "**/*.jsx"],
  analyze(file) {
    const before = file.before === undefined ? new Map<string, string>() : componentsOf(file.before, file.path);
    const after = file.after === undefined ? new Map<string, string>() : componentsOf(file.after, file.path);
    const changes: { name: string; status: "added" | "removed" | "modified"; before?: string; after?: string }[] = [];
    for (const [name, code] of after) {
      if (!before.has(name)) changes.push({ name, status: "added", after: code });
      else if (before.get(name) !== code) changes.push({ name, status: "modified", before: before.get(name), after: code });
    }
    for (const [name, code] of before) {
      if (!after.has(name)) changes.push({ name, status: "removed", before: code });
    }
    if (changes.length === 0) return undefined;
    const count = (status: string) => changes.filter((c) => c.status === status).length;
    return {
      summary: (["added", "modified", "removed"] as const).filter(count).map((s) => `${count(s)} ${s}`).join(", "),
      details: [
        { type: "table", columns: ["Component", "Status"], rows: changes.map((c) => [c.name, c.status]) },
        ...changes
          .filter((c) => c.status === "modified")
          .map((c) => ({ type: "collapsible" as const, title: c.name, blocks: [{ type: "compare" as const, before: c.before, after: c.after }] })),
      ],
    };
  },
};
