import { useEffect, useState, type FormEvent } from "react";
import { PageLoading } from "@/components/PaginationControls";
import {
  EMPTY_PROFILE,
  loadTinutriProfile,
  saveTinutriProfile,
  type TinutriProfile,
} from "@/lib/tinutri-profile";
import { z } from "zod";
import { Heading, Field, Feedback, SaveButton } from "./Shared";

// Mesma regra de e-mail do servidor: o navegador aceita "nome@dominio", o contrato não.
const validEmail = (value: string) =>
  !value.trim() || z.string().email().safeParse(value.trim()).success;

type TextKey = Exclude<keyof TinutriProfile, "export_days" | "updated_at">;
const COMPANY: [TextKey, string, string?][] = [
  ["legal_name", "Razão social"],
  ["cnpj", "CNPJ"],
  ["address", "Endereço"],
  ["email", "E-mail de contato"],
  ["phone", "Telefone"],
];
const SIGNER: [TextKey, string, string?][] = [
  ["representative", "Representante legal"],
  [
    "representative_email",
    "E-mail do representante",
    "Use o e-mail da conta Master que assina os contratos pela TiNutri.",
  ],
];
const SUPPORT: [TextKey, string, string?][] = [
  ["support_channel", "Canal de suporte", "Ex.: WhatsApp (11) 99999-9999 ou suporte@…"],
  ["support_hours", "Horário de suporte", "Ex.: segunda a sexta, 8h às 18h"],
];

export function SettingsPanel() {
  const [profile, setProfile] = useState<TinutriProfile>({ ...EMPTY_PROFILE });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const saved = await loadTinutriProfile(controller.signal);
        if (!controller.signal.aborted && saved) setProfile(saved);
      } catch (e) {
        if (!controller.signal.aborted)
          setError(e instanceof Error ? e.message : "Falha ao carregar os dados.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();
    return () => controller.abort();
  }, []);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    setError("");
    setNotice("");
    const wrong = (
      [
        ["representative_email", "E-mail do representante"],
        ["email", "E-mail de contato"],
      ] as const
    ).find(([key]) => !validEmail(profile[key]));
    if (wrong) {
      const field = event.currentTarget.elements.namedItem(wrong[0]);
      if (field instanceof HTMLInputElement) {
        const group = field.closest("details");
        if (group) group.open = true;
        field.focus();
      }
      setError(`${wrong[1]} inválido. Use um endereço completo, como nome@empresa.com.br.`);
      return;
    }
    setBusy(true);
    try {
      setProfile(await saveTinutriProfile(profile));
      setNotice("Dados salvos. Os próximos contratos já saem preenchidos.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível salvar.");
    } finally {
      setBusy(false);
    }
  };
  const fields = (list: [TextKey, string, string?][]) =>
    list.map(([key, label, hint]) => (
      <Field key={key} label={label} hint={hint}>
        <input
          name={key}
          type={key.endsWith("email") ? "email" : "text"}
          maxLength={key === "representative_email" ? 160 : 240}
          value={profile[key]}
          onChange={(e) => setProfile({ ...profile, [key]: e.target.value })}
        />
      </Field>
    ));
  return (
    <section className="space-y-6">
      <Heading
        title="Configurações"
        description="Dados da TiNutri para contratos e links de contratação."
      />
      <div>
        {loading ? (
          <PageLoading error={null} retry={() => undefined} />
        ) : (
          <form
            id="tinutri-profile"
            className="space-y-6"
            onSubmit={submit}
            onInvalidCapture={(e) => {
              const group = (e.target as HTMLElement).closest("details");
              if (group) group.open = true;
            }}
          >
            <fieldset
              disabled={busy}
              className="master-settings divide-y rounded-2xl border bg-card px-5"
            >
              <details open>
                <summary className="cursor-pointer py-5 text-sm font-semibold">Empresa</summary>
                <div className="grid gap-4 pb-5 sm:grid-cols-2">{fields(COMPANY)}</div>
              </details>
              <details>
                <summary className="cursor-pointer py-5 text-sm font-semibold">
                  Quem assina pela TiNutri
                </summary>
                <div className="grid gap-4 pb-5 sm:grid-cols-2">{fields(SIGNER)}</div>
              </details>
              <details>
                <summary className="cursor-pointer py-5 text-sm font-semibold">
                  Suporte e encerramento
                </summary>
                <div className="grid gap-4 pb-5 sm:grid-cols-2">
                  {fields(SUPPORT)}
                  <Field
                    label="Prazo para pedir exportação (dias)"
                    hint="Depois do encerramento do contrato. Entre 1 e 365."
                  >
                    <input
                      type="number"
                      min={1}
                      max={365}
                      value={profile.export_days ?? ""}
                      onChange={(e) =>
                        setProfile({
                          ...profile,
                          export_days: e.target.value ? Number(e.target.value) : null,
                        })
                      }
                    />
                  </Field>
                </div>
              </details>
            </fieldset>
            <p className="text-xs text-muted-foreground">
              Contratos já gerados não mudam. No gerador, os campos continuam editáveis para casos
              específicos.
            </p>
            <Feedback error={error} notice={notice} />
            <div className="flex justify-end">
              <SaveButton busy={busy} form="tinutri-profile" />
            </div>
          </form>
        )}
      </div>
    </section>
  );
}
