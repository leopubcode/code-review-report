# Writing plugins

A plugin adds a section to the HTML report: a row in the sidebar with a count, a list of the changed files the plugin found something in, and details for each file when it's opened. This page is for whoever writes one, human or agent.

## Built-in plugins

These are exported from `code-review-report/plugins`; to use them from the command line, re-export them from a plugin module (see below).

| Export | Reports |
| --- | --- |
| `lineMatcher({ id, label, pattern, include?, sides? })` | Files with added or removed lines (`sides`: `"added"`, `"removed"`; default both) matching a regular expression, e.g. `console.log`, a tracing call or a metric |
| `sqlSchemaChanges` | Schema statements (create, drop, alter, truncate) in changed `.sql` files; drops are badged as destructive |
| `cleanArchitecture({ layers?, include?, label?, id? })` | Clean architecture modules that changed script files add, modify or remove: repositories, models (and entities), services and factories by default, each declaration (class, interface, type, function, const) with its layer, kind and status, and why it was detected. A declaration belongs to a layer by its name's suffix (`UserRepository`, `OrderFactory`; `Model`/`Entity` for models), or else by its file's path (`**/repositories/**`, `**/*.service.*`, `**/factories/**` and so on). `layers` adds your own (`{ usecase: { suffixes: ["UseCase"], paths: ["**/use-cases/**"] } }`), replaces a default of the same name, or removes one with `false`. A declaration counts as modified when its code changes, not its comments or formatting |
| `trpcClient({ clients?, routers?, server?, includeUnchanged?, include?, label?, id? })` | The tRPC operations that changed client files start or stop consuming, with the file and router that define each. Finds the React hooks (`trpc.user.get.useQuery()`, `useMutation`, `useSuspenseQuery`, `useInfiniteQuery`, `useSubscription`), the TanStack React Query integration (`useQuery(trpc.user.get.queryOptions())`, `mutationOptions`, `infiniteQueryOptions`, `subscriptionOptions`, `queryKey`, `queryFilter`), the utils (`utils.user.get.invalidate()`, `fetch`, `prefetch`, `setData` and so on, including `trpc.useUtils()`) and the vanilla client (`client.user.get.query()`, `mutate`, `subscribe`). The origin is found by following the routers mounted in one another (`user: userRouter`) from the root routers, so the operation is listed by its full path; one the server doesn't define is shown as "not found" and the file gets a badge. `clients` (default `trpc`, `api`, `client`, `trpcClient`, `utils`, and those on any object like `ctx.trpc`) says which objects count for everything but the hooks, which, like the `queryOptions()` family, count on any object. `server` limits which files are searched for routers, `routers` is as for `trpcServer`, and `includeUnchanged` also lists the operations a changed file keeps consuming |
| `trpcServer({ routers?, include?, label?, id? })` | Changes to the operations of tRPC routers in changed script files: queries, mutations and subscriptions that are added, removed, modified or renamed, with their router, path (`posts.list` for a router nested in another) and type. A modified operation lists what changed (its procedure and middleware, `input`, `output` or handler) and has a before/after view. An operation that disappeared while one with identical code appeared in the same file is a rename. A file with a removed or renamed operation gets a "breaking" badge, since clients call operations by name. Routers are the calls `router({...})`, `*.router({...})` and `createTRPCRouter({...})`; `routers` replaces those patterns. Routers and procedures mounted by name (`admin: adminRouter`) are listed as `reference` |
| `envVariables({ objects?, functions?, include?, label?, id? })` | Environment variables that changed script files start or stop referencing, by name, with the expression and line. Finds `process.env.NAME`, `process.env["NAME"]`, `const { NAME } = process.env`, `import.meta.env.NAME`, `Bun.env.NAME` and `Deno.env.get("NAME")`. `objects` (default `["process.env", "import.meta.env", "Bun.env"]`) and `functions` (default `["Deno.env.get"]`, e.g. add your own `getEnv`) are patterns where `*` stands for any name or dotted path. A name only known at runtime is shown as `(dynamic)` with its expression |
| `packageChanges({ include?, label?, id? })` | Changes to `dependencies`, `devDependencies`, `peerDependencies`, `optionalDependencies` and `scripts` in changed `package.json` files (by default all of them in the project, so monorepo packages too), each as added, removed or updated with the versions or commands before and after. Other changes, like a version bump, aren't listed; a file that isn't valid JSON is flagged |
| `analyticsEvents({ calls?, include?, label?, id? })` | Analytics events (Mixpanel, Segment and the like) tracked by changed script files, as added, modified or removed, named by the call's arguments. `calls` (default `["*.track", "*.identify"]`) are callee patterns, where `*` stands for any name or dotted path; an entry can be `{ pattern, arg }` to say which argument holds the event name (default the first). A string is the name as written, an object such as Segment's `track({ event: "..." })` is named by its `event` or `name` property, and anything else (a constant, a user id) is shown as source text. Calls are parsed, so multi-line calls work, and a call whose properties changed is one modified event with before/after code |
| `logCalls({ loggers?, include?, label?, id? })` | Log calls added or removed by the change. `loggers` (default `["console.log"]`) lists callees to look for; `*` stands for any name or dotted path, so `"*.log"` matches `logger.log` and `this.app.logger.log`, and `"console.*"` matches every console method. Matching is on the text of each changed line, so calls in comments and strings count |
| `todos({ labels?, include? })` | TODO comments added or removed by the change. `labels` (default `["TODO"]`) replaces the default, so use e.g. `["TODO", "FIXME", "HACK", "@todo"]` for custom ones; a label matches as a whole word, case-sensitively |
| `reactComponents` | React components of changed `.tsx` and `.jsx` files, added, removed or modified |
| `reactForms({ formComponents? })` | The same for components that are forms: those rendering a `<form>` element or one of the `formComponents` (file paths or module specifiers), and the ones defined in those files |

### Examples

Each plugin is imported from `code-review-report/plugins`. Where a snippet has two `export default` lines, they're alternatives: use one. A module's default export is what `--plugin` loads. Declare one plugin by exporting it, or several by exporting an array; every plugin in the array needs a distinct `id`, so give extra instances of the same plugin their own `id` and `label`.

**`analyticsEvents`**: the events tracked with Mixpanel, Segment and the like.

```js
import { analyticsEvents } from "code-review-report/plugins";

// *.track() and *.identify()
export default analyticsEvents();

// Custom calls; `arg` is the argument that names the event (0 is the first)
export default analyticsEvents({
  calls: ["*.track", "*.identify", { pattern: "*.page", arg: 1 }, "trackEvent"],
  include: ["src/**"],
  label: "Analytics",
});
```

**`cleanArchitecture`**: the repositories, models, services and factories added, modified or removed.

```js
import { cleanArchitecture } from "code-review-report/plugins";

// repository, model (and entity), service and factory
export default cleanArchitecture();

// Add a layer of your own, replace a default's rules, or drop one
export default cleanArchitecture({
  layers: {
    usecase: { suffixes: ["UseCase"], paths: ["**/use-cases/**"] },
    service: { suffixes: ["Service", "Manager"], paths: ["src/application/**"] },
    model: false,
  },
  include: ["src/**"],
});
```

**`trpcServer`**: the operations of tRPC routers added, modified, renamed or removed.

```js
import { trpcServer } from "code-review-report/plugins";

// router({...}), t.router({...}) and createTRPCRouter({...})
export default trpcServer();

// Your own router factory, in the server code only
export default trpcServer({ routers: ["router", "*.router", "createTRPCRouter", "makeRouter"], include: ["src/server/**"] });
```

**`trpcClient`**: the tRPC operations that front-end files consume, and where they're defined.

```js
import { trpcClient } from "code-review-report/plugins";

// trpc.*, api.*, client.* and utils.* calls, and the React hooks on any object
export default trpcClient();

// Your own client name, searching the routers in the server code only, and
// listing what a changed file consumes even if it didn't change
export default trpcClient({ clients: ["trpc", "*.api", "tr"], server: ["src/server/**"], includeUnchanged: true, include: ["src/web/**"] });
```

**`envVariables`**: the environment variables a file starts or stops referencing.

```js
import { envVariables } from "code-review-report/plugins";

// process.env, import.meta.env, Bun.env and Deno.env.get()
export default envVariables();

// Also your own accessors
export default envVariables({
  objects: ["process.env", "import.meta.env", "*.env"],
  functions: ["Deno.env.get", "getEnv", "config.requireEnv"],
  include: ["src/**", "scripts/**"],
});
```

**`logCalls`**: the log calls added or removed.

```js
import { logCalls } from "code-review-report/plugins";

// console.log()
export default logCalls();

// Any logger, whatever the object is called
export default logCalls({ loggers: ["console.*", "*.log", "logger.warn", "debug"], include: ["src/**"], label: "Logging" });
```

**`lineMatcher`**: any pattern in added or removed lines, for checks that don't need their own plugin.

```js
import { lineMatcher } from "code-review-report/plugins";

export default [
  lineMatcher({ id: "debugger", label: "debugger statements", pattern: /\bdebugger\b/ }),
  // Only added lines, and only in some files
  lineMatcher({ id: "sleep", label: "New sleeps", pattern: /\bsetTimeout\(/, sides: ["added"], include: ["src/**"] }),
];
```

**`packageChanges`**: the dependencies and scripts changed in `package.json` files.

```js
import { packageChanges } from "code-review-report/plugins";

// Every package.json in the project
export default packageChanges();

// Only the root and the workspace packages
export default packageChanges({ include: ["package.json", "packages/*/package.json"], label: "Dependencies" });
```

**`todos`**: TODO comments added or removed.

```js
import { todos } from "code-review-report/plugins";

// TODO
export default todos();

// Custom labels replace the default, so keep "TODO" in the list if you want it
export default todos({ labels: ["TODO", "FIXME", "HACK", "@todo"], include: ["src/**"] });
```

**Several at once**:

```js
// review-plugins.mjs
import { analyticsEvents, cleanArchitecture, envVariables, lineMatcher, logCalls, packageChanges, reactForms, sqlSchemaChanges, todos, trpcClient, trpcServer } from "code-review-report/plugins";

export default [
  sqlSchemaChanges,
  todos({ labels: ["TODO", "FIXME"] }),
  analyticsEvents(),
  cleanArchitecture(),
  packageChanges(),
  trpcServer(),
  trpcClient(),
  envVariables(),
  logCalls({ loggers: ["console.*", "*.logger.*"] }),
  reactForms({ formComponents: ["src/ui/Form.tsx"] }),
  lineMatcher({ id: "console", label: "console.log", pattern: /console\.log/, include: ["src/**"] }),
];
```

## Using plugins from code

Pass them to `buildReport` or `generateReport`; each plugin's result is in `report.sections`:

```ts
import { buildReport, generateReport } from "code-review-report";
import { sqlSchemaChanges } from "code-review-report/plugins";

const html = generateReport({ plugins: [sqlSchemaChanges] });
const { sections } = buildReport({ plugins: [sqlSchemaChanges] });
```

## The contract

A plugin is a plain object (the types are in [`src/types.ts`](../src/types.ts)):

```ts
interface Plugin {
  id: string;            // unique, e.g. "sql-schema"
  label: string;         // the sidebar entry and panel title, e.g. "DB schema changes"
  include?: string[];    // globs relative to the project; default: every changed file
  analyze(file: FileChange, context: PluginContext): Finding | undefined;
}
```

- `analyze` is called once for each changed file that matches `include`. Without `include`, that's every changed file in the repository, not only the source directories. Set `include` whenever the plugin only makes sense for some files, so it isn't called on the rest.
- Return `undefined` when the file has nothing to report. Only files with a finding are listed.
- `analyze` is synchronous and must not touch the file system or network. It gets what it needs in `file`, and for the rest of the project in `context`: `context.files()` lists the project's tracked and untracked (not ignored) files, and `context.read(path)` returns a file's text in the working tree, or `undefined` if it doesn't exist or isn't text. Use it to look at files that didn't change, such as the server file that defines an operation a changed client file calls. If it throws, the section shows the error and the rest of the report is unaffected.

### Input: `FileChange`

| Field | Meaning |
| --- | --- |
| `path` | Path relative to the project, with `/` separators |
| `status` | `"added"`, `"removed"` or `"modified"` |
| `before` | Text at the merge base; missing for an added file |
| `after` | Text in the working tree; missing for a removed file |
| `hunks` | `{ removed: Line[], added: Line[] }[]`, with `Line = { number, text }`. Removed line numbers refer to `before`, added ones to `after`. |

Binary files have no `before`, `after` or `hunks`. For line-level checks, use `hunks`, so that only changed lines are looked at. For structural checks (parsing, comparing declarations), compare `before` and `after`.

### Output: `Finding`

```ts
interface Finding {
  summary: string;                                          // one line shown in the file list
  badge?: { text: string; tone?: "info" | "warn" | "danger" };
  details: Block[];                                         // shown when the file is opened
}
```

Return data only, never HTML or script. The panel renders these blocks, so every plugin looks the same:

| Block | Fields |
| --- | --- |
| `text` | `text` |
| `code` | `text` |
| `list` | `items: string[]` |
| `keyValue` | `items: { key, value }[]` |
| `table` | `columns: string[]`, `rows: string[][]` |
| `compare` | `before?`, `after?`: two columns with the differing part highlighted |
| `collapsible` | `title`, `blocks: Block[]`, `open?` |

## A brief example

```js
// review-plugins.mjs
export default {
  id: "todos",
  label: "New TODOs",
  include: ["src/**"],
  analyze({ hunks }) {
    const rows = hunks
      .flatMap((hunk) => hunk.added)
      .filter((line) => /\bTODO\b/.test(line.text))
      .map((line) => [String(line.number), line.text.trim()]);
    if (rows.length === 0) return undefined;
    return {
      summary: `${rows.length} added`,
      badge: { text: "todo", tone: "warn" },
      details: [{ type: "table", columns: ["Line", "Code"], rows }],
    };
  },
};
```

```sh
npx code-review-report --plugin ./review-plugins.mjs -o review.html
```

The module's default export is a plugin or an array of plugins. A plugin that takes options is a function returning a plugin, which the module calls in its default export: `export default reactForms({ formComponents: [...] })`.

Plugins that ship with this package are imported from `code-review-report/plugins`, so a plugin module can re-export or combine them. To look for a simple pattern in changed lines, such as `console.log` or a tracing call, there's no need for a new plugin: `lineMatcher({ id, label, pattern, include? })` makes one.

## Examples in this repository

- [`src/plugin.ts`](../src/plugin.ts): `lineMatcher`, a plugin for a pattern in added or removed lines, and how plugins are run.
- [`src/plugins/sql-schema.ts`](../src/plugins/sql-schema.ts): schema changes in `.sql` files, with a badge for destructive ones.
- [`src/plugins/react-components.ts`](../src/plugins/react-components.ts): React components added, removed or modified, with before/after code; it parses `before` and `after` with TypeScript.
- [`src/plugins/react-forms.ts`](../src/plugins/react-forms.ts): React forms, a plugin with options (a function returning a plugin).
- [`src/plugins/react.ts`](../src/plugins/react.ts): the component detection those two share.

## Testing

Plugins are tested against a real git repository built in a temporary directory; see [`test/plugin.test.ts`](../test/plugin.test.ts) and `fixtureRepo` in [`test/helpers.ts`](../test/helpers.ts). `buildReport({ cwd, plugins: [plugin] }).sections` has each plugin's result. To check how it looks in the page, run the CLI with `--plugin` on a branch that changes the files.
