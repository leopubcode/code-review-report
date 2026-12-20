import { JSDOM } from "jsdom";
import { TextDecoder } from "node:util";
import { describe, expect, it } from "vitest";
import { addSidebar } from "../src/sidebar.js";
import { addSummaryPanel, buildReport, globToRegExp, toDot, type Plugin } from "../src/index.js";
import { analyticsEvents, cleanArchitecture, envVariables, lineMatcher, logCalls, packageChanges, reactComponents, reactForms, sqlSchemaChanges, todos, trpcClient, trpcServer } from "../src/plugins/index.js";
import { TSCONFIG, fixtureRepo } from "./helpers.js";

const BASE = {
  "tsconfig.json": TSCONFIG,
  "src/app.ts": "export const a = 1;\nconsole.log('x');\n",
  "migrations/001.sql": "CREATE TABLE users (id int);\n",
  "docs/notes.md": "# notes\n",
};
const HEAD = {
  "src/app.ts": "export const a = 2;\nconsole.log('y');\nconsole.log('z');\n",
  "migrations/002.sql": "-- add orders\nCREATE TABLE orders (id int);\nALTER TABLE users ADD COLUMN age int;\nDROP TABLE legacy;\n",
};
const WORKING = { "docs/notes.md": "# notes\nconsole.log('doc')\n", "src/new.ts": "console.log(1);\n" };

describe("globToRegExp", () => {
  it("matches *, ** and directories", () => {
    expect(globToRegExp("**/*.sql").test("migrations/a.sql")).toBe(true);
    expect(globToRegExp("**/*.sql").test("a.sql")).toBe(true);
    expect(globToRegExp("*.sql").test("migrations/a.sql")).toBe(false);
    expect(globToRegExp("migrations/").test("migrations/x/a.sql")).toBe(true);
    expect(globToRegExp("src/*.ts").test("src/a.tsx")).toBe(false);
  });
});

describe("plugins", () => {
  const consoleLog = lineMatcher({ id: "console", label: "console.log", pattern: /console\.log/ });

  it("scans every changed file by default and only the included ones otherwise", () => {
    const dir = fixtureRepo(BASE, HEAD, WORKING);
    const everywhere = buildReport({ cwd: dir, plugins: [consoleLog] }).sections[0];
    expect(everywhere.files.map((f) => f.file)).toEqual(["docs/notes.md", "src/app.ts", "src/new.ts"]);

    const onlySrc = buildReport({ cwd: dir, plugins: [{ ...consoleLog, include: ["src/**"] }] }).sections[0];
    expect(onlySrc.files.map((f) => f.file)).toEqual(["src/app.ts", "src/new.ts"]);
    const app = onlySrc.files[0].finding;
    expect(app.summary).toBe("2 added, 1 removed");
    expect(app.details).toEqual([
      { type: "table", columns: ["", "Line", "Code"], rows: [["+", "2", "console.log('y');"], ["+", "3", "console.log('z');"], ["−", "2", "console.log('x');"]] },
    ]);
    expect(onlySrc.files[1].finding.summary).toBe("1 added");
  });

  it("reports schema changes in sql files", () => {
    const dir = fixtureRepo(BASE, HEAD, WORKING);
    const [section] = buildReport({ cwd: dir, plugins: [sqlSchemaChanges] }).sections;
    expect(section.files.map((f) => f.file)).toEqual(["migrations/002.sql"]);
    const { summary, badge, details } = section.files[0].finding;
    expect(summary).toBe("CREATE TABLE orders; ALTER TABLE ADD COLUMN users.age; DROP TABLE legacy");
    expect(badge).toEqual({ text: "destructive", tone: "danger" });
    expect(details[0]).toMatchObject({ type: "table", rows: [["CREATE TABLE", "orders", expect.any(String)], expect.anything(), expect.anything()] });
  });

  it("reports a failing plugin in its section", () => {
    const dir = fixtureRepo(BASE, HEAD);
    const broken: Plugin = { id: "broken", label: "Broken", analyze: () => { throw new Error("boom"); } };
    expect(buildReport({ cwd: dir, plugins: [broken, consoleLog] }).sections.map((s) => [s.id, s.error])).toEqual([["broken", "boom"], ["console", undefined]]);
  });

  it("shows sections in the panel, revealing details per file", () => {
    const dir = fixtureRepo(BASE, HEAD, WORKING);
    const report = buildReport({ cwd: dir, plugins: [sqlSchemaChanges, consoleLog] });
    const html = addSummaryPanel(addSidebar("<!doctype html><html><body><svg></svg></body></html>"));
    const comment = `depgraphsummaries:${Buffer.from("{}").toString("base64")} depgraphsections:${Buffer.from(JSON.stringify(report.sections)).toString("base64")}`;
    const dom = new JSDOM(html.replace("<svg>", `<svg><!-- ${comment} --><g class="node"><title>migrations/002.sql</title></g><g class="edge"><title>migrations/002.sql&#45;&gt;src/x.ts</title></g><g class="edge"><title>src/y.ts&#45;&gt;src/x.ts</title></g>`), {
      runScripts: "dangerously",
      beforeParse(window) {
        (window as unknown as { TextDecoder: typeof TextDecoder }).TextDecoder = TextDecoder;
      },
    });
    const { document } = dom.window;
    const buttons = [...document.querySelectorAll<HTMLButtonElement>("#sections-bar button")];
    expect(buttons.map((b) => b.textContent)).toEqual(["console.log3", "DB schema changes1"]);
    buttons[1].click();
    const panel = document.getElementById("summary-panel")!;
    expect(panel.hidden).toBe(false);
    expect([...panel.querySelectorAll(".section-file > summary code")].map((e) => e.textContent)).toEqual(["migrations/002.sql"]);
    expect(panel.querySelector(".section-file .badge.danger")!.textContent).toBe("destructive");
    expect(panel.querySelectorAll(".section-file table.block tr").length).toBe(4);
    const content = panel.querySelector(".content")!;
    const file = panel.querySelector<HTMLDetailsElement>(".section-file")!;
    expect(content.classList.contains("has-open")).toBe(false);
    file.open = true;
    file.dispatchEvent(new dom.window.Event("toggle"));
    expect(content.classList.contains("has-open")).toBe(true);
    file.open = false;
    file.dispatchEvent(new dom.window.Event("toggle"));
    expect(content.classList.contains("has-open")).toBe(false);
    const node = document.querySelector(".node")!;
    const row = panel.querySelector(".section-file")!;
    row.dispatchEvent(new dom.window.MouseEvent("mouseenter"));
    const [touching, unrelated] = [...document.querySelectorAll(".edge")];
    expect([node, touching, unrelated].map((e) => e.classList.contains("current"))).toEqual([true, true, false]);
    expect(node.classList.contains("file-hover")).toBe(true);
    row.dispatchEvent(new dom.window.MouseEvent("mouseleave"));
    expect([node, touching].map((e) => e.classList.contains("current") || e.classList.contains("file-hover"))).toEqual([false, false]);
  });

  it("keeps the dot comment unchanged without plugins", () => {
    const dir = fixtureRepo(BASE, HEAD);
    expect(toDot(buildReport({ cwd: dir }))).not.toContain("depgraphsections");
    expect(toDot(buildReport({ cwd: dir, plugins: [consoleLog] }))).toContain("depgraphsections");
  });

  it("lists added, removed and modified React components", () => {
    const dir = fixtureRepo(
      {
        "src/ui.tsx":
          "export function Button() { return <button>ok</button>; }\n" +
          "export const Card = memo(() => <div>card</div>);\n" +
          "export class Old extends React.Component { render() { return null; } }\n" +
          "export function helper() { return 1; }\n" +
          "export function Same() { return <i />; }\n",
      },
      {
        "src/ui.tsx":
          "// comment\nexport function Button() { return <button>changed</button>; }\n" +
          "export const Card = memo(() => <div>card</div>);\n" +
          "export const Fresh = () => <>hi</>;\n" +
          "export function helper() { return 2; }\n" +
          "export function Same() {\n  return <i />;\n}\n",
      },
    );
    const [section] = buildReport({ cwd: dir, plugins: [reactComponents] }).sections;
    expect(section.files.map((f) => f.file)).toEqual(["src/ui.tsx"]);
    const { summary, details } = section.files[0].finding;
    expect(summary).toBe("1 added, 1 modified, 1 removed");
    expect(details[0]).toEqual({ type: "table", columns: ["Component", "Status"], rows: [["Button", "modified"], ["Fresh", "added"], ["Old", "removed"]] });
    expect(details[1]).toMatchObject({ type: "collapsible", title: "Button", blocks: [{ type: "compare" }] });
  });

  describe("reactForms", () => {
    const BASE_FORMS = {
      "src/ui/Form.tsx": "export function Form(p: any) { return <form>{p.children}</form>; }\n",
      "src/Login.tsx": "export function Login() { return <form><input /></form>; }\n",
      "src/Profile.tsx": "import { Form } from './ui/Form';\nexport function Profile() { return <Form>a</Form>; }\n",
      "src/Page.tsx": "export function Page() { return <div>page</div>; }\n",
    };

    it("finds components rendering a form element, or a configured form component by path", () => {
      const dir = fixtureRepo(BASE_FORMS, {
        "src/Login.tsx": "export function Login() { return <form><input name='a' /></form>; }\nexport const Signup = () => <form />;\n",
        "src/Profile.tsx": "import { Form } from './ui/Form';\nexport function Profile() { return <Form>b</Form>; }\n",
        "src/Page.tsx": "export function Page() { return <div>changed</div>; }\n",
        "src/ui/Form.tsx": "export function Form(p: any) { return <form noValidate>{p.children}</form>; }\n",
      });
      const run = (options?: Parameters<typeof reactForms>[0]) => buildReport({ cwd: dir, plugins: [reactForms(options)] }).sections[0];

      const plain = run();
      expect(plain.files.map((f) => f.file)).toEqual(["src/Login.tsx", "src/ui/Form.tsx"]);
      expect(plain.files[0].finding.details[0]).toEqual({
        type: "table",
        columns: ["Component", "Status", "Detected by"],
        rows: [["Login", "modified", "<form> element"], ["Signup", "added", "<form> element"]],
      });

      const configured = run({ formComponents: ["src/ui/Form.tsx"] });
      expect(configured.files.map((f) => f.file)).toEqual(["src/Login.tsx", "src/Profile.tsx", "src/ui/Form.tsx"]);
      expect(configured.files[1].finding.details[0]).toMatchObject({ rows: [["Profile", "modified", "renders <Form> from ./ui/Form"]] });
    });

    it("shows nothing when no form is involved", () => {
      const dir = fixtureRepo(BASE_FORMS, { "src/Page.tsx": "export function Page() { return <div>changed</div>; }\n" });
      expect(buildReport({ cwd: dir, plugins: [reactForms()] }).sections[0].files).toEqual([]);
    });
  });

  describe("todos", () => {
    const dir = () =>
      fixtureRepo(
        { "src/a.ts": "// TODO: old\nexport const a = 1;\n", "src/b.ts": "export const b = 1;\n" },
        {
          "src/a.ts": "export const a = 1;\n",
          "src/b.ts": "// TODO: one\n// FIXME(me): two\nconst todo = 'TODOS';\n/* @hack three */\nexport const b = 1;\n",
        },
      );

    it("lists added and removed TODOs, matching whole words only", () => {
      const [section] = buildReport({ cwd: dir(), plugins: [todos()] }).sections;
      expect(section.label).toBe("TODO");
      expect(section.files.map((f) => [f.file, f.finding.summary])).toEqual([["src/a.ts", "1 removed"], ["src/b.ts", "1 added"]]);
      expect(section.files[1].finding.details).toEqual([{ type: "table", columns: ["", "Line", "Label", "Code"], rows: [["+", "1", "TODO", "// TODO: one"]] }]);
      expect(section.files[0].finding.badge).toBeUndefined();
      expect(section.files[1].finding.badge).toEqual({ text: "new", tone: "warn" });
    });

    it("looks for custom labels, including ones with special characters", () => {
      const [section] = buildReport({ cwd: dir(), plugins: [todos({ labels: ["TODO", "FIXME", "@hack"], include: ["src/b.ts"] })] }).sections;
      expect(section.label).toBe("TODOs");
      expect(section.files.map((f) => f.file)).toEqual(["src/b.ts"]);
      expect((section.files[0].finding.details[0] as { rows: string[][] }).rows.map((r) => r[2])).toEqual(["TODO", "FIXME", "@hack"]);
    });

    it("rejects empty labels", () => {
      expect(() => todos({ labels: [] })).toThrow("labels");
    });
  });

  describe("logCalls", () => {
    const dir = () =>
      fixtureRepo(
        { "src/a.ts": "console.log('old');\nexport const a = 1;\n" },
        {
          "src/a.ts": "export const a = 1;\n",
          "src/b.ts": [
            "console.log('one');",
            "console.error('two');",
            "this.logger?.log('three');",
            "app.log.log('four');",
            "foo().log('five');",
            "function log() {}",
            "const x = mylog('six');",
            "logger.warn('seven');",
            "",
          ].join("\n"),
        },
      );
    const rows = (section: { files: { file: string; finding: { details: unknown[] } }[] }, file: string) =>
      (section.files.find((f) => f.file === file)!.finding.details[0] as { rows: string[][] }).rows.map((r) => [r[0], r[1], r[2]]);

    it("lists console.log calls by default", () => {
      const [section] = buildReport({ cwd: dir(), plugins: [logCalls()] }).sections;
      expect(section.label).toBe("console.log");
      expect(section.files.map((f) => [f.file, f.finding.summary])).toEqual([["src/a.ts", "1 removed"], ["src/b.ts", "1 added"]]);
      expect(rows(section, "src/b.ts")).toEqual([["+", "1", "console.log"]]);
    });

    it("matches loggers by pattern", () => {
      const [section] = buildReport({ cwd: dir(), plugins: [logCalls({ loggers: ["*.log", "logger.warn", "console.*"] })] }).sections;
      expect(section.label).toBe("Log calls");
      expect(rows(section, "src/b.ts")).toEqual([
        ["+", "1", "console.log"],
        ["+", "2", "console.error"],
        ["+", "3", "this.logger.log"],
        ["+", "4", "app.log.log"],
        ["+", "8", "logger.warn"],
      ]);
    });

    it("matches plain functions exactly, but not their declarations", () => {
      const [section] = buildReport({ cwd: dir(), plugins: [logCalls({ loggers: ["log"], include: ["src/b.ts"] })] }).sections;
      expect(section.files).toEqual([]);
    });

    it("rejects empty loggers", () => {
      expect(() => logCalls({ loggers: [""] })).toThrow("loggers");
    });
  });

  describe("analyticsEvents", () => {
    const dir = () =>
      fixtureRepo(
        {
          "src/a.ts": "analytics.track('Signup', { plan: 'a' });\nmixpanel.track('Old');\nanalytics.track('Same');\ntrack('bare');\n",
          "src/old.ts": "this.segment.identify(user.id);\n",
        },
        {
          "src/a.ts": [
            "// moved down, but unchanged",
            "analytics.track('Same');",
            "analytics.track('Signup', { plan: 'b' });",
            "analytics?.identify(user.id, { email });",
            "analytics.track({",
            "  event: 'Purchase',",
            "  properties: {},",
            "});",
            "this.mixpanel.track(Events.CHECKOUT);",
            "track('bare');",
            "analytics.page('Home', 'Landing');",
            "",
          ].join("\n"),
          "src/old.ts": null,
          "README.md": "analytics.track('docs');\n",
        },
      );
    const rows = (section: { files: { file: string; finding: { details: unknown[] } }[] }, file: string) =>
      (section.files.find((f) => f.file === file)!.finding.details[0] as { rows: string[][] }).rows;

    it("lists events by default for track and identify, named by their arguments", () => {
      const [section] = buildReport({ cwd: dir(), plugins: [analyticsEvents()] }).sections;
      expect(section.label).toBe("Analytics events");
      expect(section.files.map((f) => f.file)).toEqual(["src/a.ts", "src/old.ts"]);
      expect(section.files[0].finding.summary).toBe("3 added, 1 modified, 1 removed");
      expect(rows(section, "src/a.ts")).toEqual([
        ["modified", "Signup", "analytics.track", "3"],
        ["added", "user.id", "analytics.identify", "4"],
        ["added", "Purchase", "analytics.track", "5"],
        ["added", "Events.CHECKOUT", "this.mixpanel.track", "9"],
        ["removed", "Old", "mixpanel.track", "2"],
      ]);
      expect(section.files[0].finding.details[1]).toMatchObject({
        type: "collapsible",
        title: "Signup (analytics.track)",
        blocks: [{ type: "compare", before: "analytics.track('Signup', { plan: 'a' })", after: "analytics.track('Signup', { plan: 'b' })" }],
      });
      expect(rows(section, "src/old.ts")).toEqual([["removed", "user.id", "this.segment.identify", "1"]]);
    });

    it("takes custom patterns, and the argument naming the event", () => {
      const [section] = buildReport({ cwd: dir(), plugins: [analyticsEvents({ calls: [{ pattern: "*.page", arg: 1 }], label: "Pages" })] }).sections;
      expect(section.label).toBe("Pages");
      expect(rows(section, "src/a.ts")).toEqual([["added", "Landing", "analytics.page", "11"]]);
    });

    it("rejects empty patterns", () => {
      expect(() => analyticsEvents({ calls: [] })).toThrow("calls");
      expect(() => analyticsEvents({ calls: [" "] })).toThrow("patterns");
    });
  });

  describe("packageChanges", () => {
    const manifest = (value: object) => JSON.stringify(value, null, 2);
    const dir = () =>
      fixtureRepo(
        {
          "package.json": manifest({
            name: "app",
            version: "1.0.0",
            scripts: { build: "tsc", test: "vitest" },
            dependencies: { a: "^1.0.0", b: "^1.0.0", same: "1.0.0" },
          }),
          "packages/x/package.json": manifest({ name: "x", version: "1.0.0" }),
          "packages/y/package.json": manifest({ name: "y", dependencies: { z: "1" } }),
        },
        {
          "package.json": manifest({
            name: "app",
            version: "1.1.0",
            scripts: { build: "tsc -p tsconfig.build.json", lint: "eslint ." },
            dependencies: { a: "^2.0.0", c: "^3.0.0", same: "1.0.0" },
            devDependencies: { vitest: "^5.0.0" },
          }),
          "packages/x/package.json": manifest({ name: "x", version: "1.0.1" }),
          "packages/y/package.json": "{ not json",
        },
      );

    it("lists added, removed and updated dependencies and scripts", () => {
      const [section] = buildReport({ cwd: dir(), plugins: [packageChanges()] }).sections;
      expect(section.files.map((f) => f.file)).toEqual(["package.json", "packages/y/package.json"]);
      const root = section.files[0].finding;
      expect(root.summary).toBe("dependencies: 2 added, 1 updated, 1 removed; scripts: 1 added, 1 updated, 1 removed");
      expect(root.details).toEqual([
        {
          type: "table",
          columns: ["Dependency", "Type", "Change", "Before", "After"],
          rows: [
            ["a", "dependencies", "updated", "^1.0.0", "^2.0.0"],
            ["b", "dependencies", "removed", "^1.0.0", ""],
            ["c", "dependencies", "added", "", "^3.0.0"],
            ["vitest", "devDependencies", "added", "", "^5.0.0"],
          ],
        },
        {
          type: "table",
          columns: ["Script", "Change", "Before", "After"],
          rows: [["build", "updated", "tsc", "tsc -p tsconfig.build.json"], ["lint", "added", "", "eslint ."], ["test", "removed", "vitest", ""]],
        },
      ]);
      expect(section.files[1].finding).toMatchObject({ summary: "not valid JSON", badge: { tone: "danger" } });
    });

    it("lists the dependencies of a new package.json", () => {
      const dir = fixtureRepo({ "src/a.ts": "export {};\n" }, { "package.json": manifest({ name: "n", dependencies: { a: "1" } }) });
      const [section] = buildReport({ cwd: dir, plugins: [packageChanges()] }).sections;
      expect(section.files[0].finding.summary).toBe("dependencies: 1 added");
    });
  });

  describe("envVariables", () => {
    const dir = () =>
      fixtureRepo(
        {
          "src/config.ts": "export const url = process.env.API_URL;\nexport const old = process.env.OLD_KEY;\nexport const k = process.env['KEPT'];\n",
          "src/gone.ts": "export const g = Deno.env.get('GONE');\n",
        },
        {
          "src/config.ts": [
            "export const kept = process.env.KEPT;",
            "export const url = process.env.API_URL;",
            "export const again = process.env.API_URL;",
            "export const { DB_HOST, DB_PORT: port, ...rest } = process.env;",
            "export const vite = import.meta.env.VITE_FLAG;",
            "export const dynamic = process.env[name];",
            "export const quoted = process.env?.['QUOTED'];",
            "export const own = getEnv('CUSTOM');",
            "export const other = config.env.NOT_AN_ENV;",
            "",
          ].join("\n"),
          "src/gone.ts": null,
        },
      );
    const rows = (section: { files: { file: string; finding: { details: unknown[] } }[] }, file: string) =>
      (section.files.find((f) => f.file === file)!.finding.details[0] as { rows: string[][] }).rows.map((r) => [r[0], r[1], r[3]]);

    it("lists the variables a file starts or stops referencing", () => {
      const [section] = buildReport({ cwd: dir(), plugins: [envVariables()] }).sections;
      expect(section.label).toBe("Environment variables");
      expect(section.files.map((f) => [f.file, f.finding.summary])).toEqual([["src/config.ts", "5 added, 1 removed"], ["src/gone.ts", "1 removed"]]);
      expect(rows(section, "src/config.ts")).toEqual([
        ["added", "DB_HOST", "4"],
        ["added", "DB_PORT", "4"],
        ["added", "VITE_FLAG", "5"],
        ["added", "(dynamic) name", "6"],
        ["added", "QUOTED", "7"],
        ["removed", "OLD_KEY", "2"],
      ]);
      expect(rows(section, "src/gone.ts")).toEqual([["removed", "GONE", "1"]]);
    });

    it("takes custom objects and functions", () => {
      const [section] = buildReport({ cwd: dir(), plugins: [envVariables({ objects: ["*.env"], functions: ["getEnv"], include: ["src/config.ts"] })] }).sections;
      expect(rows(section, "src/config.ts").map((r) => r[1])).toEqual(["DB_HOST", "DB_PORT", "VITE_FLAG", "(dynamic) name", "QUOTED", "CUSTOM", "NOT_AN_ENV", "OLD_KEY"]);
    });
  });

  describe("cleanArchitecture", () => {
    const dir = () =>
      fixtureRepo(
        {
          "src/domain/models/User.ts": "export class User { name = 'a'; }\nexport const helper = 1;\n",
          "src/services/auth.service.ts": "export class Authenticator {}\n",
          "src/app.ts": "export class OrderFactory { make() { return 1; } }\nexport class Other {}\n",
          "src/util.ts": "export const x = 1;\n",
          "src/use-cases/Same.ts": "export class Same {}\n",
        },
        {
          "src/domain/models/User.ts": "export class User { name = 'b'; }\nexport const helper = 2;\n",
          "src/services/auth.service.ts": null,
          "src/infra/UserRepository.ts": "export interface UserRepository {}\nexport class SqlUserRepository implements UserRepository {}\n",
          "src/factories/make.ts": "export function makeUser() { return 1; }\n",
          "src/app.ts": "export class OrderFactory {\n  make() { return 1; }\n}\nexport class Other { x = 1; }\n",
          "src/util.ts": "export const x = 2;\n",
          "src/use-cases/Same.ts": "export class Same { run() {} }\n",
        },
      );
    const rows = (section: { files: { file: string; finding: { details: unknown[] } }[] }, file: string) =>
      (section.files.find((f) => f.file === file)!.finding.details[0] as { rows: string[][] }).rows;

    it("lists repositories, models, services and factories that were added, modified or removed", () => {
      const [section] = buildReport({ cwd: dir(), plugins: [cleanArchitecture()] }).sections;
      expect(section.label).toBe("Clean architecture");
      expect(section.files.map((f) => [f.file, f.finding.summary])).toEqual([
        ["src/domain/models/User.ts", "model: 2 modified"],
        ["src/factories/make.ts", "factory: 1 added"],
        ["src/infra/UserRepository.ts", "repository: 2 added"],
        ["src/services/auth.service.ts", "service: 1 removed"],
      ]);
      expect(rows(section, "src/domain/models/User.ts")).toEqual([
        ["model", "User", "class", "modified", "path matches **/models/**"],
        ["model", "helper", "const", "modified", "path matches **/models/**"],
      ]);
      expect(rows(section, "src/factories/make.ts")).toEqual([["factory", "makeUser", "function", "added", "path matches **/factories/**"]]);
      expect(rows(section, "src/infra/UserRepository.ts")).toEqual([
        ["repository", "UserRepository", "interface", "added", "name ends with Repository"],
        ["repository", "SqlUserRepository", "class", "added", "name ends with Repository"],
      ]);
      expect(rows(section, "src/services/auth.service.ts")).toEqual([["service", "Authenticator", "class", "removed", "path matches **/services/**"]]);
    });

    it("takes custom layers, and can remove default ones", () => {
      const plugin = cleanArchitecture({ layers: { usecase: { paths: ["**/use-cases/**"] }, model: false, factory: false } });
      const [section] = buildReport({ cwd: dir(), plugins: [plugin] }).sections;
      expect(section.files.map((f) => [f.file, f.finding.summary])).toEqual([
        ["src/infra/UserRepository.ts", "repository: 2 added"],
        ["src/services/auth.service.ts", "service: 1 removed"],
        ["src/use-cases/Same.ts", "usecase: 1 modified"],
      ]);
    });
  });

  describe("trpcServer", () => {
    const dir = () =>
      fixtureRepo(
        {
          "src/user.ts": [
            "export const userRouter = router({",
            "  get: publicProcedure.input(z.string()).query(({ input }) => input),",
            "  create: protectedProcedure.input(z.object({ name: z.string() })).mutation(() => 1),",
            "  remove: publicProcedure.mutation(() => 0),",
            "  legacy: publicProcedure.query(() => 'old'),",
            "  posts: router({ list: publicProcedure.query(() => []) }),",
            "  same: publicProcedure.query(() => 1),",
            "});",
            "const config = { get: api.query(() => 1) };",
            "",
          ].join("\n"),
          "src/gone.ts": "export const goneRouter = t.router({ ping: t.procedure.query(() => 'pong') });\n",
          "src/custom.ts": "export const c = makeRouter({ a: p.query(() => 1) });\n",
        },
        {
          "src/user.ts": [
            "export const userRouter = router({",
            "  get: publicProcedure.input(z.number()).query(({ input }) => input),",
            "  create: protectedProcedure.input(z.object({ name: z.string() })).mutation(() => 1),",
            "  fetchLegacy: publicProcedure.query(() => 'old'),",
            "  posts: router({",
            "    list: publicProcedure.query(() => []),",
            "    add: publicProcedure.input(z.string()).mutation(() => 1),",
            "  }),",
            "  same: publicProcedure.query(() => 1),",
            "  admin: adminRouter,",
            "  events: publicProcedure.subscription(() => 1),",
            "});",
            "const config = { get: api.query(() => 2) };",
            "",
          ].join("\n"),
          "src/gone.ts": null,
          "src/custom.ts": "export const c = makeRouter({ a: p.query(() => 1), b: p.query(() => 2) });\n",
        },
      );
    const rows = (section: { files: { file: string; finding: { details: unknown[] } }[] }, file: string) =>
      (section.files.find((f) => f.file === file)!.finding.details[0] as { rows: string[][] }).rows;

    it("lists added, modified, renamed and removed operations", () => {
      const [section] = buildReport({ cwd: dir(), plugins: [trpcServer()] }).sections;
      expect(section.label).toBe("tRPC operations");
      expect(section.files.map((f) => [f.file, f.finding.summary, f.finding.badge?.text])).toEqual([
        ["src/gone.ts", "1 removed", "breaking"],
        ["src/user.ts", "3 added, 1 renamed, 1 modified, 1 removed", "breaking"],
      ]);
      expect(rows(section, "src/user.ts")).toEqual([
        ["userRouter", "get", "query", "modified", "changed: input"],
        ["userRouter", "fetchLegacy", "query", "renamed", "from legacy"],
        ["userRouter", "posts.add", "mutation", "added", "input: z.string()"],
        ["userRouter", "admin", "reference", "added", ""],
        ["userRouter", "events", "subscription", "added", ""],
        ["userRouter", "remove", "mutation", "removed", ""],
      ]);
      expect(rows(section, "src/gone.ts")).toEqual([["goneRouter", "ping", "query", "removed", ""]]);
      expect(section.files[1].finding.details[1]).toMatchObject({ type: "collapsible", title: "userRouter.get" });
    });

    it("takes custom router functions", () => {
      const [section] = buildReport({ cwd: dir(), plugins: [trpcServer({ routers: ["makeRouter"], include: ["src/custom.ts", "src/user.ts"] })] }).sections;
      expect(section.files.map((f) => f.file)).toEqual(["src/custom.ts"]);
      expect(rows(section, "src/custom.ts")).toEqual([["c", "b", "query", "added", ""]]);
    });
  });

  describe("trpcClient", () => {
    const dir = () =>
      fixtureRepo(
        {
          "src/server/routers/user.ts": "export const userRouter = router({\n  get: publicProcedure.query(() => 1),\n  create: publicProcedure.mutation(() => 1),\n});\n",
          "src/server/routers/post.ts": "export const postRouter = router({ list: publicProcedure.query(() => []), add: publicProcedure.mutation(() => 1) });\n",
          "src/server/root.ts": "export const appRouter = router({ user: userRouter, posts: postRouter, health: publicProcedure.query(() => 'ok') });\n",
          "src/ui/UserCard.tsx":
            "export function UserCard() {\n  const user = trpc.user.get.useQuery({ id: 1 });\n  const legacy = trpc.user.legacy.useQuery();\n  return null;\n}\n",
          "src/ui/Same.tsx": "export const Same = () => trpc.user.get.useQuery();\n",
        },
        {
          "src/ui/UserCard.tsx": [
            "export function UserCard() {",
            "  const utils = trpc.useUtils();",
            "  const user = trpc.user.get.useQuery({ id: 1 });",
            "  const create = trpc.user.create.useMutation();",
            "  const refresh = () => utils.posts.list.invalidate();",
            "  const missing = trpc.nope.missing.useQuery();",
            "  const health = ctx.api.health.query();",
            "  const account = useQuery(trpc.user.get.queryOptions());",
            "  const save = useMutation(trpc.user.create.mutationOptions({ onSuccess }));",
            "  const warm = queryClient.prefetchQuery(other.posts.list.queryOptions());",
            "  apollo.query({ q: 1 });",
            "  queryClient.invalidateQueries();",
            "  return null;",
            "}",
            "",
          ].join("\n"),
          "src/ui/Same.tsx": "export const Same = () => trpc.user.get.useQuery({ x: 1 });\n",
        },
      );
    const rows = (section: { files: { file: string; finding: { details: unknown[] } }[] }, file: string) =>
      (section.files.find((f) => f.file === file)!.finding.details[0] as { rows: string[][] }).rows;

    it("lists the operations a client file consumes, with the files that define them", () => {
      const [section] = buildReport({ cwd: dir(), plugins: [trpcClient()] }).sections;
      expect(section.label).toBe("tRPC client usage");
      expect(section.files.map((f) => [f.file, f.finding.summary, f.finding.badge?.text])).toEqual([["src/ui/UserCard.tsx", "7 added, 1 removed", "1 not found"]]);
      expect(rows(section, "src/ui/UserCard.tsx")).toEqual([
        ["added", "user.create", "useMutation", "mutation", "src/server/routers/user.ts (userRouter.create)", "4"],
        ["added", "posts.list", "invalidate", "query", "src/server/routers/post.ts (postRouter.list)", "5"],
        ["added", "nope.missing", "useQuery", "query", "(not found)", "6"],
        ["added", "health", "query", "query", "src/server/root.ts (appRouter.health)", "7"],
        ["added", "user.get", "queryOptions", "query", "src/server/routers/user.ts (userRouter.get)", "8"],
        ["added", "user.create", "mutationOptions", "mutation", "src/server/routers/user.ts (userRouter.create)", "9"],
        ["added", "posts.list", "queryOptions", "query", "src/server/routers/post.ts (postRouter.list)", "10"],
        ["removed", "user.legacy", "useQuery", "query", "(not found)", "3"],
      ]);
    });

    it("can list the operations a file keeps consuming", () => {
      const [section] = buildReport({ cwd: dir(), plugins: [trpcClient({ includeUnchanged: true })] }).sections;
      expect(section.files.map((f) => f.file)).toEqual(["src/ui/Same.tsx", "src/ui/UserCard.tsx"]);
      expect(rows(section, "src/ui/Same.tsx")).toEqual([["unchanged", "user.get", "useQuery", "query", "src/server/routers/user.ts (userRouter.get)", "1"]]);
    });
  });
});
