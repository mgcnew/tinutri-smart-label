import { masterSearch } from "@/lib/workspace-search";
import { SubscriptionsPanel } from "@/components/master/SubscriptionsPanel";
import { ContractsPanel } from "@/components/master/ContractsPanel";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import {
  LayoutDashboard,
  FileText,
  Building2,
  Users,
  BriefcaseBusiness,
  ClipboardList,
  History,
  Settings,
  LogOut,
  Menu,
  ArrowLeft,
  Megaphone,
  RefreshCw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { PageLoading } from "@/components/PaginationControls";
import { supabase } from "@/integrations/supabase/client";
import { ClientsPanel } from "@/components/ClientsPanel";
import { AuditActionDetails } from "@/components/AuditActionDetails";
import { OverviewPanel } from "@/components/master/OverviewPanel";
import { UsersPanel } from "@/components/master/UsersPanel";
import { PortfolioPanel } from "@/components/master/PortfolioPanel";
import { CarePanel } from "@/components/master/CarePanel";
import { ActivitiesPanel } from "@/components/master/ActivitiesPanel";
import { CompanyModal } from "@/components/master/CompanyModal";
import { ReportModal } from "@/components/master/ReportModal";
import { SettingsPanel } from "@/components/master/SettingsPanel";
import { Heading } from "@/components/master/Shared";
import type { Company } from "@/lib/management";
import type { RecentAction } from "@/lib/dashboard";
import logo from "@/assets/tinutri-mark.webp";
import { UserAvatar } from "@/components/UserAvatar";
import { CompanyPicker } from "@/components/CompanyPicker";
import { DesktopSidebar, SidebarNav, type SidebarEntry } from "@/components/SidebarNav";
import { loadCompanyFocus, saveCompanyFocus } from "@/lib/company-focus";
export const Route = createFileRoute("/admin")({
  validateSearch: masterSearch,
  head: () => ({ meta: [{ title: "Área Master · TiNutri Smart Label®" }] }),
  component: AdminMaster,
});
const sections = [
  { id: "visao", name: "Visão geral", icon: LayoutDashboard },
  { id: "empresas", name: "Empresas", icon: Building2 },
  { id: "contratos", name: "Contratos", icon: FileText },
  { id: "usuarios", name: "Usuários", icon: Users },
  { id: "carteira", name: "Carteira", icon: BriefcaseBusiness },
  { id: "acompanhamento", name: "Acompanhamento", icon: ClipboardList },
  { id: "atividades", name: "Atividades", icon: History },
  { id: "configuracoes", name: "Configurações", icon: Settings },
] as const;
type Section = (typeof sections)[number]["id"];
// Subpáginas que antes eram abas dentro das páginas; agora ficam no menu lateral.
const COMPANY_VIEWS = [
  ["cadastro", "Cadastro e acessos", "Cadastros, acessos e responsáveis de cada empresa."],
  [
    "assinaturas",
    "Assinaturas",
    "Plano, situação comercial, valor negociado e impressora de cada empresa.",
  ],
  ["planos", "Planos e valores", "Tabela de preços usada nos contratos novos."],
  ["impressoras", "Impressoras", "Catálogo de impressoras para comodato ou venda junto do plano."],
] as const;
type CompanyView = (typeof COMPANY_VIEWS)[number][0];
const isCompanyView = (value: unknown): value is CompanyView =>
  COMPANY_VIEWS.some(([id]) => id === value);
const CONTRACT_VIEWS = [
  ["minutas", "Minutas"],
  ["pagamentos", "Pagamentos"],
] as const;
type ContractView = (typeof CONTRACT_VIEWS)[number][0];
function AdminMaster() {
  const entry = Route.useSearch();
  const [gate, setGate] = useState<"loading" | "authorized" | "denied" | "error">("loading");
  const [user, setUser] = useState({ id: "", name: "" });
  const [tab, setTab] = useState<Section>(entry.secao ?? "visao");
  const [companyView, setCompanyView] = useState<CompanyView>(
    isCompanyView(entry.aba) ? entry.aba : "cadastro",
  );
  const [contractView, setContractView] = useState<ContractView>(
    entry.aba === "pagamentos" ? "pagamentos" : "minutas",
  );
  const [revision, setRevision] = useState(0);
  const [drawer, setDrawer] = useState(false);
  const [report, setReport] = useState(false);
  const [company, setCompany] = useState<Company | null>(null);
  // Empresa em foco no topo, a mesma do app; vazio = todas.
  const [context, setContextState] = useState("");
  const [companies, setCompanies] = useState<{ id: string; name: string }[]>([]);
  const [companyFilter, setCompanyFilter] = useState<
    "all" | "ativa" | "sem_responsavel" | "suspensa"
  >("all");
  const [focusedCompany, setFocusedCompany] = useState<string | null>(entry.empresa ?? null);
  const [focusedUser, setFocusedUser] = useState<string | null>(null);
  const [focusedCare, setFocusedCare] = useState<string | null>(null);
  const [careFilter, setCareFilter] = useState("all");
  const [audit, setAudit] = useState<RecentAction | null>(null);
  const [warning, setWarning] = useState("");
  const [logoutBusy, setLogoutBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (entry.secao) setTab(entry.secao);
    if (isCompanyView(entry.aba)) setCompanyView(entry.aba);
    if (entry.aba === "minutas" || entry.aba === "pagamentos") setContractView(entry.aba);
    if (entry.empresa) {
      setTab("empresas");
      setCompanyView("cadastro");
      setCompanyFilter("all");
      setFocusedCompany(entry.empresa);
    }
  }, [entry.secao, entry.empresa, entry.aba]);
  useEffect(() => {
    let alive = true;
    const controller = new AbortController();
    const timeout = setTimeout(() => {
      controller.abort();
      if (alive) setGate("error");
    }, 20000);
    setGate("loading");
    void (async () => {
      try {
        const { data, error } = await supabase.auth.getUser();
        if (controller.signal.aborted) throw new Error("Timeout");
        if (error && error.name !== "AuthSessionMissingError") throw error;
        if (!data.user) {
          if (alive) setGate("denied");
          return;
        }
        const [role, profile] = await Promise.all([
          supabase
            .from("user_roles")
            .select("role")
            .eq("user_id", data.user.id)
            .abortSignal(controller.signal)
            .maybeSingle(),
          supabase
            .from("profiles")
            .select("name")
            .eq("user_id", data.user.id)
            .abortSignal(controller.signal)
            .maybeSingle(),
        ]);
        if (role.error || profile.error || controller.signal.aborted)
          throw role.error ?? profile.error ?? new Error("Timeout");
        if (!alive) return;
        setUser({
          id: data.user.id,
          name: profile.data?.name ?? data.user.email ?? "Administrador",
        });
        setGate(
          ["admin", "admin_master"].includes(String(role.data?.role)) ? "authorized" : "denied",
        );
      } catch {
        if (alive) setGate("error");
      } finally {
        clearTimeout(timeout);
      }
    })();
    return () => {
      alive = false;
      controller.abort();
      clearTimeout(timeout);
    };
  }, [retry]);
  useEffect(() => {
    if (gate !== "authorized") return;
    let alive = true;
    void supabase
      .from("clients")
      .select("id,name")
      .order("name")
      .order("id")
      .then(({ data }) => {
        if (!alive || !data) return;
        setCompanies(data);
        const saved = loadCompanyFocus(user.id);
        if (saved && data.some((item) => item.id === saved))
          setContextState((current) => current || saved);
        else if (saved) saveCompanyFocus(user.id, "");
      });
    return () => {
      alive = false;
    };
  }, [gate, user.id]);
  const setContext = useCallback(
    (id: string) => {
      setContextState(id);
      saveCompanyFocus(user.id, id);
    },
    [user.id],
  );
  const changed = useCallback(() => setRevision((value) => value + 1), []);
  const focusHandled = useCallback(() => setFocusedCompany(null), []);
  const activity = useCallback(
    async (
      action: string,
      client: string | null,
      entity: string,
      id: string,
      name: string,
      before: Record<string, unknown>,
      after: Record<string, unknown>,
    ) => {
      try {
        const { error } = await supabase.from("activity_logs").insert({
          user_id: user.id,
          user_name: user.name,
          client_id: client,
          action,
          entity_type: entity,
          entity_id: id,
          metadata: { name, before, after } as never,
        });
        if (error) throw error;
      } catch {
        setWarning("A alteração foi salva, mas não foi possível registrar esta ação no histórico.");
      }
    },
    [user.id, user.name],
  );
  const inspect = useCallback((record: Company) => setCompany(record), []);
  const openCompany = async (id: string) => {
    const { data, error } = await supabase.from("clients").select("*").eq("id", id).maybeSingle();
    if (error || !data) setWarning("Não foi possível abrir a empresa.");
    else setCompany(data);
  };
  const navigate = (id: Section) => {
    setTab(id);
    setDrawer(false);
    setFocusedCare(null);
    setFocusedUser(null);
  };
  const exit = async () => {
    if (logoutBusy) return;
    setLogoutBusy(true);
    try {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      window.location.assign("/");
    } catch {
      setWarning("Não foi possível encerrar a sessão. Tente novamente.");
      setLogoutBusy(false);
    }
  };
  const entries: SidebarEntry[] = sections.map((item) => {
    const entry: SidebarEntry = {
      id: item.id,
      label: item.name,
      icon: item.icon,
      selected: tab === item.id,
      onSelect: () => navigate(item.id),
    };
    if (item.id === "empresas")
      entry.children = COMPANY_VIEWS.map(([id, label]) => ({
        id,
        label,
        selected: tab === "empresas" && companyView === id,
        onSelect: () => {
          setCompanyView(id);
          navigate("empresas");
        },
      }));
    if (item.id === "contratos")
      entry.children = CONTRACT_VIEWS.map(([id, label]) => ({
        id,
        label,
        selected: tab === "contratos" && contractView === id,
        onSelect: () => {
          setContractView(id);
          navigate("contratos");
        },
      }));
    return entry;
  });
  const menu = (inSheet: boolean) => (
    <nav
      aria-label="Seções da Área Master"
      className="min-h-0 flex-1 space-y-2 thin-scroll overflow-y-auto"
    >
      <SidebarNav entries={entries.slice(0, 4)} inSheet={inSheet} />
      <div className="mx-3 border-t" />
      <SidebarNav entries={entries.slice(4)} inSheet={inSheet} />
    </nav>
  );
  const actions = (
    <div className="workspace-sidebar-actions mt-5 space-y-2 border-t pt-4">
      {/* O mural mora no app, onde o Master também publica para clientes e nutricionistas. */}
      <Button asChild variant="ghost" className="workspace-nav-item h-11 w-full justify-start">
        <a href="/?painel=mural" title="Mural">
          <Megaphone />
          <span>Mural</span>
        </a>
      </Button>
      <Button asChild variant="ghost" className="workspace-nav-item h-11 w-full justify-start">
        <Link to="/" title="Voltar ao app">
          <ArrowLeft />
          <span>Voltar ao app</span>
        </Link>
      </Button>
      <Button
        variant="ghost"
        disabled={logoutBusy}
        className="workspace-nav-item h-11 w-full justify-start"
        title="Sair"
        onClick={() => void exit()}
      >
        <LogOut />
        <span>{logoutBusy ? "Saindo…" : "Sair"}</span>
      </Button>
    </div>
  );
  if (gate !== "authorized")
    return (
      <main className="grid min-h-[80svh] place-items-center p-5">
        <section className="w-full max-w-md rounded-2xl border bg-card p-6">
          {gate === "loading" ? (
            <p role="status">Verificando acesso à Área Master…</p>
          ) : gate === "error" ? (
            <PageLoading
              error="Não foi possível verificar seu acesso."
              retry={() => setRetry((value) => value + 1)}
            />
          ) : (
            <>
              <h1 className="text-xl font-semibold">Acesso restrito</h1>
              <p className="mt-3 text-sm text-muted-foreground">
                Esta área é destinada à administração TiNutri. O acompanhamento da nutricionista
                está disponível no app, conforme sua carteira.
              </p>
              <Button asChild variant="outline" className="mt-5">
                <Link to="/">Voltar ao app</Link>
              </Button>
            </>
          )}
        </section>
      </main>
    );
  return (
    <div className="workspace-shell master-workspace min-h-screen bg-background">
      <header className="workspace-header sticky top-0 z-30 border-b px-4 sm:px-6">
        <div className="workspace-topbar flex items-center gap-3">
          <div className="lg:hidden">
            <Sheet open={drawer} onOpenChange={setDrawer}>
              <SheetTrigger asChild>
                <Button variant="ghost" size="icon" aria-label="Abrir menu master">
                  <Menu />
                </Button>
              </SheetTrigger>
              <SheetContent side="bottom" className="menu-sheet flex flex-col">
                <SheetHeader className="mb-5 border-b pb-5 text-left">
                  <SheetTitle>Gestão TiNutri</SheetTitle>
                </SheetHeader>
                {menu(true)}
                {actions}
              </SheetContent>
            </Sheet>
          </div>
          <img src={logo} alt="TiNutri" width={36} height={36} className="size-9 rounded-lg" />
          <span className="text-sm font-semibold max-sm:hidden">Área Master</span>
          {companies.length > 1 && (
            <CompanyPicker
              companies={companies}
              value={context}
              onChange={setContext}
              allOnly={
                (tab === "empresas" && companyView !== "assinaturas") ||
                tab === "carteira" ||
                tab === "configuracoes"
              }
            />
          )}
          <Button
            variant="ghost"
            size="icon"
            className="ml-auto shrink-0"
            aria-label="Atualizar dados"
            title="Atualizar dados"
            onClick={changed}
          >
            <RefreshCw />
          </Button>
          <div className="workspace-user flex min-w-0 items-center gap-2">
            <UserAvatar userId={user.id} name={user.name} editable />
            {/* No celular o topo fica com o seletor de empresa; nome e papel vão só no computador. */}
            <div className="min-w-0 max-sm:hidden">
              <p className="truncate text-xs font-medium">{user.name}</p>
              <p className="text-xs text-muted-foreground">Admin Master</p>
            </div>
          </div>
        </div>
      </header>
      <div className="workspace-layout flex">
        <DesktopSidebar>
          {menu(false)}
          {actions}
        </DesktopSidebar>
        <main className="workspace-main min-w-0 flex-1">
          {warning && (
            <p role="alert" className="clients-error mb-5">
              {warning}
            </p>
          )}
          {tab === "visao" && (
            <OverviewPanel
              client={context}
              clientName={companies.find((item) => item.id === context)?.name}
              revision={revision}
              onAction={setAudit}
              onCompanies={(filter) => {
                setCompanyView("cadastro");
                setCompanyFilter(filter);
                setTab("empresas");
              }}
              onCare={(filter) => {
                setCareFilter(filter);
                setTab("acompanhamento");
              }}
              onUsers={() => navigate("usuarios")}
              onReport={() => setReport(true)}
              onExpiry={(value) =>
                window.location.assign(
                  `/?painel=validades&janela=${value}${context ? `&empresa=${context}` : ""}`,
                )
              }
            />
          )}{" "}
          {tab === "empresas" && (
            <section className="space-y-6">
              {companyView !== "cadastro" && companyView !== "impressoras" && (
                <Heading
                  title={COMPANY_VIEWS.find(([id]) => id === companyView)?.[1] ?? "Empresas"}
                  description={COMPANY_VIEWS.find(([id]) => id === companyView)?.[2] ?? ""}
                />
              )}
              {companyView === "cadastro" ? (
                <ClientsPanel
                  master
                  initialFilter={companyFilter}
                  scope={null}
                  revision={revision}
                  refresh={async () => changed()}
                  focusedId={focusedCompany}
                  onFocusHandled={focusHandled}
                  onInspect={inspect}
                  recordActivity={activity}
                />
              ) : (
                <SubscriptionsPanel
                  part={companyView}
                  companyId={context}
                  onClearCompany={() => setContext("")}
                  key={context}
                  revision={revision}
                  onSaved={async (before, after) => {
                    await activity(
                      "assinatura_atualizada",
                      before.id,
                      "client",
                      before.id,
                      before.name,
                      {
                        plan: before.plan,
                        subscription_started_on: before.subscription_started_on,
                        subscription_status: before.subscription_status,
                        custom_monthly_cents: before.custom_monthly_cents,
                        equipment_mode: before.equipment_mode,
                        equipment_model_id: before.equipment_model_id,
                        equipment_quantity: before.equipment_quantity,
                        equipment_custom_cents: before.equipment_custom_cents,
                        equipment_min_months: before.equipment_min_months,
                      },
                      after,
                    );
                    changed();
                  }}
                  onEquipmentSaved={async (before, after) => {
                    await activity(
                      before ? "impressora_atualizada" : "impressora_cadastrada",
                      null,
                      "equipment_models",
                      after.id,
                      after.name,
                      before ?? {},
                      after,
                    );
                    changed();
                  }}
                  onPricesSaved={async (before, after) => {
                    await activity(
                      "valores_mensalidade_atualizados",
                      null,
                      "billing_prices",
                      user.id,
                      "Tabela de preços",
                      before,
                      after,
                    );
                    changed();
                  }}
                  onContracts={(id) => {
                    setContext(id);
                    setContractView("minutas");
                    setTab("contratos");
                  }}
                />
              )}
            </section>
          )}
          {tab === "contratos" && (
            <ContractsPanel
              part={contractView}
              initialClient={context}
              onClientChange={setContext}
              revision={revision}
            />
          )}
          {tab === "usuarios" && (
            <UsersPanel
              focusedId={focusedUser}
              initialClient={context}
              onClientChange={setContext}
              revision={revision}
              onChanged={changed}
              onActivity={activity}
            />
          )}{" "}
          {tab === "carteira" && (
            <PortfolioPanel
              revision={revision}
              onChanged={changed}
              onActivity={activity}
              onCompany={(id) => void openCompany(id)}
            />
          )}{" "}
          {tab === "acompanhamento" && (
            <CarePanel
              master
              initialClient={context}
              onClientChange={setContext}
              initialFilter={careFilter}
              scope={null}
              revision={revision}
              focusedId={focusedCare}
            />
          )}{" "}
          {tab === "atividades" && (
            <ActivitiesPanel
              initialClient={context}
              onClientChange={setContext}
              revision={revision}
              onAction={setAudit}
            />
          )}
          {tab === "configuracoes" && <SettingsPanel />}
        </main>
      </div>
      <ReportModal open={report} onClose={() => setReport(false)} />
      {company && (
        <CompanyModal
          key={company.id}
          company={company}
          revision={revision}
          onClose={() => setCompany(null)}
          onChanged={changed}
          onActivity={activity}
          onEdit={() => {
            setCompanyView("cadastro");
            setFocusedCompany(company.id);
            setCompanyFilter("all");
            setTab("empresas");
            setCompany(null);
          }}
          onSection={(section) => {
            setContext(company.id);
            if (section === "assinaturas") {
              setCompanyView("assinaturas");
              navigate("empresas");
            } else if (section === "atrasadas" || section === "acompanhamento") {
              setCareFilter(section === "atrasadas" ? "atrasadas" : "all");
              navigate("acompanhamento");
            } else {
              if (section === "contratos") setContractView("minutas");
              navigate(section);
            }
            setCompany(null);
          }}
        />
      )}
      <AuditActionDetails
        action={audit}
        onClose={() => setAudit(null)}
        onOpenEntity={
          audit?.entity_id &&
          ["client", "care", "product", "collaborator", "user"].includes(audit.entity_type ?? "")
            ? () => {
                const current = audit;
                setAudit(null);
                if (current.entity_type === "client") void openCompany(current.entity_id!);
                else if (current.entity_type === "user") {
                  setFocusedUser(current.entity_id!);
                  setTab("usuarios");
                } else if (current.entity_type === "care") {
                  setContext(current.client_id);
                  setFocusedCare(current.entity_id!);
                  setTab("acompanhamento");
                } else
                  window.location.assign(
                    `/?empresa=${current.client_id}&painel=${current.entity_type === "product" ? "products" : "team"}&registro=${current.entity_id}`,
                  );
              }
            : undefined
        }
      />
    </div>
  );
}
