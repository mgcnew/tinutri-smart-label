import type { ReactNode } from "react";

/** Título de página único do app e da Área Master: título, descrição curta e ações à direita. */
export function PageHeader({
  title,
  description,
  action,
  id,
}: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  id?: string;
}) {
  return (
    <header className="dashboard-heading flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0">
        <h1 id={id} className="mt-2 text-3xl font-semibold tracking-tight">
          {title}
        </h1>
        {description && (
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">{description}</p>
        )}
      </div>
      {action && <div className="flex flex-wrap items-center gap-2">{action}</div>}
    </header>
  );
}
