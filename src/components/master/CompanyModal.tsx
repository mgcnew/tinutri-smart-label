import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { contracts, CONTRACT_STATUS } from "@/lib/contracts";
import { offerStage, STAGE_NAMES } from "@/lib/contracting/domain";
import type { SupabaseClient } from "@supabase/supabase-js";
import { billingPlan, money, displayDate, SUBSCRIPTION_STATUS } from "@/lib/billing";
import { useBillingPrices } from "@/lib/billing-prices";
import { equipmentOffer, equipmentSummary } from "@/lib/equipment";
import { useEquipmentModels } from "@/lib/equipment-models";
import { useCallback, useState } from "react";
import { Button } from "@/components/ui/button";
import { ClientQrCard } from "@/components/ClientQrCard";
import { PageLoading } from "@/components/PaginationControls";
import { usePaginatedQuery } from "@/hooks/use-paginated-query";
import { management, errorMessage, type Company, type Summary } from "@/lib/management";
import { supabase } from "@/integrations/supabase/client";
import { MasterModal, Feedback } from "./Shared";
import { summaryArgs } from "@/lib/management";
export function CompanyModal({
  company,
  revision,
  onClose,
  onEdit,
  onSection,
  onChanged,
  onActivity,
}: {
  company: Company;
  revision: number;
  onClose: () => void;
  onEdit: () => void;
  onSection: (
    section:
      "usuarios" | "atividades" | "acompanhamento" | "contratos" | "atrasadas" | "assinaturas",
  ) => void;
  onChanged: () => void;
  onActivity: (
    action: string,
    client: string | null,
    entity: string,
    id: string,
    name: string,
    before: Record<string, unknown>,
    after: Record<string, unknown>,
  ) => Promise<void>;
}) {
  const { prices } = useBillingPrices();
  const plan = billingPlan(company.plan, prices, company.custom_monthly_cents);
  const { models } = useEquipmentModels();
  const equipment = equipmentOffer(company, models);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const load = useCallback(
    async (_offset: number, _size: number, signal: AbortSignal) => {
      const { data, error } = await management
        .rpc("master_summary", summaryArgs(company.id))
        .abortSignal(signal);
      if (error) throw new Error(errorMessage(error));
      const result = data as unknown as Summary;
      if (
        !result ||
        ![
          result.expired,
          result.today,
          result.three,
          result.seven,
          result.overdue,
          result.open,
          result.products,
          result.team,
        ].every(Number.isFinite)
      )
        throw new Error("Resumo incompleto.");
      return { rows: [result], total: 1 };
    },
    [company.id],
  );
  const query = usePaginatedQuery(company.id, load, revision);
  const summary = query.rows[0];
  const status = company.status === "ativa" ? "suspensa" : "ativa";
  const change = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const { data, error } = await supabase
        .from("clients")
        .update({ status, active: status === "ativa" })
        .eq("id", company.id)
        .eq("status", company.status)
        .select("id")
        .maybeSingle();
      if (error || !data)
        throw new Error("Não foi possível alterar a situação. Atualize a ficha e tente novamente.");
      await onActivity(
        status === "suspensa" ? "cliente_suspenso" : "cliente_reativado",
        company.id,
        "client",
        company.id,
        company.name,
        { status: company.status },
        { status },
      );
      onChanged();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível alterar a situação.");
    } finally {
      setBusy(false);
    }
  };
  const labelsLoad = useCallback(
    async (_offset: number, _size: number, signal: AbortSignal) => {
      const [active, last] = await Promise.all([
        supabase
          .from("issued_labels")
          .select("id", { count: "exact", head: true })
          .eq("client_id", company.id)
          .eq("label_status", "ativa")
          .eq("print_status", "confirmada")
          .abortSignal(signal),
        supabase
          .from("issued_labels")
          .select("issued_at")
          .eq("client_id", company.id)
          .eq("print_status", "confirmada")
          .order("issued_at", { ascending: false })
          .limit(1)
          .abortSignal(signal),
      ]);
      if (active.error || last.error || active.count === null)
        throw new Error("Não foi possível consultar as emissões.");
      return { rows: [{ active: active.count, last: last.data?.[0]?.issued_at }], total: 1 };
    },
    [company.id],
  );
  const labels = usePaginatedQuery(company.id, labelsLoad, revision);
  const contractLoad = useCallback(
    async (_offset: number, _size: number, signal: AbortSignal) => {
      const { data, error } = await contracts
        .from("service_contracts")
        .select("id,title,status")
        .eq("client_id", company.id)
        .order("created_at", { ascending: false })
        .order("id")
        .limit(1)
        .abortSignal(signal);
      if (error) throw new Error(errorMessage(error));
      const latest = data?.[0];
      if (!latest) return { rows: [], total: 0 };
      const result = await (contracts as unknown as SupabaseClient)
        .from("contract_offers")
        .select("revoked_at,expires_at,signature_status,payment_status,activated_at")
        .eq("contract_id", latest.id)
        .order("created_at", { ascending: false })
        .limit(1)
        .abortSignal(signal);
      const offer = result.data?.[0];
      const stage = result.error
        ? "Etapa do link indisponível"
        : offer
          ? STAGE_NAMES[offerStage(offer)]
          : CONTRACT_STATUS[latest.status];
      return { rows: [{ title: latest.title, stage }], total: 1 };
    },
    [company.id],
  );
  const commercial = usePaginatedQuery(company.id, contractLoad, revision);
  const latest = commercial.rows[0];
  const usage = labels.rows[0];
  const url = (panel: string, period?: string) =>
    "/?empresa=" + company.id + "&painel=" + panel + (period ? "&janela=" + period : "");
  const subscription =
    SUBSCRIPTION_STATUS[company.subscription_status as keyof typeof SUBSCRIPTION_STATUS] ??
    "Aguardando revisão comercial";
  const periods = [
    ["Vencidas", "expired"],
    ["Vencem hoje", "today"],
    ["Próximos 3 dias", "three"],
    ["De 4 a 7 dias", "seven"],
  ] as const;
  return (
    <MasterModal
      open
      onClose={onClose}
      busy={busy}
      wide
      title={company.name}
      description={[
        company.status?.toUpperCase(),
        company.cnpj,
        [company.city, company.state].filter(Boolean).join(" / "),
      ]
        .filter(Boolean)
        .join(" · ")}
      footer={
        confirm ? (
          <div className="space-y-3">
            <p role="alert" className="text-sm">
              {status === "suspensa"
                ? "Suspender bloqueia a operação desta empresa. Confirma a alteração?"
                : "Reativar libera a operação desta empresa. Confirma a alteração?"}
            </p>
            <Feedback error={error} />
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => {
                  setConfirm(false);
                  setError("");
                }}
              >
                Cancelar
              </Button>
              <Button
                variant={status === "suspensa" ? "destructive" : "default"}
                disabled={busy}
                onClick={() => void change()}
              >
                Confirmar alteração
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" onClick={onClose}>
              Fechar
            </Button>
            <Button onClick={onEdit}>Editar empresa</Button>
          </div>
        )
      }
    >
      <div inert={confirm}>
        <Tabs defaultValue="geral" className="text-sm">
          <TabsList
            aria-label="Ficha da empresa"
            className="grid h-auto w-full grid-cols-2 sm:grid-cols-4"
          >
            {["Visão geral", "Operação", "Equipe", "Comercial"].map((name, i) => (
              <TabsTrigger
                key={name}
                value={["geral", "operacao", "equipe", "comercial"][i]}
                className="min-h-11 px-1 data-[state=active]:text-primary"
              >
                {name}
              </TabsTrigger>
            ))}
          </TabsList>
          <TabsContent value="geral" className="mt-5 space-y-5">
            <section>
              <h3 className="mb-2 font-semibold">Prioridades de hoje</h3>
              {query.loading || query.error ? (
                <PageLoading error={query.error} retry={query.reload} />
              ) : (
                summary && (
                  <div className="divide-y rounded-xl border">
                    {summary.expired > 0 && (
                      <a
                        className="flex min-h-12 items-center justify-between px-4 font-medium text-destructive"
                        href={url("validades", "expired")}
                      >
                        Etiquetas vencidas <span>{summary.expired} →</span>
                      </a>
                    )}
                    {summary.today > 0 && (
                      <a
                        className="flex min-h-12 items-center justify-between px-4 font-medium"
                        href={url("validades", "today")}
                      >
                        Vencem hoje <span>{summary.today} →</span>
                      </a>
                    )}
                    {summary.overdue > 0 && (
                      <button
                        className="flex min-h-12 w-full items-center justify-between px-4 font-medium"
                        onClick={() => onSection("atrasadas")}
                      >
                        Prazos atrasados <span>{summary.overdue} →</span>
                      </button>
                    )}
                    {!summary.expired && !summary.today && !summary.overdue && (
                      <p className="p-4 text-muted-foreground">
                        Sem etiquetas vencidas ou vencendo hoje e sem prazos atrasados.
                      </p>
                    )}
                  </div>
                )
              )}
            </section>
            <dl className="grid gap-4 sm:grid-cols-2">
              {[
                ["Razão social", company.legal_name || company.name],
                ["Contato", company.responsible_name],
                ["E-mail", company.email],
                ["Telefone", company.phone],
                ["Endereço", company.address],
                [
                  "Nutricionista",
                  company.nutritionists?.join(", ") || "Consultar vínculos na carteira",
                ],
                ["Plano", plan?.name ?? company.plan],
                ["Assinatura", subscription],
              ].map(([name, value]) => (
                <div key={name}>
                  <dt className="text-xs text-muted-foreground">{name}</dt>
                  <dd className="mt-1 break-words font-medium">{value || "Não informado"}</dd>
                </div>
              ))}
            </dl>
            <div className="grid gap-2 sm:grid-cols-2">
              <Button variant="outline" onClick={() => onSection("acompanhamento")}>
                Acompanhamento {summary && " · " + summary.open + " em aberto"}
              </Button>
              <Button variant="outline" onClick={() => onSection("atividades")}>
                Atividades da empresa
              </Button>
            </div>
            <details className="border-t pt-3">
              <summary className="cursor-pointer py-2 text-muted-foreground">
                Acesso da empresa
              </summary>
              <Button variant="outline" disabled={confirm} onClick={() => setConfirm(true)}>
                {status === "ativa" ? "Reativar empresa" : "Suspender empresa"}
              </Button>
            </details>
          </TabsContent>
          <TabsContent value="operacao" className="mt-5 space-y-4">
            {labels.loading || labels.error ? (
              <PageLoading error={labels.error} retry={labels.reload} />
            ) : (
              usage && (
                <div className="rounded-xl bg-muted/50 p-4">
                  <strong className="text-2xl">{usage.active}</strong>{" "}
                  {usage.active === 1
                    ? "etiqueta ativa confirmada"
                    : "etiquetas ativas confirmadas"}
                  <p className="mt-1 text-xs text-muted-foreground">
                    Última emissão confirmada ·{" "}
                    {usage.last ? new Date(usage.last).toLocaleString("pt-BR") : "Nenhuma"}
                  </p>
                </div>
              )
            )}
            {query.loading || query.error ? (
              <PageLoading error={query.error} retry={query.reload} />
            ) : (
              summary && (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {periods.map(([title, key]) => (
                    <a
                      key={key}
                      href={url("validades", key)}
                      className="rounded-xl border p-3 hover:border-primary"
                    >
                      <strong className="block text-xl">{summary[key]}</strong>
                      {title}
                    </a>
                  ))}
                </div>
              )
            )}
            <div className="grid gap-2 sm:grid-cols-2">
              {[
                ["emit", "Emitir etiqueta"],
                ["validades", "Todas as validades"],
                ["products", "Produtos ativos" + (summary ? " · " + summary.products : "")],
                ["history", "Histórico"],
              ].map(([id, name]) => (
                <Button key={id} asChild variant="outline">
                  <a href={url(id)}>{name}</a>
                </Button>
              ))}
            </div>
            {company.public_code && (
              <ClientQrCard clientName={company.name} publicCode={company.public_code} />
            )}
          </TabsContent>
          <TabsContent value="equipe" className="mt-5 space-y-4">
            <section className="rounded-xl border p-4">
              <h3 className="font-semibold">
                Colaboradores ativos {summary && "· " + summary.team}
              </h3>
              <p className="mb-3 mt-1 text-muted-foreground">
                Responsáveis que aparecem nas etiquetas.
              </p>
              <Button asChild variant="outline">
                <a href={url("team")}>Ver colaboradores</a>
              </Button>
            </section>
            <section className="rounded-xl border p-4">
              <h3 className="font-semibold">Usuários e convites</h3>
              <p className="mb-3 mt-1 text-muted-foreground">
                Contas com acesso ao sistema e suas permissões.
              </p>
              <Button variant="outline" onClick={() => onSection("usuarios")}>
                Gerenciar acessos
              </Button>
            </section>
          </TabsContent>
          <TabsContent value="comercial" className="mt-5 space-y-4">
            <section className="rounded-xl border p-4">
              <h3 className="font-semibold">Contrato mais recente</h3>
              {commercial.loading || commercial.error ? (
                <PageLoading error={commercial.error} retry={commercial.reload} />
              ) : latest ? (
                <>
                  <p className="mt-2 break-words">{latest.title}</p>
                  <p className="font-medium text-primary">{latest.stage}</p>
                </>
              ) : (
                <p>Nenhum contrato cadastrado.</p>
              )}
              <Button className="mt-3" onClick={() => onSection("contratos")}>
                Abrir contratos
              </Button>
            </section>
            <section className="space-y-2 rounded-xl border p-4">
              <h3 className="font-semibold">
                {plan?.name ?? company.plan} · {subscription}
              </h3>
              <p>Adesão · {displayDate(company.subscription_started_on)}</p>
              {plan && (
                <p>
                  {money(plan.totalCents)} por ciclo · {money(plan.monthlyCents)}/mês{" "}
                  {plan.negotiated && " · negociado"}
                </p>
              )}
              <p>
                Equipamento contratado · {equipment ? equipmentSummary(equipment) : "Não informado"}
              </p>
              <Button variant="outline" onClick={() => onSection("assinaturas")}>
                Gerenciar assinatura
              </Button>
            </section>
          </TabsContent>
        </Tabs>
      </div>
    </MasterModal>
  );
}
