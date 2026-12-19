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
