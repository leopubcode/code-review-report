import type { Plugin } from "../types.js";
import { changesFinding, componentsOf, diffComponents } from "./react.js";

// Lists the React components of changed .tsx and .jsx files, each as added,
// removed or modified, with the before and after code of modified ones.
export const reactComponents: Plugin = {
  id: "react-components",
  label: "React components",
  include: ["**/*.tsx", "**/*.jsx"],
  analyze(file) {
    const changes = diffComponents(componentsOf(file.before, file.path), componentsOf(file.after, file.path));
    return changes.length > 0 ? changesFinding(changes) : undefined;
  },
};
