import type { WorkspaceTab } from "@/lib/workspace-search";
const views = [
  {
    id: "emit",
    label: "Emitir",
    title: "Emitir etiqueta",
    description: "Prepare uma etiqueta ou monte uma fila para imprimir em lote.",
  },
  {
    id: "validades",
    label: "Validades (PVPS)",
    title: "Validades",
    description: "Priorize o que vence primeiro e registre o destino das etiquetas.",
  },
  {
    id: "history",
    label: "Histórico",
    title: "Histórico",
    description: "Consulte as emissões, reimprima e exporte os registros da operação.",
  },
] as const;
/** Cabeçalho das etiquetas: a etapa (Emitir, Validades, Histórico) é escolhida no submenu de Etiquetas. */
export function LabelWorkspaceNav({ tab }: { tab: WorkspaceTab }) {
  const current = views.find((view) => view.id === tab);
  return (
    <section className="label-heading mb-6" aria-label="Gestão de etiquetas">
      <header className="dashboard-heading">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">{current?.title ?? "Etiquetas"}</h1>
          <p className="label-heading-note mt-2 text-sm text-muted-foreground">
            {current?.description}
          </p>
        </div>
      </header>
    </section>
  );
}
