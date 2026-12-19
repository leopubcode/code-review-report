// Summarises what changed in a file as a list of its top-level entities
// (functions, classes and their members, variables, types), each shown by its
// signature with inferred types. Only top-level declarations are considered;
// nested functions and classes are ignored. Non-script files are reported as
// changed without detail.

import path from "node:path";
import ts from "typescript";
import type { Change, ChangeDetail, ExtractedInterface, FileStatus, Signature, Summary } from "./types.js";

const SCRIPT_FILE = /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs)$/;
const MAX_TYPE_LENGTH = 80;
const MAX_NAME_LENGTH = 40;
const MAX_LINES = 30;
const MAX_FULL_LENGTH = 4000;
// Inline object types longer than this are shown as separate interfaces.
const EXTRACT_MIN_LENGTH = 50;
const LEGEND = "+ added  - removed  ~ body changed  ± signature changed  ≈ inferred type changed";

const printer = ts.createPrinter({ removeComments: true });

// Types are embedded in signatures between these markers, as the full type and
// a JSON { text, interfaces } version with large object types extracted, so
// signatures can be compared in full but displayed in readable form.
const TYPE_START = "\u0001";
const TYPE_SEPARATOR = "\u0003";
const TYPE_END = "\u0002";
const EMBEDDED_TYPE = new RegExp(`${TYPE_START}([^${TYPE_SEPARATOR}]*)${TYPE_SEPARATOR}([^${TYPE_END}]*)${TYPE_END}`, "g");

// `text` is the declaration with comments and formatting normalised away, used
// to detect body changes; `source` is its source code, for counting lines.
interface Entity {
  kind: string;
  name: string;
  signature: string;
  text: string;
  source: string;
  members?: Map<string, Entity>;
}

// `statements` is the normalised text of top-level code that declares nothing
// (e.g. test suites).
export interface Outline {
  imports: string;
  statements: string;
  entities: Map<string, Entity>;
}

// Returns Map<file, Outline> for the script files among `files` (paths
// relative to projectDir), type-checked with the given tsconfig (relative to
// projectDir) if it exists.
export function outlineFiles(projectDir: string, files: string[], tsConfig?: string): Map<string, Outline> {
  const scripts = files.filter((file) => SCRIPT_FILE.test(file));
  const outlines = new Map<string, Outline>();
  if (scripts.length === 0) return outlines;

  const configPath = tsConfig && path.resolve(projectDir, tsConfig);
  const config =
    configPath && ts.sys.fileExists(configPath)
      ? ts.getParsedCommandLineOfConfigFile(configPath, {}, { ...ts.sys, onUnRecoverableConfigFileDiagnostic: () => {} })
      : undefined;
  const program = ts.createProgram(
    scripts.map((file) => path.join(projectDir, file)),
    { ...(config?.options ?? { allowJs: true, jsx: ts.JsxEmit.Preserve }), noEmit: true, incremental: false },
  );
  const checker = program.getTypeChecker();
  for (const file of scripts) {
    const sourceFile = program.getSourceFile(path.join(projectDir, file));
    if (sourceFile) outlines.set(file, outline(sourceFile, checker, projectDir));
  }
  return outlines;
}

export function summarizeChange(file: string, status: FileStatus, baseOutline?: Outline, headOutline?: Outline): Summary {
  const summary: Summary = { file, status, notes: [], changes: [] };
  if (!SCRIPT_FILE.test(file)) return summary;

  if (status === "modified" && baseOutline?.imports !== headOutline?.imports) {
    summary.notes.push("imports changed");
  }
  if (status === "modified" && baseOutline?.statements !== headOutline?.statements) {
    summary.notes.push("top-level statements changed (not declarations)");
  }
  summary.changes = diffEntities(baseOutline?.entities ?? new Map(), headOutline?.entities ?? new Map());
  if (status === "modified" && summary.changes.length === 0 && summary.notes.length === 0) {
    summary.notes.push("no top-level declarations changed");
  }
  return summary;
}

// Plain-text rendering of a Summary, for tooltips.
export function formatSummary(summary: Summary): string {
  const marker: Record<string, string> = { added: "+", removed: "-", body: "~", signature: "±", "inferred type": "≈" };
  const lines = [`${summary.file} (${summary.status})`, ...summary.notes];
  const changes: string[] = [];
  const add = (change: Change, indent: string) => {
    const signature = (change.after ?? change.before)!.short;
    const lines = ` (+${change.lines.added} -${change.lines.removed} lines)`;
    changes.push(`${indent}${marker[change.detail ?? change.change]} ${signature}${lines}`);
    if (change.detail === "signature" || change.detail === "inferred type") {
      const note = change.before!.short === change.after!.short ? " (differs in the shortened part)" : "";
      changes.push(`${indent}    was: ${change.before!.short}${note}`);
    }
    for (const member of change.members) add(member, `${indent}    `);
  };
  for (const change of summary.changes) add(change, "");
  lines.push(...changes.slice(0, MAX_LINES));
  if (changes.length > MAX_LINES) lines.push(`… ${changes.length - MAX_LINES} more`);
  if (changes.length > 0) lines.push("", LEGEND);
  return lines.join("\n");
}

function diffEntities(before: Map<string, Entity>, after: Map<string, Entity>): Change[] {
  const changes: Change[] = [];
  for (const [name, entity] of after) {
    const old = before.get(name);
    if (!old) {
      changes.push(change("added", undefined, undefined, entity, diffEntities(new Map(), entity.members ?? new Map())));
    } else if (old.text !== entity.text) {
      const detail = old.signature !== entity.signature ? "signature" : "body";
      changes.push(change("modified", detail, old, entity, diffEntities(old.members ?? new Map(), entity.members ?? new Map())));
    } else if (old.signature !== entity.signature) {
      changes.push(change("modified", "inferred type", old, entity, []));
    }
  }
  for (const [name, entity] of before) {
    if (!after.has(name)) {
      changes.push(change("removed", undefined, entity, undefined, diffEntities(entity.members ?? new Map(), new Map())));
    }
  }
  return changes;
}

function change(
  kind: FileStatus,
  detail: ChangeDetail | undefined,
  before: Entity | undefined,
  after: Entity | undefined,
  members: Change[],
): Change {
  const entity = (after ?? before)!;
  return {
    change: kind,
    detail,
    kind: entity.kind,
    name: entity.name,
    lines: lineChanges(before?.source ?? "", after?.source ?? ""),
    before: before && signatureVersions(before.signature),
    after: after && signatureVersions(after.signature),
    members,
  };
}

// Counts lines added and removed between two texts, by their longest common
// subsequence of lines (as a line diff would). An empty text has no lines.
export function lineChanges(before: string, after: string): { added: number; removed: number } {
  const lines = (text: string) => (text ? text.split("\n").map((line) => line.trimEnd()) : []);
  let a = lines(before);
  let b = lines(after);
  while (a.length && b.length && a[0] === b[0]) [a, b] = [a.slice(1), b.slice(1)];
  while (a.length && b.length && a.at(-1) === b.at(-1)) [a, b] = [a.slice(0, -1), b.slice(0, -1)];
  let previous: number[] = new Array(b.length + 1).fill(0);
  for (const lineA of a) {
    const current = [0];
    for (let j = 0; j < b.length; j++) {
      current.push(lineA === b[j] ? previous[j] + 1 : Math.max(previous[j + 1], current[j]));
    }
    previous = current;
  }
  const common = previous[b.length];
  return { added: b.length - common, removed: a.length - common };
}

function signatureVersions(signature: string): Signature {
  const interfaces = new Map<string, string>();
  const display = signature.replace(EMBEDDED_TYPE, (_, _full: string, extracted: string) => {
    const { text, interfaces: extractedInterfaces } = JSON.parse(extracted) as { text: string; interfaces: ExtractedInterface[] };
    for (const { name, text } of extractedInterfaces) interfaces.set(name, shorten(text, MAX_FULL_LENGTH));
    return text;
  });
  return {
    display: shorten(display, MAX_FULL_LENGTH),
    interfaces: [...interfaces].map(([name, text]) => ({ name, text })),
    short: signature.replace(EMBEDDED_TYPE, (_, full: string) => shorten(full, MAX_TYPE_LENGTH)),
  };
}

function outline(sourceFile: ts.SourceFile, checker: ts.TypeChecker, projectDir: string): Outline {
  const describer = new Describer(sourceFile, checker, projectDir);
  const imports: string[] = [];
  const statements: string[] = [];
  const entities = new Map<string, Entity>();
  for (const statement of sourceFile.statements) {
    if (ts.isImportDeclaration(statement) || ts.isImportEqualsDeclaration(statement)) {
      imports.push(describer.text(statement));
      continue;
    }
    const described = [...describer.describe(statement)];
    if (described.length === 0) statements.push(describer.text(statement));
    for (const [name, entity] of described) {
      const overload = entities.get(name);
      entities.set(
        name,
        overload
          ? { ...entity, signature: `${overload.signature} / ${entity.signature}`, text: overload.text + entity.text }
          : entity,
      );
    }
  }
  return { imports: imports.sort().join("\n"), statements: statements.join("\n"), entities };
}

interface PositionedInterface extends ExtractedInterface {
  order: number;
}

class Describer {
  private interfaceNames = new Map<string, string>();
  private usedInterfaceNames = new Set<string>();

  constructor(
    private readonly sourceFile: ts.SourceFile,
    private readonly checker: ts.TypeChecker,
    private readonly projectDir: string,
  ) {}

  // Yields [name, Entity] pairs for a top-level statement.
  *describe(node: ts.Statement): Generator<[string, Entity]> {
    this.beginInterfaceScope();
    const prefix = this.modifiers(node);
    if (ts.isFunctionDeclaration(node)) {
      const name = node.name?.text ?? "default";
      yield [name, this.entity(node, "function", name, `${prefix}function ${name}${this.callSignature(node, name)}`)];
    } else if (ts.isClassDeclaration(node)) {
      const name = node.name?.text ?? "default";
      const heritage = (node.heritageClauses ?? []).map((clause) => ` ${this.source(clause)}`).join("");
      yield [name, { ...this.entity(node, "class", name, `${prefix}class ${name}${this.typeParameters(node)}${heritage}`), members: this.members(node) }];
    } else if (ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node) || ts.isEnumDeclaration(node)) {
      const keyword = ts.isInterfaceDeclaration(node) ? "interface" : ts.isTypeAliasDeclaration(node) ? "type" : "enum";
      const typeParameters = ts.isEnumDeclaration(node) ? "" : this.typeParameters(node);
      yield [node.name.text, this.entity(node, keyword, node.name.text, `${prefix}${keyword} ${node.name.text}${typeParameters}`)];
    } else if (ts.isModuleDeclaration(node)) {
      yield [node.name.text, this.entity(node, "namespace", node.name.text, `${prefix}namespace ${node.name.text}`)];
    } else if (ts.isVariableStatement(node)) {
      const flags = ts.getCombinedNodeFlags(node.declarationList);
      const keyword = flags & ts.NodeFlags.Const ? "const" : flags & ts.NodeFlags.Let ? "let" : "var";
      for (const declaration of node.declarationList.declarations) {
        const name = this.source(declaration.name);
        yield [name, this.entity(node, keyword, name, `${prefix}${keyword} ${name}${this.valueSignature(declaration.name, declaration.initializer, name)}`)];
      }
    } else if (ts.isExportAssignment(node)) {
      yield ["default", this.entity(node, "export", "default", `export default${this.valueSignature(node.expression, node.expression, "default")}`)];
    }
  }

  members(classNode: ts.ClassDeclaration): Map<string, Entity> {
    const members = new Map<string, Entity>();
    for (const member of classNode.members) {
      const name = ts.isConstructorDeclaration(member) ? "constructor" : member.name && this.source(member.name);
      if (!name) continue;
      this.beginInterfaceScope();
      const prefix = this.modifiers(member);
      if (ts.isMethodDeclaration(member) || ts.isConstructorDeclaration(member)) {
        members.set(name, this.entity(member, ts.isConstructorDeclaration(member) ? "constructor" : "method", name, `${prefix}${name}${this.callSignature(member, name)}`));
      } else if (ts.isGetAccessorDeclaration(member) || ts.isSetAccessorDeclaration(member)) {
        const accessor = `${ts.isGetAccessorDeclaration(member) ? "get" : "set"} ${name}`;
        members.set(accessor, this.entity(member, "accessor", accessor, `${prefix}${accessor}${this.callSignature(member, name)}`));
      } else if (ts.isPropertyDeclaration(member)) {
        members.set(name, this.entity(member, "property", name, `${prefix}${name}${this.valueSignature(member.name, member.initializer, name)}`));
      }
    }
    return members;
  }

  entity(node: ts.Node, kind: string, name: string, signature: string): Entity {
    return { kind, name, signature, text: this.text(node), source: node.getText(this.sourceFile) };
  }

  // "(a: A, b?: B): R" for function-like values, ": T" for everything else
  // (nothing for destructuring, whose type is that of the whole value).
  // `owner` names the entity, for naming extracted interfaces.
  valueSignature(nameNode: ts.Node, initializer: ts.Expression | undefined, owner: string): string {
    if (initializer && (ts.isArrowFunction(initializer) || ts.isFunctionExpression(initializer))) {
      return this.callSignature(initializer, owner);
    }
    if (ts.isObjectBindingPattern(nameNode) || ts.isArrayBindingPattern(nameNode)) return "";
    return `: ${this.type(this.checker.getTypeAtLocation(nameNode), `${pascal(owner)}Type`, owner)}`;
  }

  callSignature(node: ts.SignatureDeclaration, owner: string): string {
    const signature = this.checker.getSignatureFromDeclaration(node);
    const symbols = signature?.getParameters() ?? [];
    const parameters = node.parameters.map((parameter, index) => {
      const rest = parameter.dotDotDotToken ? "..." : "";
      const optional = parameter.questionToken || parameter.initializer ? "?" : "";
      const name = shorten(this.source(parameter.name), MAX_NAME_LENGTH);
      const interfaceName = ts.isIdentifier(parameter.name)
        ? `${pascal(owner)}${pascal(parameter.name.text)}`
        : `${pascal(owner)}${index === 0 ? "Props" : `Arg${index + 1}`}`;
      const type = symbols[index] ? this.type(this.checker.getTypeOfSymbol(symbols[index]), interfaceName, owner) : "unknown";
      return `${rest}${name}${optional}: ${type}`;
    });
    const returnType =
      signature && !ts.isConstructorDeclaration(node)
        ? `: ${this.type(signature.getReturnType(), `${pascal(owner)}Result`, owner)}`
        : "";
    return `${this.typeParameters(node)}(${parameters.join(", ")})${returnType}`;
  }

  typeParameters(node: { typeParameters?: ts.NodeArray<ts.TypeParameterDeclaration> }): string {
    return node.typeParameters ? `<${node.typeParameters.map((p) => this.source(p)).join(", ")}>` : "";
  }

  modifiers(node: ts.Node): string {
    const modifiers = ts.canHaveModifiers(node) ? (ts.getModifiers(node) ?? []) : [];
    return modifiers.map((modifier) => `${modifier.getText(this.sourceFile)} `).join("");
  }

  // Union members are sorted because the checker orders them by internal type
  // id, which differs between the base and head programs. `name` is the name
  // to give the type if it's a large object type, and `owner` the entity's.
  type(type: ts.Type, name: string, owner: string): string {
    const node = this.checker.typeToTypeNode(type, undefined, ts.NodeBuilderFlags.NoTruncation);
    if (!node) {
      const text = this.relative(this.checker.typeToString(type));
      return `${TYPE_START}${text}${TYPE_SEPARATOR}${JSON.stringify({ text, interfaces: [] })}${TYPE_END}`;
    }
    const sorted = sortUnions(node, (n) => this.print(n));
    const interfaces: PositionedInterface[] = [];
    const text = this.relative(this.print(this.extractInterfaces(sorted, name, owner, interfaces)));
    const extracted = interfaces.sort((a, b) => a.order - b.order).map(({ name, text }) => ({ name, text }));
    return `${TYPE_START}${this.relative(this.print(sorted))}${TYPE_SEPARATOR}${JSON.stringify({ text, interfaces: extracted })}${TYPE_END}`;
  }

  // Interface names are unique per entity, and identical object types share one.
  beginInterfaceScope(): void {
    this.interfaceNames = new Map();
    this.usedInterfaceNames = new Set();
  }

  // Replaces object types longer than EXTRACT_MIN_LENGTH in `node` (innermost
  // first) with references to interfaces, which are pushed to `interfaces`
  // with their position in the type, so they can be listed outermost first.
  // A nested object type is named after the entity and its property
  // ("MeRouterOutput"), or if that's taken, after its parent interface and
  // property ("MeRouterBillsOutput").
  extractInterfaces(node: ts.TypeNode, name: string, owner: string, interfaces: PositionedInterface[]): ts.Node {
    let position = 0;
    const visit = (child: ts.Node, names: string[]): ts.Node => {
      const order = position++;
      if (ts.isTypeLiteralNode(child)) {
        const parentName = this.peekInterfaceName(names);
        const members = child.members.map((member) => {
          if (!ts.isPropertySignature(member) || !member.type) return member;
          const property = pascal("text" in member.name ? member.name.text : this.print(member.name));
          const type = visit(member.type, [`${pascal(owner)}${property}`, `${parentName}${property}`]) as ts.TypeNode;
          return ts.factory.updatePropertySignature(member, member.modifiers, member.name, member.questionToken, type);
        });
        const literal = ts.factory.updateTypeLiteralNode(child, ts.factory.createNodeArray(members));
        const text = this.print(literal);
        if (text.length <= EXTRACT_MIN_LENGTH) return literal;
        let interfaceName = this.interfaceNames.get(text);
        if (!interfaceName) {
          interfaceName = this.uniqueInterfaceName(names);
          this.interfaceNames.set(text, interfaceName);
          ts.setEmitFlags(literal, ts.EmitFlags.None);
          const body = printer.printNode(ts.EmitHint.Unspecified, literal, this.sourceFile);
          interfaces.push({ order, name: interfaceName, text: this.relative(`interface ${interfaceName} ${body}`) });
        }
        return ts.factory.createTypeReferenceNode(interfaceName);
      }
      if (ts.isArrayTypeNode(child)) {
        const elementType = visit(child.elementType, names.map((n) => `${n}Item`)) as ts.TypeNode;
        return ts.factory.updateArrayTypeNode(child, elementType);
      }
      return ts.visitEachChild(child, (grandchild) => visit(grandchild, names), undefined);
    };
    return visit(node, [name]);
  }

  // The first of the candidate names that's free, else the last one numbered.
  peekInterfaceName(names: string[]): string {
    const free = names.find((name) => !this.usedInterfaceNames.has(name));
    if (free) return free;
    const last = names.at(-1)!;
    let i = 2;
    while (this.usedInterfaceNames.has(`${last}${i}`)) i++;
    return `${last}${i}`;
  }

  uniqueInterfaceName(names: string[]): string {
    const name = this.peekInterfaceName(names);
    this.usedInterfaceNames.add(name);
    return name;
  }

  relative(text: string): string {
    return text.replaceAll(`${this.projectDir}/`, "");
  }

  print(node: ts.Node): string {
    return printer.printNode(ts.EmitHint.Unspecified, node, this.sourceFile).replace(/\s+/g, " ");
  }

  source(node: ts.Node): string {
    return node.getText(this.sourceFile).replace(/\s+/g, " ");
  }

  text(node: ts.Node): string {
    return printer.printNode(ts.EmitHint.Unspecified, node, this.sourceFile);
  }
}

const LAST_IN_UNION = new Set(["null", "undefined"]);

function sortUnions(node: ts.TypeNode, print: (node: ts.Node) => string): ts.TypeNode {
  const visit = (child: ts.Node): ts.Node => {
    const visited = ts.visitEachChild(child, visit, undefined);
    if (!ts.isUnionTypeNode(visited)) return visited;
    const rank = (type: ts.Node) => (LAST_IN_UNION.has(print(type)) ? 1 : 0);
    const types = [...visited.types].sort((a, b) => rank(a) - rank(b) || print(a).localeCompare(print(b)));
    return ts.factory.updateUnionTypeNode(visited, ts.factory.createNodeArray(types));
  };
  return visit(node) as ts.TypeNode;
}

// "billStatus" -> "BillStatus", "line_items" -> "LineItems".
function pascal(name: string): string {
  return name
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((word) => word[0].toUpperCase() + word.slice(1))
    .join("");
}

function shorten(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}
