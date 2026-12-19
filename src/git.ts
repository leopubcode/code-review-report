import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { FileStatus } from "./types.js";

// A project directory inside a git repository. `prefix` is the project's path
// from the repository root ("" or ending in "/").
export interface Repo {
  root: string;
  projectDir: string;
  prefix: string;
}

export function openRepo(projectDir: string): Repo {
  try {
    const root = run(projectDir, "rev-parse", "--show-toplevel").trim();
    const prefix = run(projectDir, "rev-parse", "--show-prefix").trim();
    return { root, projectDir, prefix };
  } catch {
    throw new Error(`${projectDir} is not inside a git repository`);
  }
}

export function mergeBase(repo: Repo, base: string): string {
  try {
    return run(repo.projectDir, "merge-base", base, "HEAD").trim();
  } catch {
    throw new Error(`can't find where HEAD branched from "${base}"; is it a branch or commit in this repository?`);
  }
}

// Files in the given paths (relative to the project) that differ between the
// revision and the working tree, including untracked files, keyed by their
// path relative to the project.
export function changedFiles(repo: Repo, revision: string, paths: string[]): Map<string, FileStatus> {
  const changes = new Map<string, FileStatus>();
  const diff = run(repo.projectDir, "diff", "--name-status", "--no-renames", "--relative", revision, "--", ...paths);
  for (const line of diff.split("\n")) {
    const [status, file] = line.split("\t");
    if (file) changes.set(file, ({ A: "added", D: "removed" } as const)[status as "A" | "D"] ?? "modified");
  }
  for (const file of run(repo.projectDir, "ls-files", "--others", "--exclude-standard", "--", ...paths).split("\n")) {
    if (file) changes.set(file, "added");
  }
  return changes;
}

// Extracts the given paths (relative to the project, missing ones skipped) at
// the revision into a temp dir, with the working tree's node_modules linked
// in, and calls fn with the project's directory in it. There's no worktree, so
// .git is untouched.
export function withRevision<T>(repo: Repo, revision: string, paths: string[], fn: (projectDir: string) => T): T {
  const root = mkdtempSync(path.join(tmpdir(), "code-review-report-"));
  try {
    const inRepo = paths
      .map((p) => path.posix.join(repo.prefix, p))
      .filter((p) => !p.startsWith("..") && run(repo.root, "ls-tree", revision, "--", p).trim() !== "");
    if (inRepo.length > 0) {
      const archive = execFileSync("git", ["archive", "--format=tar", revision, "--", ...inRepo], {
        cwd: repo.root,
        maxBuffer: 1024 * 1024 * 1024,
      });
      execFileSync("tar", ["-x", "-C", root], { input: archive });
    }
    const projectDir = path.join(root, repo.prefix);
    mkdirSync(projectDir, { recursive: true });
    linkNodeModules(repo, root);
    return fn(projectDir);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

// Links node_modules from the project directory and each of its parents up to
// the repository root, as packages may be installed at any of them.
function linkNodeModules(repo: Repo, root: string): void {
  for (let dir = repo.prefix.replace(/\/$/, ""); ; dir = path.posix.dirname(dir)) {
    const relative = dir === "." ? "" : dir;
    const nodeModules = path.join(repo.root, relative, "node_modules");
    if (existsSync(nodeModules)) {
      mkdirSync(path.join(root, relative), { recursive: true });
      symlinkSync(nodeModules, path.join(root, relative, "node_modules"), "junction");
    }
    if (relative === "") break;
  }
}

function run(cwd: string, ...args: string[]): string {
  return execFileSync("git", args, { cwd, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
}
