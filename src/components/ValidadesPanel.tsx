import { LossesDialog } from "@/components/LossesDialog";
import { DiscardReasonField } from "@/components/DiscardReasonField";
import { formatCloseReason } from "@/lib/settlement";
import { SystemSelect } from "@/components/ui/system-select";
import {
  cloneElement,
  useId,
  useRef,
  useState,
  useCallback,
  useEffect,
  type ReactElement,
} from "react";
import { addDays, endOfDay, format, isValid } from "date-fns";
import {
  AlertTriangle,
  Building2,
  CalendarClock,
  CheckCircle2,
  Clock3,
  Eye,
  LoaderCircle,
  Package,
  RefreshCw,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  EXPIRY_WINDOW_NAMES,
  expiryOf,
  remainingTime,
  type ExpiryWindow,
  type OperationalLabel,
} from "@/lib/dashboard";
import { supabase } from "@/integrations/supabase/client";
import { FixedCompany } from "@/components/FixedCompany";
import { useDebouncedValue, usePaginatedQuery } from "@/hooks/use-paginated-query";
import { PaginationControls } from "@/components/PaginationControls";
import {
  scopeKey,
  scopeIds,
  searchColumns,
  searchPattern,
  expiryRange,
  windowRange,
} from "@/lib/list-query";

type Settlement = "utilizada" | "consumida" | "descartada";
type Props = {
  embedded?: boolean;
  scope: string[] | null;
  revision: number;
  alertDays: number;
  /** A antecedência é ajustada em Configurações > Alertas: um só lugar para essa preferência. */
  onOpenAlertSettings: () => void;
  /** Descartar depende de permissão da pessoa. */
  canDiscard?: boolean;
  onSettle: (
    record: OperationalLabel,
    status: Settlement,
    reason?: string | null,
  ) => Promise<boolean>;
  window: ExpiryWindow;
  onWindowChange: (window: ExpiryWindow) => void;
  clientName: string;
  /** O seletor do topo já mostra a empresa: o filtro e a linha de empresa somem. */
  companyInTopbar?: boolean;
  onOpenLabel: (id: string) => void;
};
const SETTLEMENTS: { value: Settlement; name: string; description: string }[] = [
  { value: "utilizada", name: "Utilizada", description: "A etiqueta foi utilizada na operação." },
  { value: "consumida", name: "Consumida", description: "O produto foi consumido." },
  { value: "descartada", name: "Descartada", description: "O produto foi descartado." },
];
const dateText = (date: Date) =>
  isValid(date) ? format(date, "dd/MM/yyyy 'às' HH:mm") : "Data não informada";

export function ValidadesPanel({
  embedded = false,
  scope,
  revision,
  alertDays,
  onOpenAlertSettings,
  canDiscard = true,
  onSettle,
  window,
  onWindowChange,
  clientName,
  companyInTopbar = false,
  onOpenLabel,
}: Props) {
  const [clientQuery, setClientQuery] = useState("");
  const [productQuery, setProductQuery] = useState("");
  const [lotQuery, setLotQuery] = useState("");
  // No celular, só a busca por produto fica à mostra; os demais filtros abrem sob demanda.
  const [moreFilters, setMoreFilters] = useState(false);
  const [urgency, setUrgency] = useState("all");
  const [now, setNow] = useState(() => new Date());
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [target, setTarget] = useState<OperationalLabel | null>(null);
  const [status, setStatus] = useState<Settlement | null>(null);
  const [showLosses, setShowLosses] = useState(false);
  const [reasonCode, setReasonCode] = useState("");
  const [reasonNote, setReasonNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const lock = useRef(false);
  const returnFocus = useRef<HTMLElement | null>(null);
  const filterInput = useRef<HTMLInputElement | null>(null);
  const id = useId();
  const terms = useDebouncedValue(
    JSON.stringify([clientQuery.trim(), productQuery.trim(), lotQuery.trim()]),
  );
  const accessKey = scopeKey(scope);
  const load = useCallback(
    async (offset: number, size: number, signal: AbortSignal) => {
      const instant = new Date();
      const ids = scopeIds(accessKey);
      const empty = { expired: 0, today: 0, soon: 0, later: 0 };
      if (ids?.length === 0) return { rows: [], total: 0, meta: empty };
      const [client, product, lot] = JSON.parse(terms) as string[];
      const ranges: Record<string, [Date | null, Date | null]> = {
        all: [null, null],
        expired: [null, instant],
        today: [instant, endOfDay(instant)],
        soon: [endOfDay(instant), addDays(instant, alertDays)],
        later: [addDays(instant, alertDays), null],
      };
      const query = (head: boolean, group: string) => {
        let q = supabase
          .from("issued_labels")
          .select("*", { count: "exact", head })
          .eq("print_status", "confirmada")
          .eq("label_status", "ativa")
          .abortSignal(signal);
        if (ids) q = q.in("client_id", ids);
        if (product) q = q.or(searchColumns(["product_name", "lot_number"], product));
        for (const [column, value] of [
          ["client_name", client],

          ["lot_number", lot],
        ])
          if (value) q = q.filter(column, "imatch", searchPattern(value));
        const selectedRange = windowRange(window, instant);
        const groupRange = ranges[group];
        const after =
          [selectedRange[0], groupRange[0]]
            .filter((date): date is Date => date !== null)
            .sort((a, b) => b.getTime() - a.getTime())[0] ?? null;
        const until =
          [selectedRange[1], groupRange[1]]
            .filter((date): date is Date => date !== null)
            .sort((a, b) => a.getTime() - b.getTime())[0] ?? null;
        if (after && until && after >= until)
          q = q.eq("id", "00000000-0000-0000-0000-000000000000");
        else if (after || until) q = q.or(expiryRange(after, until));
        return q;
      };
      const [page, ...totals] = await Promise.all([
        query(false, urgency)
          .order("expires_on")
          .order("expires_at", { nullsFirst: false })
          .order("id")
          .range(offset, offset + size - 1),
        ...["expired", "today", "soon", "later"].map((group) => query(true, group)),
      ]);
      if (page.error || totals.some((result) => result.error))
        throw page.error ?? totals.find((result) => result.error)?.error;
      if (page.count === null || totals.some((result) => result.count === null))
        throw new Error("Contagem indisponível");
      setNow(instant);
      setUpdatedAt(instant);
      return {
        rows: (page.data ?? []) as OperationalLabel[],
        total: page.count,
        meta: {
          expired: totals[0].count!,
          today: totals[1].count!,
          soon: totals[2].count!,
          later: totals[3].count!,
        },
      };
    },
    [accessKey, terms, alertDays, window, urgency],
  );
  const listing = usePaginatedQuery(
    JSON.stringify([accessKey, terms, alertDays, window, urgency]),
    load,
    revision,
  );
  const loading = listing.loading;
  const loadError = listing.error;
  const onRefresh = listing.reload;
  const counts = listing.meta ?? { expired: 0, today: 0, soon: 0, later: 0 };
  const rows = listing.rows;
  const invalid = rows.filter((item) => !isValid(expiryOf(item)));
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);
  const groupingNow = updatedAt ?? now;
  const today = format(groupingNow, "yyyy-MM-dd");
  const limit = addDays(groupingNow, alertDays);
  const groups = [
    {
      key: "expired",
      title: "Vencidas",
      short: "Vencidas",
      description: "Verifique o destino destes produtos.",
      tone: "expired",
      icon: AlertTriangle,
      items: rows.filter((item) => expiryOf(item) <= groupingNow),
    },
    {
      key: "today",
      title: "Vencem hoje",
      short: "Hoje",
      description: "Priorize o uso durante a operação de hoje.",
      tone: "today",
      icon: CalendarClock,
      items: rows.filter(
        (item) => expiryOf(item) > groupingNow && format(expiryOf(item), "yyyy-MM-dd") === today,
      ),
    },
    {
      key: "soon",
      title: "Próximas de vencer",
      short: "Próximas",
      description: `Vencimentos após hoje, até ${alertDays} dia${alertDays === 1 ? "" : "s"} de antecedência.`,
      tone: "soon",
      icon: Clock3,
      items: rows.filter(
        (item) => format(expiryOf(item), "yyyy-MM-dd") > today && expiryOf(item) <= limit,
      ),
    },
    {
      key: "later",
      title: "Dentro do prazo",
      short: "No prazo",
      description: "Vencimentos após o período de aviso.",
      tone: "later",
      icon: CheckCircle2,
      items: rows.filter(
        (item) => format(expiryOf(item), "yyyy-MM-dd") > today && expiryOf(item) > limit,
      ),
    },
  ];
  const hasFilters = Boolean(
    clientQuery || productQuery || lotQuery || window !== "all" || urgency !== "all",
  );
  const extraFilters = [clientQuery, lotQuery, window !== "all"].filter(Boolean).length;
  const clearFilters = () => {
    setClientQuery("");
    setProductQuery("");
    setLotQuery("");
    onWindowChange("all");
    setUrgency("all");
  };
  const beginSettlement = (item: OperationalLabel, choice: Settlement | null = null) => {
    returnFocus.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setTarget(item);
    setStatus(choice);
    setReasonCode("");
    setReasonNote("");
    setError("");
    setNotice("");
  };
  const settle = async () => {
    if (!target || !status || lock.current) return;
    const reason = status === "descartada" ? formatCloseReason(reasonCode, reasonNote) : null;
    if (status === "descartada" && !reason) {
      setError("Informe o motivo do descarte.");
      return;
    }
    lock.current = true;
    setSaving(true);
    setError("");
    try {
      if (!(await onSettle(target, status, reason))) {
        setError(
          "Não foi possível registrar a baixa. Seus dados foram mantidos; atualize a página e tente novamente.",
        );
        return;
      }
      setNotice(`Baixa registrada: etiqueta de ${target.product_name} marcada como ${status}.`);
      setTarget(null);
    } catch {
      setError("Não foi possível registrar a baixa. Tente novamente.");
    } finally {
      lock.current = false;
      setSaving(false);
    }
  };
  return (
    <section className="validities-page space-y-6">
      <header
        className={
          embedded
            ? "validities-actions flex flex-wrap justify-end gap-4"
            : "dashboard-heading flex flex-wrap items-start justify-between gap-4"
        }
      >
        {!embedded && (
          <div>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight">Validades</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Priorize o que vence primeiro e registre o destino das etiquetas.
            </p>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" className="min-h-11" onClick={() => setShowLosses(true)}>
            Perdas<span className="max-sm:hidden"> e descartes</span>
          </Button>
          <Button
            variant="outline"
            className="min-h-11"
            disabled={loading || saving}
            onClick={onRefresh}
          >
            <RefreshCw className={loading ? "animate-spin" : ""} />
            <span className="max-sm:sr-only">{loading ? "Atualizando…" : "Atualizar"}</span>
          </Button>
        </div>
      </header>
      <LossesDialog open={showLosses} onClose={() => setShowLosses(false)} scopeKey={accessKey} />
      <div className="validities-context flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
        {!companyInTopbar && (
          <p className="flex min-w-0 items-center gap-2">
            <Building2 className="size-4 shrink-0" />
            <span>{clientName}</span>
          </p>
        )}
        <span>
          {loading
            ? "Consultando dados…"
            : loadError
              ? "Falha na atualização"
              : updatedAt
                ? `Atualizado às ${format(updatedAt, "HH:mm")}`
                : "Consulta concluída"}
        </span>
      </div>
      <div className="validities-filters rounded-2xl border bg-card p-4 sm:p-5">
        <div className="validities-search flex items-end gap-2">
          <div className="min-w-0 flex-1">
            <FilterField label="Produto ou lote">
              <input
                ref={filterInput}
                type="search"
                value={productQuery}
                onChange={(event) => setProductQuery(event.target.value)}
                placeholder="Produto ou lote"
              />
            </FilterField>
          </div>
          <Button
            type="button"
            variant="outline"
            className="validities-more-toggle min-h-[46px]"
            aria-expanded={moreFilters}
            aria-controls="validities-more"
            onClick={() => setMoreFilters((open) => !open)}
          >
            <SlidersHorizontal />
            Filtros{extraFilters ? ` (${extraFilters})` : ""}
          </Button>
        </div>
        {!moreFilters && extraFilters > 0 && (
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
            <span className="min-w-0 break-words">
              {[
                clientQuery && "Empresa · " + clientQuery,
                lotQuery && "Lote · " + lotQuery,
                window !== "all" && EXPIRY_WINDOW_NAMES[window],
              ]
                .filter(Boolean)
                .join(" / ")}
            </span>
            <Button
              variant="ghost"
              onClick={() => {
                setClientQuery("");
                setLotQuery("");
                onWindowChange("all");
                setUrgency("all");
              }}
            >
              Remover filtros extras
            </Button>
          </div>
        )}
        <div
          hidden={!moreFilters}
          id="validities-more"
          className="validities-more mt-4"
          data-open={moreFilters ? "" : undefined}
        >
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {/* Empresa escolhida no topo dispensa o filtro; quem acessa uma só a vê fixa. */}
            {!(companyInTopbar && scope?.length === 1) && (
              <FilterField label="Cliente">
                {scope?.length === 1 ? (
                  <FixedCompany name={clientName} />
                ) : (
                  <input
                    value={clientQuery}
                    onChange={(event) => setClientQuery(event.target.value)}
                    placeholder="Nome da empresa"
                  />
                )}
              </FilterField>
            )}
            <FilterField label="Lote">
              <input
                value={lotQuery}
                onChange={(event) => setLotQuery(event.target.value)}
                placeholder="Número do lote"
              />
            </FilterField>
            <FilterField label="Período das validades">
              <SystemSelect
                value={window}
                onChange={(event) => {
                  setUrgency("all");
                  onWindowChange(event.target.value as ExpiryWindow);
                }}
              >
                {Object.entries(EXPIRY_WINDOW_NAMES).map(([value, name]) => (
                  <option key={value} value={value}>
                    {name}
                  </option>
                ))}
              </SystemSelect>
            </FilterField>
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t pt-4">
            <p className="flex min-w-0 flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
              <span>
                Aviso de “próximo de vencer”: {alertDays} dia{alertDays === 1 ? "" : "s"} de
                antecedência.
              </span>
              <button
                type="button"
                className="min-h-11 font-semibold text-primary underline-offset-2 hover:underline"
                onClick={onOpenAlertSettings}
              >
                Alterar
              </button>
            </p>
            <Button
              variant="ghost"
              className="min-h-11 text-xs"
              disabled={!hasFilters}
              onClick={clearFilters}
            >
              <X />
              Limpar filtros
            </Button>
          </div>
        </div>
      </div>
      {loadError && (
        <div role="alert" className="clients-error">
          <p className="font-semibold">Não foi possível consultar as validades</p>
          <p className="mt-2">{loadError}</p>
          <Button variant="outline" className="mt-3 min-h-11" onClick={onRefresh}>
            Tentar novamente
          </Button>
        </div>
      )}
      {!loadError && (loading || listing.total > 0 || urgency !== "all") && (
        <div className="validities-overview">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">Por vencimento</h2>
            <p role="status" className="text-xs text-muted-foreground">
              {loading
                ? "Consultando etiquetas…"
                : `${listing.total} etiqueta${listing.total === 1 ? "" : "s"} neste filtro`}
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {groups.map((group) => (
              <button
                key={group.key}
                type="button"
                className={`validity-metric validity-${group.tone}`}
                data-empty={counts[group.key as keyof typeof counts] ? undefined : ""}
                aria-pressed={urgency === group.key}
                disabled={
                  loading || (urgency !== group.key && !counts[group.key as keyof typeof counts])
                }
                aria-label={`Ver ${group.title.toLocaleLowerCase("pt-BR")}: ${counts[group.key as keyof typeof counts]} etiquetas`}
                onClick={() =>
                  setUrgency((previous) => (previous === group.key ? "all" : group.key))
                }
              >
                <div className="flex items-center justify-between gap-2">
                  <group.icon className="size-4" />
                  {urgency === group.key && <CheckCircle2 className="size-3.5" />}
                </div>
                <p className="mt-3 text-xs font-medium">
                  <span className="max-sm:hidden">{group.title}</span>
                  <span className="sm:hidden">{group.short}</span>
                </p>
                <strong className="mt-1 block text-3xl font-semibold tabular-nums">
                  {loading ? "—" : counts[group.key as keyof typeof counts]}
                </strong>
              </button>
            ))}
          </div>
          <p className="mt-3 flex items-start gap-2 text-xs leading-relaxed text-muted-foreground max-sm:hidden">
            <CheckCircle2 className="size-3.5 shrink-0 text-primary" />
            Somente etiquetas ativas com impressão confirmada. Toque em um grupo para filtrar a
            lista.
          </p>
        </div>
      )}
      {notice && (
        <p role="status" className="clients-notice flex items-start gap-2">
          <CheckCircle2 className="size-4 shrink-0" />
          {notice}
        </p>
      )}
      {!loading && invalid.length > 0 && (
        <p role="alert" className="clients-error">
          {invalid.length} etiqueta{invalid.length === 1 ? "" : "s"} com validade inválida. Confira
          os registros no histórico antes de dar baixa.
        </p>
      )}
      {loadError ? null : loading ? (
        <div role="status" className="space-y-4 rounded-2xl border bg-card p-5">
          <span className="sr-only">Consultando as validades…</span>
          {[0, 1, 2].map((row) => (
            <div key={row} aria-hidden="true" className="space-y-2">
              <div className="dashboard-skeleton h-4 w-1/2 rounded" />
              <div className="dashboard-skeleton h-3 w-3/4 rounded" />
            </div>
          ))}
        </div>
      ) : !rows.length ? (
        <div className="rounded-2xl border bg-card px-5 py-10 text-center">
          <Search className="mx-auto size-7 text-muted-foreground" />
          <h2 className="mt-4 text-base font-semibold">
            {hasFilters
              ? "Nenhuma etiqueta neste filtro"
              : "Nenhuma etiqueta ativa para acompanhar"}
          </h2>
          <p className="mt-2 text-sm text-muted-foreground">
            {hasFilters
              ? "Ajuste o período ou os termos de pesquisa."
              : "Etiquetas com impressão confirmada aparecerão aqui."}
          </p>
          {hasFilters && (
            <Button variant="outline" className="mt-5 min-h-11" onClick={clearFilters}>
              Limpar filtros
            </Button>
          )}
        </div>
      ) : (
        groups
          .filter((group) => group.items.length > 0)
          .map((group) => (
            <section
              key={group.key}
              id={`${id}-${group.key}`}
              className={`validity-group validity-${group.tone} overflow-hidden rounded-2xl border bg-card`}
            >
              <header className="flex items-start gap-3 border-b px-5 py-4">
                <span className="validity-group-icon grid size-9 shrink-0 place-items-center rounded-xl">
                  <group.icon className="size-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-semibold">{group.title}</h2>
                    <span className="validity-group-count">{group.items.length} nesta página</span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    {group.description}
                  </p>
                </div>
              </header>
              <div className="divide-y">
                {group.items.map((item) => (
                  <article
                    key={item.id}
                    className="validity-row grid min-w-0 gap-4 p-5 lg:grid-cols-[minmax(0,1fr)_auto]"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          className="validity-product text-left text-sm font-semibold"
                          onClick={() => onOpenLabel(item.id)}
                        >
                          {item.product_name}
                        </button>
                        <span className={`validity-time validity-${group.tone}`}>
                          {remainingTime(item, now)}
                        </span>
                      </div>
                      <p className="mt-1 break-words text-xs text-muted-foreground">
                        {item.client_name}
                        {item.lot_number ? ` · Lote ${item.lot_number}` : " · Sem lote informado"}
                      </p>
                      <div className="mt-3 flex flex-wrap items-start gap-x-5 gap-y-2 text-xs">
                        <p className="flex items-center gap-1.5 font-medium">
                          <CalendarClock className="size-3.5 shrink-0 text-muted-foreground" />
                          {dateText(expiryOf(item))}
                        </p>
                        <p className="text-muted-foreground">
                          Responsável: {item.responsible_name}
                        </p>
                        {item.storage_condition && (
                          <p className="text-muted-foreground">{item.storage_condition}</p>
                        )}
                      </div>
                      <p className="mt-2 text-xs text-muted-foreground">
                        Emitida em {dateText(new Date(item.issued_at))}
                        {(item.reprint_count ?? 0) > 0
                          ? ` · ${item.reprint_count} reimpressão(ões)`
                          : ""}
                      </p>
                    </div>
                    <div className="validity-actions flex flex-wrap items-center gap-2 lg:justify-end">
                      {group.key === "expired" && canDiscard && (
                        <Button
                          variant="outline"
                          className="min-h-11 text-xs text-destructive"
                          onClick={() => beginSettlement(item, "descartada")}
                        >
                          Descartar…
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        className="min-h-11 text-xs text-muted-foreground"
                        aria-label={`Detalhes de ${item.product_name}`}
                        onClick={() => onOpenLabel(item.id)}
                      >
                        <Eye />
                        Detalhes
                      </Button>
                      <Button
                        variant="outline"
                        className="min-h-11 text-xs"
                        disabled={saving}
                        aria-label={`Registrar baixa de ${item.product_name}`}
                        onClick={() => beginSettlement(item)}
                      >
                        <Package />
                        {group.key === "expired" && canDiscard ? "Outra baixa" : "Registrar baixa"}
                      </Button>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          ))
      )}
      {urgency !== "all" && (
        <Button variant="ghost" className="text-xs" onClick={() => setUrgency("all")}>
          <X />
          Remover filtro de urgência
        </Button>
      )}
      {!loadError && (
        <PaginationControls
          page={listing.page}
          size={listing.size}
          total={listing.total}
          loading={loading}
          onPageChange={listing.setPage}
          onSizeChange={listing.setSize}
          label="etiquetas"
        />
      )}
      <Dialog
        open={Boolean(target)}
        onOpenChange={(open) => {
          if (!open && !saving) {
            setTarget(null);
            setError("");
          }
        }}
      >
        <DialogContent
          className="client-dialog validity-dialog flex max-h-[90svh] w-[calc(100%_-_2rem)] max-w-lg flex-col gap-0 overflow-hidden rounded-2xl bg-card p-0"
          overlayClassName="bg-black/35"
          onEscapeKeyDown={(event) => {
            if (saving) event.preventDefault();
          }}
          onPointerDownOutside={(event) => {
            if (saving) event.preventDefault();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (returnFocus.current?.isConnected) returnFocus.current.focus();
            else filterInput.current?.focus();
          }}
        >
          <DialogHeader className="shrink-0 border-b px-5 py-5 pr-12 text-left">
            <DialogTitle>Registrar baixa</DialogTitle>
            <DialogDescription className="mt-2 text-xs leading-relaxed">
              Escolha o destino desta etiqueta. A baixa retira o registro da lista de validades
              ativas.
            </DialogDescription>
          </DialogHeader>
          <div className="min-h-0 flex-1 thin-scroll overflow-y-auto p-5">
            {target && (
              <div className="mb-5 rounded-xl border bg-muted/30 p-4">
                <h3 className="break-words text-sm font-semibold">{target.product_name}</h3>
                <p className="mt-1 text-xs text-muted-foreground">
                  {target.client_name}
                  {target.lot_number ? ` · Lote ${target.lot_number}` : ""}
                </p>
                <p className="mt-2 text-xs font-medium">Validade: {dateText(expiryOf(target))}</p>
              </div>
            )}
            <fieldset disabled={saving} className="space-y-2">
              <legend className="mb-3 text-xs font-medium">Destino da etiqueta</legend>
              {SETTLEMENTS.filter((choice) => canDiscard || choice.value !== "descartada").map(
                (choice) => (
                  <label
                    key={choice.value}
                    className={`validity-choice ${choice.value === "descartada" ? "validity-choice-discard" : ""}`}
                    data-selected={status === choice.value}
                  >
                    <input
                      type="radio"
                      name={`${id}-settlement`}
                      value={choice.value}
                      checked={status === choice.value}
                      onChange={() => setStatus(choice.value)}
                    />
                    <span className="min-w-0">
                      <strong className="block text-sm font-medium">{choice.name}</strong>
                      <span className="mt-1 block text-xs text-muted-foreground">
                        {choice.description}
                      </span>
                    </span>
                  </label>
                ),
              )}
            </fieldset>
            {status === "descartada" && (
              <DiscardReasonField
                code={reasonCode}
                note={reasonNote}
                onCode={setReasonCode}
                onNote={setReasonNote}
                disabled={saving}
              />
            )}
            {error && (
              <p role="alert" className="clients-error mt-4">
                {error}
              </p>
            )}
          </div>
          <div className="client-dialog-footer shrink-0 border-t px-5 py-4">
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="outline" disabled={saving} onClick={() => setTarget(null)}>
                Cancelar
              </Button>
              <Button
                className="dashboard-primary"
                disabled={
                  !status ||
                  saving ||
                  (status === "descartada" && !formatCloseReason(reasonCode, reasonNote))
                }
                onClick={() => void settle()}
              >
                {saving ? (
                  <>
                    <LoaderCircle className="animate-spin" />
                    Registrando…
                  </>
                ) : (
                  "Confirmar baixa"
                )}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
function FilterField({
  label,
  children,
}: {
  label: string;
  children: ReactElement<{ id?: string }>;
}) {
  const id = useId();
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-2 block text-xs font-medium">
        {label}
      </label>
      {cloneElement(children, { id })}
    </div>
  );
}
