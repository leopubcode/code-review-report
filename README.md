# code-review-report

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
```

Source directories default to `src`. They're relative to the current directory, which can be a package inside a monorepo.

### From code

```ts
import { buildReport, generateReport, toDot } from "code-review-report";

const html = generateReport({ base: "main", sources: ["src"], format: "html" });

// Or work with the data: module statuses, edges and per-module summaries.
const report = buildReport({ base: "main" });
```

## Plugins

Plugins add sections to the HTML page, for the changes you care about: database schema changes, `console.log` lines, tracing or metrics calls, API calls, permission changes. Each one gets a button at the top left, with the number of files it found something in. Clicking it lists those files, and opening a file shows the details the plugin reported.

A plugin is a module whose default export is a plugin or an array of them:

```js
// schema.mjs
export default {
  id: "sql-schema",
  label: "DB schema changes",
  // Optional globs. Without them, the plugin sees every changed file in the repository.
  include: ["migrations/**", "**/*.sql"],
  // Called for each changed file; return undefined if there's nothing to report.
  analyze({ path, status, before, after, hunks }) {
    if (!/create table/i.test(after ?? "")) return undefined;
    return {
      summary: "creates a table",
      badge: { text: "new table", tone: "info" }, // optional; tone: info | warn | danger
      details: [{ type: "code", text: after }],
    };
  },
};
```

```sh
npx code-review-report --plugin ./schema.mjs -o review.html
```

`before` and `after` are the file's text at the merge base and in the working tree (missing on the side where the file doesn't exist), and `hunks` lists the removed and added lines with their line numbers. A plugin that throws shows its error in its section.

The details are made of generic blocks, so the page looks the same for every plugin: `text`, `code`, `list`, `keyValue`, `table` (`columns`, `rows`), `compare` (`before`, `after`) and `collapsible` (`title`, `blocks`).

From code, pass `plugins` to `buildReport`. Two helpers are exported: `lineMatcher({ id, label, pattern, include?, sides? })` reports files with added or removed lines matching a regular expression, `sqlSchemaChanges` reports schema statements in `.sql` files, and `reactComponents` lists the React components of changed `.tsx` and `.jsx` files as added, removed or modified. `reactForms({ formComponents })` does the same for the components that are forms: those rendering a `<form>` element or one of the `formComponents` (file paths or module specifiers), and the ones defined in those files.

## How it works

1. **Changed files.** `git diff` against the merge base of the base and `HEAD`, plus untracked files, gives the changed files in the source directories.
2. **Dependency graphs.** [dependency-cruiser](https://github.com/sverweij/dependency-cruiser) builds the dependency graph of the working tree. It does the same for the merge base, after `git archive` extracts the sources, the tsconfig and the files it `extends` into a temporary directory, with `node_modules` linked in. Your checkout and `.git` aren't touched.
3. **Change summaries.** The TypeScript compiler lists the top-level declarations of each changed script file in both versions, with their inferred types. Comparing the two gives the summaries. Changes to comments and formatting are ignored.
4. **Output.** The graph is written as Graphviz dot, with the summaries embedded in a graph comment. `dot` renders it to SVG. For HTML, dependency-cruiser's page wraps the SVG (hovering a module highlights its edges) and the summary panel is added.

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
