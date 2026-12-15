export type WorkspaceTab =
  | "dashboard"
  | "carteira"
  | "clients"
  | "products"
  | "team"
  | "emit"
  | "validades"
  | "history"
  | "acompanhamento"
  | "mural"
  | "settings"
  | "access";
const panels: WorkspaceTab[] = [
  "dashboard",
  "carteira",
  "clients",
  "products",
  "team",
  "emit",
  "validades",
  "history",
  "acompanhamento",
  "mural",
  "settings",
  "access",
];
const windows = ["all", "expired", "today", "three", "seven"] as const;
const uuid = (value: unknown) =>
  typeof value === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
    ? value.toLowerCase()
    : undefined;
/** Subpágina vinda do menu lateral (Configurações, Mural, Empresas, Contratos): só letras minúsculas. */
const subpage = (value: unknown) =>
  typeof value === "string" && /^[a-z]{3,20}$/.test(value) ? value : undefined;
export function workspaceSearch(search: Record<string, unknown>): {
  empresa?: string;
  registro?: string;
  painel?: WorkspaceTab;
  janela?: (typeof windows)[number];
  aba?: string;
} {
  const aba = subpage(search.aba);
  return {
    ...(aba ? { aba } : {}),
    empresa: uuid(search.empresa),
    registro: uuid(search.registro),
    painel: panels.includes(search.painel as WorkspaceTab)
      ? (search.painel as WorkspaceTab)
      : undefined,
    janela: windows.includes(search.janela as (typeof windows)[number])
      ? (search.janela as (typeof windows)[number])
      : undefined,
  };
}

export const LABEL_TABS = ["emit", "validades", "history"] as const;
export function isLabelTab(tab: WorkspaceTab): tab is (typeof LABEL_TABS)[number] {
  return LABEL_TABS.some((item) => item === tab);
}
const masterSections = [
  "visao",
  "empresas",
  "contratos",
  "usuarios",
  "carteira",
  "acompanhamento",
  "atividades",
  "configuracoes",
] as const;
export function masterSearch(search: Record<string, unknown>): {
  secao?: (typeof masterSections)[number];
  empresa?: string;
  aba?: string;
} {
  const aba = subpage(search.aba);
  return {
    ...(aba ? { aba } : {}),
    secao: masterSections.find((section) => section === search.secao),
    empresa: uuid(search.empresa),
  };
}
export function masterCompaniesUrl(companyId?: string) {
  const id = uuid(companyId);
  return `/admin?secao=empresas${id ? `&empresa=${id}` : ""}`;
}
