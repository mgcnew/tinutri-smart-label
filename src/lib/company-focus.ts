/**
 * Empresa em foco escolhida no topo (Master e nutricionista com mais de uma empresa).
 * Vazio = todas as empresas acessíveis. Guardada por usuário neste navegador e compartilhada
 * entre o app e a Área Master; o banco continua decidindo o que cada um pode ver.
 */
const key = (userId: string) => `tinutri.company.${userId}`;

export function loadCompanyFocus(userId: string | null): string {
  if (!userId) return "";
  try {
    return window.localStorage.getItem(key(userId)) ?? "";
  } catch {
    return "";
  }
}

export function saveCompanyFocus(userId: string | null, companyId: string) {
  if (!userId) return;
  try {
    if (companyId) window.localStorage.setItem(key(userId), companyId);
    else window.localStorage.removeItem(key(userId));
  } catch {
    /* Preferência local opcional. */
  }
}

/** Escopo das consultas: a empresa em foco, se estiver no acesso; senão o acesso inteiro (null = todas). */
export function focusScope(company: string, access: string[] | null): string[] | null {
  return company && (access === null || access.includes(company)) ? [company] : access;
}
