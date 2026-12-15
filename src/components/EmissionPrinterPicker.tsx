import { useEffect, useState } from "react";
import { Printer } from "lucide-react";

import { SystemSelect } from "@/components/ui/system-select";
import { listPrinters, type NetworkPrinter } from "@/lib/print-queue";

/**
 * Na emissão só aparece quando há escolha a fazer: impressão em rede e mais de uma impressora na empresa.
 * O resto da configuração de impressão fica em Configurações > Impressão.
 */
export function EmissionPrinterPicker({
  clientId,
  connection,
  printerId,
  onSelect,
}: {
  clientId: string;
  connection: string;
  printerId: string;
  onSelect: (printerId: string) => void;
}) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [printers, setPrinters] = useState<NetworkPrinter[]>([]);
  const active = connection === "wifi" && Boolean(clientId);

  useEffect(() => {
    setPrinters([]);
    setLoaded(false);
    setFailed(false);
    if (!active) return;
    let alive = true;
    void listPrinters(clientId)
      .then((rows) => {
        if (alive) setPrinters(rows);
      })
      .catch(() => {
        if (alive) setFailed(true);
      })
      .finally(() => {
        if (alive) setLoaded(true);
      });
    return () => {
      alive = false;
    };
  }, [active, clientId]);

  if (!active) return null;
  if (!loaded) return <p role="status">Consultando impressoras…</p>;
  if (!printers.length)
    return (
      <p role="alert" className="text-sm text-destructive">
        {failed
          ? "Não foi possível consultar as impressoras."
          : "Nenhuma impressora de rede nesta empresa."}{" "}
        Confira as configurações de impressão.
      </p>
    );
  return (
    <div className="emit-printer flex flex-wrap items-center gap-3 rounded-xl border bg-card p-4">
      <Printer className="size-5 shrink-0 text-primary" aria-hidden="true" />
      <label htmlFor="emit-printer-select" className="text-sm font-medium">
        Imprimir em
      </label>
      <div className="min-w-0 flex-1 sm:max-w-sm">
        <SystemSelect
          id="emit-printer-select"
          value={printers.some((p) => p.id === printerId) ? printerId : ""}
          onChange={(event) => onSelect(event.target.value)}
        >
          <option value="" disabled>
            Selecione a impressora
          </option>
          {printers.map((printer) => (
            <option key={printer.id} value={printer.id}>
              {printer.name}
            </option>
          ))}
        </SystemSelect>
      </div>
    </div>
  );
}
