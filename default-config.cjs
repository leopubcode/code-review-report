// The dependency-cruiser configuration used when the project has none of its
// own. It only needs to resolve imports: the report doesn't check rules.
// tsPreCompilationDeps keeps type-only imports, so they can be told apart.
/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  options: {
    doNotFollow: { path: ["node_modules"] },
    tsPreCompilationDeps: true,
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "require", "node", "default", "types"],
      extensions: [".ts", ".tsx", ".d.ts", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs"],
      mainFields: ["main", "types", "typings"],
    },
  },
};
