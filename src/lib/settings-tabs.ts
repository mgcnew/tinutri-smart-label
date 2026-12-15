/** Seções de Configurações: viram submenus no menu lateral e chegam por link (`?painel=settings&aba=`). */
export const SETTINGS_TABS = [
  { id: "aparencia", label: "Aparência", description: "Tema do app neste aparelho." },
  {
    id: "alertas",
    label: "Alertas",
    description: "Avisos de validade no app e notificações no celular ou computador.",
  },
  { id: "impressao", label: "Impressão", description: "Impressora, etiqueta e modo de conexão." },
  {
    id: "conta",
    label: "Conta e aparência",
    description: "Tema deste aparelho, dados de acesso e empresa vinculada.",
  },
] as const;
export type SettingsTab = (typeof SETTINGS_TABS)[number]["id"];
export const isSettingsTab = (value: unknown): value is SettingsTab =>
  SETTINGS_TABS.some((tab) => tab.id === value);
