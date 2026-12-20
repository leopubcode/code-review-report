# code-review-report

![Demo](assets/demo.png)

An interactive dependency graph of what a branch changed, for reviewing it.

- The graph compares where the branch started from `main` with the working tree.
- It highlights the modules that were added, modified or removed, the modules that import them directly or indirectly ("affected"), and imports that were added or removed. Everything else is dimmed.
- Imports of types only are drawn dotted.

Click a module in the HTML page to see what changed in it:

- **Cards for changed declarations.** There is one card for each changed top-level declaration, coloured by kind of change, with the number of lines added and removed.
- **Before and after.** A changed signature is shown in both versions side by side, with the difference highlighted.
- **Interfaces.** Large inline object types are shown as interfaces of their own. Changed ones are open; unchanged ones are collapsed behind a chip.
- **Import chains.** Affected and modified modules show the chains of imports that lead to the changed files.

## Requirements

- Node.js 20.11 or later
- `typescript` 5 or later, installed in the project
- [Graphviz](https://graphviz.org/download/) `dot` on PATH, to render SVG or HTML (on macOS: `brew install graphviz`)
- A git repository

## Example

[`examples/bookshop`](examples/bookshop) is a small app with a branch, `example-bookshop`, that changes it in ways every built-in plugin reports. To see the report for it:

```sh
npm install && npm run build
git switch example-bookshop
cd examples/bookshop && npm run review   # writes review.html
open review.html
```

## Usage

```sh
npx code-review-report -o review.html
```

```
Usage: code-review-report [options] [source-dir...]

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
```

Source directories default to `src`. They're relative to the current directory, which can be a package inside a monorepo.

### From code

```ts
import { buildReport, generateReport, toDot } from "code-review-report";
import { logCalls, sqlSchemaChanges } from "code-review-report/plugins";

const html = generateReport({
  base: "main",
  sources: ["src"],
  format: "html",
  plugins: [sqlSchemaChanges, logCalls()],
});

// Or work with the data: module statuses, edges, per-module summaries and
// one section per plugin.
const report = buildReport({ base: "main", plugins: [sqlSchemaChanges] });
```

## Plugins

Plugins add sections to the HTML page for the changes you care about, such as database schema changes, `console.log` lines or React forms. Each plugin is listed in the sidebar with the number of files it found something in; clicking it lists those files and opens the details for each. Some are built in, and you can write your own:

```sh
npx code-review-report --plugin ./review-plugins.mjs -o review.html
```

See [docs/writing-plugins.md](docs/writing-plugins.md) for the built-in plugins, how to write one and how to use plugins from code.

## How it works

1. **Changed files.** `git diff` against the merge base of the base and `HEAD`, plus untracked files, gives the changed files in the source directories.
2. **Dependency graphs.** [dependency-cruiser](https://github.com/sverweij/dependency-cruiser) builds the dependency graph of the working tree. It does the same for the merge base, after `git archive` extracts the sources, the tsconfig and the files it `extends`, and `package.json` into a temporary directory, with `node_modules` linked in. Your checkout and `.git` aren't touched.
3. **Change summaries.** The TypeScript compiler lists the top-level declarations of each changed script file in both versions, with their inferred types. Comparing the two gives the summaries. Changes to comments and formatting are ignored.
4. **Plugins.** Each plugin analyzes the changed files in the whole repository that match its `include` patterns, with their diffs. A plugin that throws gets the error in its section instead of failing the report.
5. **Output.** The graph is written as Graphviz dot, with the summaries and plugin sections embedded in graph comments. `dot` renders it to SVG. For HTML, dependency-cruiser's page wraps the SVG (hovering a module highlights its edges), and the sidebar (plugins, legend, zoom and shortcuts), the summary panel and dragging of directory clusters are added.

Telling type-only imports apart needs dependency-cruiser's `tsPreCompilationDeps` option. The built-in config sets it. If you use your own config, set it there.

## Development

```sh
npm install
npm test          # the rendering tests are skipped if dot isn't installed
npm run typecheck
npm run build
```

## License

[MIT](LICENSE)
