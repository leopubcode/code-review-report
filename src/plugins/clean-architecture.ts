import ts from "typescript";
import type { Block, Plugin } from "../types.js";
import { globToRegExp } from "../plugin.js";
import { SCRIPT_GLOBS, parseScript } from "./script.js";

export interface LayerConfig {
  // Declarations whose names end with one of these belong to the layer:
  // "Repository" matches UserRepository and IUserRepository.
  suffixes?: string[];
  // Globs of the files whose declarations belong to the layer.
  paths?: string[];
}

export interface CleanArchitectureOptions {
  // The kinds of module to look for, by name. They're added to the defaults
  // (repository, model, service and factory) and replace the default of the
  // same name; `false` removes a default.
  layers?: Record<string, LayerConfig | false>;
  // Globs of the files to scan. Default: every script file.
  include?: string[];
  // The section's title and id, to tell several instances apart.
  label?: string;
  id?: string;
}

export const DEFAULT_LAYERS: Record<string, Required<LayerConfig>> = {
  repository: {
    suffixes: ["Repository"],
    paths: ["**/repositories/**", "**/repository/**", "**/*.repository.*", "**/*Repository.*"],
  },
  model: {
    suffixes: ["Model", "Entity"],
    paths: ["**/models/**", "**/model/**", "**/entities/**", "**/entity/**", "**/*.model.*", "**/*.entity.*", "**/*Model.*", "**/*Entity.*"],
  },
  service: {
    suffixes: ["Service"],
    paths: ["**/services/**", "**/service/**", "**/*.service.*", "**/*Service.*"],
  },
  factory: {
    suffixes: ["Factory"],
    paths: ["**/factories/**", "**/factory/**", "**/*.factory.*", "**/*Factory.*"],
  },
};

interface Declaration {
  name: string;
  kind: string;
  // The source printed without comments and with whitespace collapsed, so
  // that only real changes differ.
  code: string;
}

interface Layer {
  name: string;
  suffixes: string[];
  paths: { glob: string; pattern: RegExp }[];
}

function declarationsOf(text: string | undefined, file: string): Map<string, Declaration> {
  const declarations = new Map<string, Declaration>();
  if (text === undefined) return declarations;
  const source = parseScript(text, file);
  const printer = ts.createPrinter({ removeComments: true });
  const add = (name: ts.Node | undefined, kind: string, node: ts.Node) => {
    if (!name || !ts.isIdentifier(name)) return;
    const code = printer.printNode(ts.EmitHint.Unspecified, node, source).replace(/\s+/g, " ");
    const existing = declarations.get(name.text);
    // Overloads and merged declarations are one declaration.
    declarations.set(name.text, { name: name.text, kind: existing?.kind ?? kind, code: existing ? `${existing.code} ${code}` : code });
  };
  for (const statement of source.statements) {
    if (ts.isClassDeclaration(statement)) add(statement.name, "class", statement);
    else if (ts.isInterfaceDeclaration(statement)) add(statement.name, "interface", statement);
    else if (ts.isTypeAliasDeclaration(statement)) add(statement.name, "type", statement);
    else if (ts.isEnumDeclaration(statement)) add(statement.name, "enum", statement);
    else if (ts.isFunctionDeclaration(statement)) add(statement.name, "function", statement);
    else if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) add(declaration.name, "const", declaration);
    }
  }
  return declarations;
}

// Lists the clean architecture modules that changed files add, modify or
// remove: repositories, models (and entities), services and factories, plus
// any layers you define. A declaration belongs to a layer by its name's
// suffix (UserRepository), or else by its file's path (src/services/).
export function cleanArchitecture(options: CleanArchitectureOptions = {}): Plugin {
  const layers: Layer[] = Object.entries({ ...DEFAULT_LAYERS, ...options.layers })
    .filter((entry): entry is [string, LayerConfig] => entry[1] !== false)
    .map(([name, config]) => ({
      name,
      suffixes: config.suffixes ?? [],
      paths: (config.paths ?? []).map((glob) => ({ glob, pattern: globToRegExp(glob) })),
    }));

  // The layer of a declaration, and why.
  const classify = (name: string, file: string): { layer: string; reason: string } | undefined => {
    for (const layer of layers) {
      const suffix = layer.suffixes.find((s) => name.endsWith(s));
      if (suffix) return { layer: layer.name, reason: `name ends with ${suffix}` };
    }
    for (const layer of layers) {
      const path = layer.paths.find((p) => p.pattern.test(file));
      if (path) return { layer: layer.name, reason: `path matches ${path.glob}` };
    }
    return undefined;
  };

  return {
    id: options.id ?? "clean-architecture",
    label: options.label ?? "Clean architecture",
    include: options.include ?? SCRIPT_GLOBS,
    analyze(file) {
      const before = declarationsOf(file.before, file.path);
      const after = declarationsOf(file.after, file.path);
      const changes: { status: "added" | "removed" | "modified"; declaration: Declaration; before?: Declaration }[] = [];
      for (const [name, declaration] of after) {
        const old = before.get(name);
        if (!old) changes.push({ status: "added", declaration });
        else if (old.code !== declaration.code) changes.push({ status: "modified", declaration, before: old });
      }
      for (const [name, declaration] of before) {
        if (!after.has(name)) changes.push({ status: "removed", declaration });
      }
      const found = changes.flatMap((change) => {
        const layer = classify(change.declaration.name, file.path);
        return layer ? [{ ...change, ...layer }] : [];
      });
      if (found.length === 0) return undefined;

      const summary = layers
        .map((layer) => {
          const own = found.filter((f) => f.layer === layer.name);
          const parts = (["added", "modified", "removed"] as const).map((status) => [status, own.filter((f) => f.status === status).length] as const).filter(([, n]) => n);
          return own.length > 0 ? `${layer.name}: ${parts.map(([status, n]) => `${n} ${status}`).join(", ")}` : undefined;
        })
        .filter(Boolean)
        .join("; ");
      const details: Block[] = [
        {
          type: "table",
          columns: ["Layer", "Name", "Kind", "Status", "Detected by"],
          rows: found.map((f) => [f.layer, f.declaration.name, f.declaration.kind, f.status, f.reason]),
        },
        ...found
          .filter((f) => f.status === "modified")
          .map((f): Block => ({ type: "collapsible", title: `${f.declaration.name} (${f.layer})`, blocks: [{ type: "compare", before: f.before!.code, after: f.declaration.code }] })),
      ];
      return { summary, details };
    },
  };
}
