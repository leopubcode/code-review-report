#!/usr/bin/env node
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { generateReport, type Format, type Plugin } from "./index.js";

const USAGE = `Usage: code-review-report [options] [source-dir...]

Compares the dependency graph of the source directories (default: src) where
HEAD branched from the base with the working tree, and outputs it with changed
modules, the modules they affect and changed imports highlighted. In the HTML
page, clicking a module shows what changed in it.

Options:
  -b, --base <revision>   branch or commit to compare against (default: main)
  -f, --format <format>   html, svg or dot (default: html)
  -o, --output <file>     write to a file instead of stdout
  -p, --tsconfig <file>   tsconfig to use (default: tsconfig.json, if it exists)
  -c, --config <file>     dependency-cruiser config (default: the project's
                          .dependency-cruiser.{js,cjs,mjs,json}, else a built-in one)
      --plugin <module>   load a plugin (a path or package whose default export is a
                          plugin or an array of them); can be repeated
  -h, --help              show this help

Rendering svg or html needs Graphviz's dot on PATH.
`;

const FORMATS: Format[] = ["html", "svg", "dot"];

async function loadPlugins(specs: string[]): Promise<Plugin[]> {
  const require = createRequire(path.join(process.cwd(), "noop.js"));
  const plugins: Plugin[] = [];
  for (const spec of specs) {
    const file = /^\.{0,2}\//.test(spec) || path.isAbsolute(spec) ? path.resolve(spec) : require.resolve(spec);
    const exported = (await import(pathToFileURL(file).href)).default;
    for (const plugin of [exported].flat()) {
      if (typeof plugin?.id !== "string" || typeof plugin.label !== "string" || typeof plugin.analyze !== "function") {
        throw new Error(`${spec}: the default export must be a plugin (or an array of plugins) with id, label and analyze`);
      }
      plugins.push(plugin);
    }
  }
  return plugins;
}

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      base: { type: "string", short: "b" },
      format: { type: "string", short: "f", default: "html" },
      output: { type: "string", short: "o" },
      tsconfig: { type: "string", short: "p" },
      config: { type: "string", short: "c" },
      plugin: { type: "string", multiple: true },
      help: { type: "boolean", short: "h" },
    },
  });
  if (values.help) {
    process.stdout.write(USAGE);
    return;
  }
  const format = values.format as Format;
  if (!FORMATS.includes(format)) throw new Error(`unknown format "${format}"; use ${FORMATS.join(", ")}`);

  const output = generateReport({
    base: values.base,
    sources: positionals.length > 0 ? positionals : undefined,
    tsConfig: values.tsconfig,
    config: values.config,
    plugins: await loadPlugins(values.plugin ?? []),
    format,
  });
  if (values.output) writeFileSync(values.output, output);
  else process.stdout.write(output);
}

main().catch((error) => {
  process.stderr.write(`code-review-report: ${error instanceof Error ? error.message : error}\n`);
  process.exitCode = 1;
});
