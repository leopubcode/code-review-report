export type FileStatus = "added" | "removed" | "modified";
export type ModuleStatus = FileStatus | "affected" | "unchanged";
export type EdgeKind = "added" | "removed" | "impacted" | "unchanged";

// Map<module, Map<dependency, typeOnly>>, where typeOnly says whether the
// module imports only types from the dependency.
export type DependencyGraph = Map<string, Map<string, boolean>>;

export interface Edge {
  from: string;
  to: string;
  kind: EdgeKind;
  typeOnly: boolean;
}

// A step in the chain of imports through which a module reaches a changed
// module. importChange is set for an import only in the head ("added") or the
// base ("removed"); `repeated` marks an affected module expanded elsewhere in
// the tree.
export interface Cause {
  module: string;
  status: ModuleStatus;
  typeOnly: boolean;
  importChange?: "added" | "removed";
  children?: Cause[];
  repeated?: true;
}

// A version of an entity's signature. `display` refers to large object types
// by name, and `interfaces` lists them; `short` is a one-line version with
// long types shortened, for tooltips.
export interface Signature {
  display: string;
  interfaces: ExtractedInterface[];
  short: string;
}

export interface ExtractedInterface {
  name: string;
  text: string;
}

export type ChangeDetail = "body" | "signature" | "inferred type";

// A changed top-level entity (or class member). `detail` says how a modified
// entity changed; `lines` counts the source lines added and removed (all added
// or all removed for an added or removed entity); `before` and `after` are
// absent on the side where the entity doesn't exist.
export interface Change {
  change: FileStatus;
  detail?: ChangeDetail;
  kind: string;
  name: string;
  lines: { added: number; removed: number };
  before?: Signature;
  after?: Signature;
  members: Change[];
}

export interface Summary {
  file: string;
  status: ModuleStatus;
  notes: string[];
  changes: Change[];
  causes?: Cause[];
}

// A line of a file with its 1-based line number.
export interface Line {
  number: number;
  text: string;
}

// A contiguous run of removed and added lines. `removed` numbers refer to the
// base version, `added` numbers to the working tree.
export interface Hunk {
  removed: Line[];
  added: Line[];
}

// A changed file as given to plugins. `before` is absent for an added file,
// `after` for a removed one.
export interface FileChange {
  path: string;
  status: FileStatus;
  before?: string;
  after?: string;
  hunks: Hunk[];
}

// The generic building blocks of a plugin's details, rendered by the panel.
export type Block =
  | { type: "text"; text: string }
  | { type: "code"; text: string }
  | { type: "keyValue"; items: { key: string; value: string }[] }
  | { type: "list"; items: string[] }
  | { type: "table"; columns: string[]; rows: string[][] }
  | { type: "compare"; before?: string; after?: string }
  | { type: "collapsible"; title: string; blocks: Block[]; open?: boolean };

export type Tone = "info" | "warn" | "danger";

// What a plugin found in a file: a one-line summary for the file list, and
// the details revealed when the file is opened.
export interface Finding {
  summary: string;
  badge?: { text: string; tone?: Tone };
  details: Block[];
}

// What a plugin can read besides the changed file it's analyzing: the files
// of the project as they are in the working tree.
export interface PluginContext {
  // The tracked and untracked (not ignored) files, relative to the project.
  files(): string[];
  // A file's text, or undefined if it doesn't exist or isn't text.
  read(file: string): string | undefined;
}

export interface Plugin {
  id: string;
  // The label of the report section, e.g. "DB schema changes".
  label: string;
  // Glob patterns (`*`, `**`, `?`; a trailing "/" means everything under it),
  // relative to the project. Only matching changed files are analyzed.
  // Default: every changed file in the repository.
  include?: string[];
  // Returns undefined when the file has nothing to report.
  analyze(file: FileChange, context: PluginContext): Finding | undefined;
}

export interface SectionFile {
  file: string;
  status: FileStatus;
  finding: Finding;
}

// The result of a plugin: the files it reported on, or why it failed.
export interface Section {
  id: string;
  label: string;
  files: SectionFile[];
  error?: string;
}
