import { SystemSelect } from "@/components/ui/system-select";
import { useCallback, useState } from "react";
import {
  Building2,
  CalendarClock,
  ChevronRight,
  ChevronDown,
  History,
  FileText,
  CircleCheck,
  ClipboardList,
  Users,
  AlertTriangle,
} from "lucide-react";
import { management, errorMessage, summaryArgs, type Summary } from "@/lib/management";
import { usePaginatedQuery } from "@/hooks/use-paginated-query";
import { PageLoading } from "@/components/PaginationControls";
import { Heading } from "./Shared";
import { RecentActivities } from "./RecentActivities";
import type { RecentAction } from "@/lib/dashboard";
import { Button } from "@/components/ui/button";
export function OverviewPanel({
  client = "",
  clientName,
  revision,
  onCompanies,
  onCare,
  onUsers,
  onReport,
  onExpiry,
  onAction,
}: {
  /** Empresa em foco no topo; vazio = todas. */
  client?: string;
  clientName?: string;
  revision: number;
  onAction: (action: RecentAction) => void;
  onCompanies: (filter: "all" | "ativa" | "sem_responsavel" | "suspensa") => void;
  onCare: (filter: string) => void;
  onUsers: () => void;
  onReport: () => void;
  onExpiry: (window: "expired" | "today" | "three" | "seven") => void;
}) {
  const [days, setDays] = useState(30);
  const load = useCallback(
    async (_offset: number, _size: number, signal: AbortSignal) => {
      const { data, error } = await management
        .rpc("master_summary", summaryArgs(client || null, days))
        .abortSignal(signal);
      if (error) throw new Error(errorMessage(error));
      const summary = data as unknown as Summary;
      const fields: (keyof Summary)[] = [
        "active",
        "unassigned",
        "open",
        "overdue",
        "expired",
        "today",
        "three",
        "seven",
        "issued",
        "discarded",
        "suspended",
      ];
      if (!summary || fields.some((key) => !Number.isFinite(summary[key])))
        throw new Error("Indicadores incompletos. Tente atualizar a visão geral.");
      return { rows: [summary], total: 1 };
    },
    [days, client],
  );
  const query = usePaginatedQuery(`${days}:${client}`, load, revision);
  const summary = query.rows[0];

  const [showHistory, setShowHistory] = useState(false);
  return (
    <section className="space-y-5">
      <Heading
        title="Visão geral"
        description={client ? (clientName ?? "Empresa selecionada") : "Todas as empresas"}
        action={
          <Button variant="outline" onClick={onReport}>
            <FileText />
            Relatório
          </Button>
        }
      />
      {query.loading || query.error ? (
        <PageLoading error={query.error} retry={query.reload} />
      ) : (
        summary && (
          <>
            <div className="grid grid-cols-2 overflow-hidden rounded-2xl border bg-card lg:grid-cols-4">
              {[
                {
                  label: summary.active === 1 ? "Empresa ativa" : "Empresas ativas",
                  value: summary.active,
                  icon: Building2,
                  action: () => onCompanies("ativa"),
                },
                {
                  label: "Sem nutricionista",
                  value: summary.unassigned,
                  icon: Users,
                  action: () => onCompanies("sem_responsavel"),
                },
                {
                  label: "Registros em aberto",
                  value: summary.open,
                  icon: ClipboardList,
                  action: () => onCare("abertas"),
                },
                {
                  label: "Prazos atrasados",
                  value: summary.overdue,
                  icon: AlertTriangle,
                  action: () => onCare("atrasadas"),
                },
              ].map((item) => (
                <button
                  key={item.label}
                  onClick={item.action}
                  className="group flex flex-col items-start gap-2 border-border p-4 text-left transition-colors odd:border-r hover:bg-muted/60 focus-visible:-outline-offset-2 max-lg:nth-[-n+2]:border-b lg:border-r lg:p-5 lg:last:border-r-0"
                >
                  <span className="flex w-full items-center justify-between gap-1 text-xs font-medium text-muted-foreground sm:text-sm">
                    {item.label}
                    <item.icon className="size-4 shrink-0 max-sm:hidden" />
                  </span>
                  <strong className="text-2xl font-semibold tracking-tight tabular-nums group-hover:text-primary">
                    {item.value.toLocaleString("pt-BR")}
                  </strong>
                </button>
              ))}
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <section className="rounded-2xl border bg-card p-5">
                <h2 className="card-title flex items-center gap-2">
                  <CalendarClock className="size-4 text-primary" />
                  Validade das etiquetas
                </h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  Etiquetas ativas com impressão confirmada
                </p>
                {summary.expired + summary.today + summary.three + summary.seven === 0 ? (
                  <p className="flex items-center gap-3 py-8 text-sm text-muted-foreground">
                    <CircleCheck className="size-5 shrink-0 text-primary" />
                    Nenhuma etiqueta vencida ou a vencer nos próximos 7 dias.
                  </p>
                ) : (
                  <div className="mt-4 divide-y">
                    {(
                      [
                        ["expired", summary.expired === 1 ? "Vencida" : "Vencidas", "is-red"],
                        ["today", summary.today === 1 ? "Vence hoje" : "Vencem hoje", "is-orange"],
                        ["three", "Próximos 3 dias", ""],
                        ["seven", "De 4 a 7 dias", ""],
                      ] as const
                    ).map(
                      ([key, label, tone]) =>
                        summary[key] > 0 && (
                          <button
                            key={key}
                            onClick={() => onExpiry(key)}
                            className="flex min-h-12 w-full items-center gap-2 text-left text-sm hover:text-primary"
                          >
                            {label}
                            <strong
                              className={
                                "master-priority ml-auto min-w-8 rounded-md px-2 py-1 text-center font-semibold tabular-nums " +
                                tone
                              }
                            >
                              {summary[key].toLocaleString("pt-BR")}
                            </strong>
                            <ChevronRight className="size-4 text-muted-foreground" />
                          </button>
                        ),
                    )}
                  </div>
                )}
              </section>
              <section className="rounded-2xl border bg-card p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="card-title">Movimento</h2>
                  <SystemSelect
                    aria-label="Período dos indicadores"
                    className="!w-auto"
                    value={days}
                    onChange={(e) => setDays(Number(e.target.value))}
                  >
                    <option value={7}>Últimos 7 dias</option>
                    <option value={30}>Últimos 30 dias</option>
                    <option value={90}>Últimos 90 dias</option>
                  </SystemSelect>
                </div>
                <dl className="mt-4 divide-y text-sm">
                  {(
                    [
                      ["Etiquetas registradas", summary.issued],
                      ["Baixas por descarte", summary.discarded],
                    ] as const
                  ).map(([label, value]) => (
                    <div key={label} className="flex min-h-12 items-center justify-between gap-3">
                      <dt>{label}</dt>
                      <dd className="text-lg font-semibold tabular-nums">
                        {value.toLocaleString("pt-BR")}
                      </dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
                  As emissões incluem impressões que ainda aguardam confirmação. Consulte o
                  relatório para conferir o status.
                </p>
              </section>
            </div>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
              <button
                className="flex min-h-11 items-center gap-2 hover:text-primary"
                onClick={onUsers}
              >
                <Users className="size-4" />
                Acessos e convites
              </button>
              <button
                className="flex min-h-11 items-center gap-2 hover:text-primary"
                onClick={() => onCompanies("suspensa")}
              >
                <Building2 className="size-4" />
                Empresas suspensas ({summary.suspended})
              </button>
            </div>
          </>
        )
      )}
      <div className="rounded-2xl border bg-card">
        <button
          type="button"
          aria-expanded={showHistory}
          onClick={() => setShowHistory((v) => !v)}
          className="flex min-h-14 w-full items-center gap-3 px-5 text-left text-sm font-medium hover:text-primary"
        >
          <History className="size-4 text-muted-foreground" />
          Últimas ações de gestão
          <ChevronDown className={showHistory ? "ml-auto size-4 rotate-180" : "ml-auto size-4"} />
        </button>
        {showHistory && (
          <RecentActivities client={client} revision={revision} onAction={onAction} />
        )}
      </div>
    </section>
  );
}
