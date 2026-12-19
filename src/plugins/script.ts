import path from "node:path";
import ts from "typescript";

export const SCRIPT_GLOBS = ["**/*.ts", "**/*.tsx", "**/*.js", "**/*.jsx", "**/*.mjs", "**/*.cjs", "**/*.mts", "**/*.cts"];

export function parseScript(text: string, file: string): ts.SourceFile {
  const kind = { ".tsx": ts.ScriptKind.TSX, ".jsx": ts.ScriptKind.JSX, ".ts": ts.ScriptKind.TS, ".mts": ts.ScriptKind.TS, ".cts": ts.ScriptKind.TS }[path.posix.extname(file)] ?? ts.ScriptKind.JS;
  return ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind);
}

// The text of an expression without whitespace, optional chaining or
// non-null assertions, to match against patterns like "process.env".
export function expressionText(node: ts.Node, source: ts.SourceFile): string {
  return node.getText(source).replace(/\s+/g, "").replace(/\?\./g, ".").replace(/!/g, "");
}

export function lineOf(node: ts.Node, source: ts.SourceFile): number {
  return source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
}
