// Every built-in plugin, configured for this example. In your own project,
// import them from "code-review-report/plugins" instead of the build output.
import {
  analyticsEvents,
  cleanArchitecture,
  envVariables,
  lineMatcher,
  logCalls,
  packageChanges,
  reactComponents,
  reactForms,
  sqlSchemaChanges,
  todos,
  trpcClient,
  trpcServer,
} from "../../dist/plugins/index.js";

export default [
  sqlSchemaChanges,
  packageChanges(),
  cleanArchitecture(),
  trpcServer({ include: ["src/server/**"] }),
  trpcClient({ server: ["src/server/**"], include: ["src/web/**"] }),
  envVariables(),
  analyticsEvents(),
  reactComponents,
  reactForms({ formComponents: ["src/web/ui/Form.tsx"] }),
  logCalls({ loggers: ["console.*", "logger.*"] }),
  todos({ labels: ["TODO", "FIXME"] }),
  lineMatcher({ id: "type-escapes", label: "Type escape hatches", pattern: /\bas any\b|@ts-ignore|@ts-expect-error/, include: ["src/**"] }),
];
