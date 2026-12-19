// A regular expression for a callee pattern such as "*.log" or "console.*":
// `*` stands for any name or dotted path, and everything else is literal.
export function calleeRegExp(pattern: string): RegExp {
  const source = pattern.trim().split("*").map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join("[\\w$.]+");
  return new RegExp(`^${source}$`);
}
