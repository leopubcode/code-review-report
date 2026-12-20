# code-review-report

![Demo](assets/demo.png)

In the age of AI, you or your team write tons of code with AI. This tool helps reduce the time humans spend on code verification. It renders an interactive, rich graph that gives a human a high-level overview of what the branch does by not only displaying dependency relationships but also extracting semantic changes via an extensible plugin system.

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

## Philosophy

This is just a code review report tool, and it is not meant to overthrow the traditional code review process; it enhances it. It is my opinion that in the age of agentic engineering, everyone should rethink how they approach writing code. My philosophy, and that of many, is that agents now write most code, and humans should be involved in guiding and constraining the agents so they use strong, foundational engineering principles that humans have approved. Without the last part, the process becomes vibe coding instead of agentic engineering.

The human is not simply including kind reminders to follow good practices in the prompts; instead, the workflow is engineered to verify, approve, and reject code that does not meet the criteria. There is, of course, a lot to say about agentic engineering, but the gist is something like:

- The human is the driver, is in charge of design and architecture, and is always aware of the tradeoffs
- The human delegates tasks to AI: research, prototypes, planning, implementation, testing, benchmarks, etc.
- The human judges, corrects, approves or rejects agent output

The human is a subject matter expert (SME). Even SMEs need to fill in gaps in their knowledge due to the ever-changing ecosystem of tools, libraries, platforms, trends, etc. Therefore, the SME relies on AI to research and fill in the gaps in knowledge. This looks like having a specialized set of agents that are enabled to access information in the org, such as tasks and messages in Jira, Asana and GitHub, as well as Slack conversations, meeting transcriptions, and human and AI documentation. This also includes production data, such as access to live metrics, production errors, human error reports, etc. AI agents can be set up to access all of this information and surface it in a conversation with a human to make a plan assisted by AI. The human can delegate all sorts of tasks that would take the human a long time, but by doing so, the human remains in the driver's seat.

The SME continues to write code by hand to learn new technologies, and sets up specific scenarios to gain an understanding of how some tool, technology or platform works at a low level. This does not mean the SME needs to write production code by hand; instead, they use it to learn. For the same reason, an engineering manager, director, VP, or CTO would write the occasional feature even though their roles do not require it. It allows them to stay in the loop on the technical side.

Once the SME has an understanding of the domain, a plan needs to be built. Agents can help the SME brainstorm and analyze problems from all sorts of angles with grilling sessions. Matt Pocock's skills are of great use in this case. During planning, expect to go back and forth between research and planning.

With a plan, it is now possible to design the architecture if the task requires it; maybe the task will only reuse the architecture already established in the project. Here the SME considers alternatives and writes a log of decisions and tradeoffs. This process also consists of creating prototypes, benchmarks, and tests to ensure it is possible to build such a system.

With a system design plan, it should be possible to choose a language, tech stack, dependencies and infrastructure, and to establish a repository with those things. It should also be possible to choose an architecture, such as clean architecture, in a monorepo or multi-repo. Ideally, the org has pre-approved templates that can simply be cloned or scaffolded via tools to generate the initial repository in a deterministic way.

The next task is to create skills for agents that constrain them to follow the engineering principles the SME expects. Ideally, these are pre-existing, but likely every project has a variant that needs to be filled in, so skills might need to be updated to match the project.

The plan is then broken down into small units of work that can be worked on by agents in parallel and verified by humans. Several AI code review agents should be part of your agentic workflow before a human even starts the code verification process, each one evaluating it from a different perspective, such as security, testing, scalability, observability, etc.

Anyway, when a branch is marked as ready for human verification, you use this tool. Since agents are aligned with skills and verification flows, the most pressing feedback should have already been fixed. The human should be coming in as a judge, looking at the big picture to judge whether the approach was valid. If the human is familiar with the codebase, then it should be obvious when AI went ahead and implemented something that is off. It should stand out if it went off-road.

Part of this human verification process also includes reviewing AI outputs such as benchmark reports, stress testing, test coverage, migration plans, multi-branch strategies, screenshots or video UI sessions, etc.

## License

[MIT](LICENSE)
