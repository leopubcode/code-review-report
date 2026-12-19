#!/usr/bin/env node
import { writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { generateReport, type Format } from "./index.js";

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
  -h, --help              show this help

Rendering svg or html needs Graphviz's dot on PATH.
`;

const FORMATS: Format[] = ["html", "svg", "dot"];

function main(): void {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      base: { type: "string", short: "b" },
      format: { type: "string", short: "f", default: "html" },
      output: { type: "string", short: "o" },
      tsconfig: { type: "string", short: "p" },
      config: { type: "string", short: "c" },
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
    format,
  });
  if (values.output) writeFileSync(values.output, output);
  else process.stdout.write(output);
}

try {
  main();
} catch (error) {
  process.stderr.write(`code-review-report: ${error instanceof Error ? error.message : error}\n`);
  process.exitCode = 1;
}
