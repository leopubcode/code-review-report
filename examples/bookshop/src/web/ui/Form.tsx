import type { FormEvent, ReactNode } from "react";

export function Form({ onSubmit, children }: { onSubmit: () => void; children: ReactNode }) {
  const handle = (event: FormEvent) => {
    event.preventDefault();
    onSubmit();
  };
  return (
    <form className="form" onSubmit={handle}>
      {children}
    </form>
  );
}
