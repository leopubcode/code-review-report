import path from "node:path";
import ts from "typescript";
import type { Plugin } from "../types.js";
import { changesFinding, componentsOf, diffComponents, type Component } from "./react.js";

export interface ReactFormsOptions {
  // Components that make whatever renders them a form: paths of their files
  // relative to the project (extension and trailing /index optional), or
  // module specifiers such as "formik" or an alias like "@/ui/Form". The
  // components defined in those files are forms too. A <form> element always
  // makes a form.
  formComponents?: string[];
}

const normalize = (p: string) => path.posix.normalize(p).replace(/^\.\//, "").replace(/\.(tsx?|jsx?)$/, "").replace(/\/index$/, "");

// Lists the React forms of changed .tsx and .jsx files, each as added,
// removed or modified: the components that render a <form> element or one of
// the configured form components.
export function reactForms(options: ReactFormsOptions = {}): Plugin {
  const configured = (options.formComponents ?? []).map(normalize);

  // Why the component is a form, if it is.
  const reason = ({ node, source }: Component): string | undefined => {
    if (configured.includes(normalize(source.fileName))) return `defined in ${source.fileName}`;
    const imports = new Map<string, string>();
    for (const statement of source.statements) {
      if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) continue;
      const clause = statement.importClause;
      const names = [clause?.name, ...(clause?.namedBindings ? (ts.isNamespaceImport(clause.namedBindings) ? [clause.namedBindings.name] : clause.namedBindings.elements.map((e) => e.name)) : [])];
      for (const name of names) if (name) imports.set(name.text, statement.moduleSpecifier.text);
    }
    let found: string | undefined;
    const visit = (child: ts.Node): void => {
      if (found) return;
      if (ts.isJsxOpeningElement(child) || ts.isJsxSelfClosingElement(child)) {
        let tag: ts.Node = child.tagName;
        while (ts.isPropertyAccessExpression(tag)) tag = tag.expression;
        const name = tag.getText();
        const specifier = imports.get(name);
        const resolved = specifier?.startsWith(".") ? path.posix.join(path.posix.dirname(source.fileName), specifier) : specifier;
        if (name === "form") found = "<form> element";
        else if (specifier && resolved && (configured.includes(normalize(resolved)) || configured.includes(normalize(specifier)))) found = `renders <${child.tagName.getText()}> from ${specifier}`;
      }
      ts.forEachChild(child, visit);
    };
    visit(node);
    return found;
  };

  const formsOf = (text: string | undefined, file: string) =>
    new Map([...componentsOf(text, file)].filter(([, component]) => reason(component)));

  return {
    id: "react-forms",
    label: "React forms",
    include: ["**/*.tsx", "**/*.jsx"],
    analyze(file) {
      const changes = diffComponents(formsOf(file.before, file.path), formsOf(file.after, file.path));
      if (changes.length === 0) return undefined;
      return changesFinding(changes, { column: "Detected by", value: (c) => reason((c.after ?? c.before)!)! });
    },
  };
}
