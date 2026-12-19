import ts from "typescript";
import type { Block, Finding } from "../types.js";

export interface Component {
  // The source printed without comments and with whitespace collapsed, so
  // that only real changes differ.
  code: string;
  node: ts.Node;
  source: ts.SourceFile;
}

export interface ComponentChange {
  name: string;
  status: "added" | "removed" | "modified";
  before?: Component;
  after?: Component;
}

// The top-level React components of a file by name. A component is a
// capitalized function, arrow function (possibly wrapped in memo, forwardRef
// or similar) or class that renders JSX, or a class extending Component or
// PureComponent.
export function componentsOf(text: string | undefined, file: string): Map<string, Component> {
  const components = new Map<string, Component>();
  if (text === undefined) return components;
  const kind = file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.JSX;
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind);
  const printer = ts.createPrinter({ removeComments: true });
  const add = (name: ts.Identifier | undefined, node: ts.Node) => {
    if (name && /^[A-Z]/.test(name.text)) {
      components.set(name.text, { code: printer.printNode(ts.EmitHint.Unspecified, node, source).replace(/\s+/g, " "), node, source });
    }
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

// Added and modified components in the order of the after version, then the
// removed ones.
export function diffComponents(before: Map<string, Component>, after: Map<string, Component>): ComponentChange[] {
  const changes: ComponentChange[] = [];
  for (const [name, component] of after) {
    const old = before.get(name);
    if (!old) changes.push({ name, status: "added", after: component });
    else if (old.code !== component.code) changes.push({ name, status: "modified", before: old, after: component });
  }
  for (const [name, component] of before) {
    if (!after.has(name)) changes.push({ name, status: "removed", before: component });
  }
  return changes;
}

// A table of the changes, with an optional extra column, and the before and
// after code of the modified ones.
export function changesFinding(changes: ComponentChange[], extra?: { column: string; value(change: ComponentChange): string }): Finding {
  const count = (status: string) => changes.filter((c) => c.status === status).length;
  const modified: Block[] = changes
    .filter((c) => c.status === "modified")
    .map((c) => ({ type: "collapsible", title: c.name, blocks: [{ type: "compare", before: c.before!.code, after: c.after!.code }] }));
  return {
    summary: (["added", "modified", "removed"] as const).filter(count).map((s) => `${count(s)} ${s}`).join(", "),
    details: [
      {
        type: "table",
        columns: ["Component", "Status", ...(extra ? [extra.column] : [])],
        rows: changes.map((c) => [c.name, c.status, ...(extra ? [extra.value(c)] : [])]),
      },
      ...modified,
    ],
  };
}
