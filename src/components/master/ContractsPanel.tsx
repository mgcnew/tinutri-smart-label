import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import { ContractOfferModal } from "./ContractOfferModal";
import { ContractEditor } from "./ContractEditor";
import { useCallback, useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Download, FileText, Plus, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SystemSelect } from "@/components/ui/system-select";
import { PageLoading, PaginationControls } from "@/components/PaginationControls";
import { useDebouncedValue, usePaginatedQuery } from "@/hooks/use-paginated-query";
import { errorMessage } from "@/lib/management";
import { searchPattern } from "@/lib/list-query";
import { displayDate } from "@/lib/billing";
import {
  contracts,
  downloadContract,
  printContract,
  CONTRACT_STATUS,
  type ServiceContract,
} from "@/lib/contracts";
import { MasterFilters, Heading, Field, Feedback } from "./Shared";
import { RemoteSelect } from "./RemoteSelect";
import { offerStage, STAGE_NAMES, type Offer } from "@/lib/contracting/domain";
import { PaymentNotifications } from "./PaymentNotifications";
export function ContractsPanel({
  initialClient = "",
  onClientChange,
  revision,
  part = "minutas",
}: {
  /** Subpágina de Contratos: minutas ou o acompanhamento dos pagamentos no Asaas. */
  part?: "minutas" | "pagamentos";
  initialClient?: string;
  /** Empresa em foco no topo: o filtro de empresa desta tela passa a trocá-la. */
  onClientChange?: (id: string) => void;
  revision: number;
}) {
  const [client, setLocalClient] = useState(initialClient);
  const setClient = (id: string) => (onClientChange ?? setLocalClient)(id);
  useEffect(() => setLocalClient(initialClient), [initialClient]);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [editing, setEditing] = useState<ServiceContract | null | undefined>(undefined);
  const [offering, setOffering] = useState<ServiceContract | null>(null);
  const [notice, setNotice] = useState("");
  const term = useDebouncedValue(search.trim());
  const load = useCallback(
    async (offset: number, size: number, signal: AbortSignal) => {
      let query = contracts
        .from("service_contracts")
        .select("*", { count: "exact" })
        .order("created_at", { ascending: false })
        .order("id")
        .range(offset, offset + size - 1)
        .abortSignal(signal);
      if (client) query = query.eq("client_id", client);
      if (status) query = query.eq("status", status as ServiceContract["status"]);
      if (term) query = query.filter("title", "imatch", searchPattern(term));
      const { data, error, count } = await query;
      if (error) throw new Error(errorMessage(error));
      if (count === null) throw new Error("Contagem indisponível.");
      const rows = data ?? [];
      // A situação da contratação por link (a mais recente de cada minuta) vale mais que "Rascunho".
      type OfferRow = Pick<
        Offer,
        | "contract_id"
        | "revoked_at"
        | "expires_at"
        | "signature_status"
        | "payment_status"
        | "activated_at"
      >;
      const offers = rows.length
        ? await (contracts as unknown as SupabaseClient)
            .from("contract_offers")
            .select(
              "contract_id,revoked_at,expires_at,signature_status,payment_status,activated_at",
            )
            .in(
              "contract_id",
              rows.map((row) => row.id),
            )
            .order("created_at", { ascending: false })
            .abortSignal(signal)
        : { data: [] };
      const latest = new Map<string, OfferRow>();
      for (const offer of (offers.data ?? []) as OfferRow[])
        if (!latest.has(offer.contract_id)) latest.set(offer.contract_id, offer);
      return {
        rows: rows.map((row) => {
          const offer = latest.get(row.id);
          return {
            ...row,
            stage: offer ? offerStage(offer) : null,
            stageError: "error" in offers && !!offers.error,
          };
        }),
        total: count,
      };
    },
    [client, status, term],
  );
  const listing = usePaginatedQuery(JSON.stringify([client, status, term]), load, revision);
  if (part === "pagamentos")
    return (
      <section className="space-y-6">
        <Heading
          title="Pagamentos"
          description="Retornos do Asaas sobre as contratações por link. Retome aqui uma conferência interrompida."
        />
        <PaymentNotifications defaultOpen />
      </section>
    );
  return (
    <section className="space-y-6">
      <Heading
        title="Contratos"
        description="Minutas, assinaturas e ativação."
        action={
          <Button className="dashboard-primary" onClick={() => setEditing(null)}>
            <Plus />
            Gerar contrato
          </Button>
        }
      />
      <MasterFilters
        search={
          <Field label="Título">
            <input
              placeholder="Buscar minuta"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </Field>
        }
        filters={[client, status]}
        reset={() => {
          setSearch("");
          setClient("");
          setStatus("");
        }}
      >
        <RemoteSelect label="Empresa" value={client} onChange={setClient} />

        <Field label="Situação da minuta">
          <SystemSelect value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Todas as situações</option>
            {Object.entries(CONTRACT_STATUS).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </SystemSelect>
        </Field>
      </MasterFilters>
      <Feedback notice={notice} />
      {listing.loading || listing.error ? (
        <PageLoading error={listing.error} retry={listing.reload} />
      ) : !listing.rows.length ? (
        <div className="rounded-2xl border bg-card p-10 text-center">
          <FileText className="mx-auto size-8 text-muted-foreground" />
          <h2 className="mt-4 font-semibold">Nenhuma minuta encontrada</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Selecione uma empresa em “Gerar contrato” para preparar o documento completo, ou ajuste
            os filtros.
          </p>
        </div>
      ) : (
        <div className="master-records">
          {listing.rows.map((row) => (
            <article key={row.id} className="rounded-2xl border bg-card p-5">
              <div className="flex flex-wrap justify-between gap-3">
                <h2 className="break-words font-semibold">{row.title}</h2>
                <span
                  className={
                    row.stageError || row.stage === "expired" || row.stage === "revoked"
                      ? "master-tag is-orange"
                      : row.stage === "active"
                        ? "master-tag is-green"
                        : "master-tag"
                  }
                >
                  {row.stageError
                    ? "Link indisponível"
                    : row.stage
                      ? STAGE_NAMES[row.stage]
                      : CONTRACT_STATUS[row.status]}
                </span>
              </div>
              {row.company_snapshot &&
                typeof row.company_snapshot === "object" &&
                !Array.isArray(row.company_snapshot) &&
                typeof row.company_snapshot.name === "string" && (
                  <p className="mt-2 text-sm text-muted-foreground">{row.company_snapshot.name}</p>
                )}
              <p className="mt-2 text-xs text-muted-foreground">
                Criada em {displayDate(row.created_at)} · Atualizada em{" "}
                {displayDate(row.updated_at)}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Button variant="outline" onClick={() => setOffering(row)}>
                  {row.stage
                    ? {
                        signature: "Conferir assinatura",
                        payment: "Conferir pagamento",
                        activation: "Conferir ativação",
                        expired: "Revisar link expirado",
                        revoked: "Revisar link revogado",
                        active: "Ver contratação",
                      }[row.stage]
                    : "Contratação por link"}
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost">Mais ações</Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onSelect={() => setEditing(row)}>
                      Abrir e revisar
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onSelect={() => {
                        if (!printContract(row))
                          setNotice(
                            "Permita a abertura da janela de impressão no navegador e tente novamente.",
                          );
                      }}
                    >
                      <Printer />
                      Imprimir / PDF
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => downloadContract(row)}>
                      <Download />
                      Baixar minuta
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </article>
          ))}
        </div>
      )}
      <PaginationControls
        page={listing.page}
        size={listing.size}
        total={listing.total}
        loading={listing.loading}
        onPageChange={listing.setPage}
        onSizeChange={listing.setSize}
      />
      {offering && (
        <ContractOfferModal
          contract={offering}
          onClose={() => {
            setOffering(null);
            listing.reload();
          }}
        />
      )}
      {editing !== undefined && (
        <ContractEditor
          record={editing}
          initialClient={client}
          onClose={() => setEditing(undefined)}
          onSaved={(savedClient) => {
            setEditing(undefined);
            setNotice("Minuta salva.");
            // Minuta de outra empresa: a lista passa a mostrar essa empresa em vez de esconder a minuta.
            if (client && savedClient !== client) setClient(savedClient);
            else listing.reload();
          }}
        />
      )}
    </section>
  );
}
