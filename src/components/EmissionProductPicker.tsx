import { useCallback, useEffect, useId, useState } from "react";
import { SearchCombobox } from "@/components/ui/search-combobox";
import { supabase } from "@/integrations/supabase/client";
import { useDebouncedValue, usePaginatedQuery } from "@/hooks/use-paginated-query";
import { searchColumns } from "@/lib/list-query";
import type { Database } from "@/integrations/supabase/types";
type Product = Database["public"]["Tables"]["products"]["Row"];

export function EmissionProductPicker({
  clientId,
  userId,
  value,
  disabled,
  revision,
  onChange,
  onRecord,
}: {
  clientId: string;
  userId: string;
  value: string;
  disabled: boolean;
  revision: number;
  onChange: (product: Product | null) => void;
  onRecord: (product: Product | null) => void;
}) {
  const id = useId();
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Product | null>(null);
  const [selectionError, setSelectionError] = useState(false);
  const term = useDebouncedValue(query.trim());
  const load = useCallback(
    async (offset: number, size: number, signal: AbortSignal) => {
      if (!clientId) return { rows: [], total: 0 };
      let q = supabase
        .from("products")
        .select("*", { count: "exact" })
        .eq("client_id", clientId)
        .eq("active", true)
        .order("name")
        .order("id")
        .range(offset, offset + size - 1)
        .abortSignal(signal);
      if (term) q = q.or(searchColumns(["name", "category"], term));
      const { data, count, error } = await q;
      if (error || count === null) throw error ?? new Error("Contagem indisponível");
      return { rows: data ?? [], total: count };
    },
    [clientId, term],
  );
  const key = "tinutri.favorites." + userId + "." + clientId;
  const [favorites, setFavorites] = useState<string[]>(() => {
    try {
      const data = JSON.parse(localStorage.getItem(key) ?? "[]");
      return Array.isArray(data)
        ? data.filter((id) => typeof id === "string" && /^[a-f0-9-]{36}$/i.test(id)).slice(0, 30)
        : [];
    } catch {
      return [];
    }
  });
  const [mode, setMode] = useState<"recent" | "frequent" | "favorites">("recent");
  const [shortcuts, setShortcuts] = useState<Product[]>([]);
  const [recentIds, setRecentIds] = useState<string[]>([]);
  const [frequent, setFrequent] = useState<Product[]>([]);
  // Mais usados: contagem das últimas emissões da empresa, igual em qualquer aparelho.
  useEffect(() => {
    setFrequent([]);
    if (!clientId) return;
    const controller = new AbortController();
    void (async () => {
      const { data: recent, error } = await supabase
        .from("issued_labels")
        .select("product_id")
        .eq("client_id", clientId)
        .eq("print_status", "confirmada")
        .not("product_id", "is", null)
        .order("issued_at", { ascending: false })
        .limit(300)
        .abortSignal(controller.signal);
      if (controller.signal.aborted) return;
      const counts = new Map<string, number>();
      for (const row of error ? [] : (recent ?? []))
        if (row.product_id) counts.set(row.product_id, (counts.get(row.product_id) ?? 0) + 1);
      const top = [...counts.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 6)
        .map(([id]) => id);
      const last = Array.from(counts.keys()).slice(0, 12);
      const ids = Array.from(new Set([...last, ...top, ...favorites]));
      setRecentIds(last);
      setShortcuts([]);
      if (!ids.length) return;
      const { data: products } = await supabase
        .from("products")
        .select("*")
        .eq("client_id", clientId)
        .eq("active", true)
        .in("id", ids)
        .abortSignal(controller.signal);
      if (controller.signal.aborted || !products) return;
      setShortcuts(products);
      setFrequent(
        top.map((id) => products.find((p) => p.id === id)).filter((p): p is Product => Boolean(p)),
      );
    })();
    return () => controller.abort();
  }, [clientId, revision, favorites]);
  const listing = usePaginatedQuery(JSON.stringify([clientId, term]), load, revision);
  // Keep the selected snapshot while searching other pages. Duplication may reference
  // a product outside the first page, so retrieve that one by id.
  useEffect(() => {
    if (!value || !clientId) {
      setSelected(null);
      setSelectionError(false);
      return;
    }
    const controller = new AbortController();
    let alive = true;
    setSelectionError(false);
    void supabase
      .from("products")
      .select("*")
      .eq("id", value)
      .eq("client_id", clientId)
      .eq("active", true)
      .abortSignal(controller.signal)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!alive) return;
        setSelected(error ? null : data);
        setSelectionError(Boolean(error || !data));
      });
    return () => {
      alive = false;
      controller.abort();
    };
  }, [value, clientId, revision]);
  useEffect(() => {
    onRecord(selected);
  }, [selected, onRecord]);
  const rows =
    selected && selected.id === value && !listing.rows.some((row) => row.id === value)
      ? [selected, ...listing.rows]
      : listing.rows;
  const saved = favorites.includes(value);
  const quick =
    mode === "frequent"
      ? frequent
      : (mode === "favorites" ? favorites : recentIds)
          .map((id) => shortcuts.find((p) => p.id === id))
          .filter((p): p is Product => !!p)
          .slice(0, mode === "favorites" ? 30 : 6);
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-2 block text-xs font-medium">
        Produto
      </label>
      <SearchCombobox
        id={id}
        value={value}
        selectedLabel={selected?.id === value ? selected.name : undefined}
        options={rows.map((row) => ({ id: row.id, label: row.name, hint: row.category }))}
        query={query}
        onQueryChange={setQuery}
        onSelect={(productId) => {
          const record = rows.find((row) => row.id === productId) ?? null;
          setSelected(record);
          onChange(record);
        }}
        loading={listing.loading}
        total={listing.total}
        page={listing.page}
        size={listing.size}
        onPageChange={listing.setPage}
        error={listing.error}
        onReload={listing.reload}
        disabled={disabled}
        disabledPlaceholder="Selecione o cliente primeiro"
        placeholder="Buscar produto ou categoria"
      />

      {!disabled && value && selected?.id === value && (
        <button
          type="button"
          className="min-h-11 text-xs font-medium text-primary"
          aria-pressed={saved}
          onClick={() => {
            const next = saved
              ? favorites.filter((id) => id !== value)
              : [value, ...favorites].slice(0, 30);
            setFavorites(next);
            try {
              localStorage.setItem(key, JSON.stringify(next));
            } catch {
              /* Disponível nesta sessão. */
            }
          }}
        >
          {saved ? "★ Remover dos favoritos" : "☆ Favoritar produto"}
        </button>
      )}
      {!disabled && !value && !query && shortcuts.length > 0 && (
        <div className="mt-2">
          <div role="group" aria-label="Atalhos de produtos" className="flex flex-wrap gap-2">
            {(["recent", "frequent", "favorites"] as const).map((id) => (
              <button
                key={id}
                type="button"
                aria-pressed={mode === id}
                onClick={() => setMode(id)}
                className="min-h-11 border-b-2 border-transparent text-xs text-muted-foreground aria-pressed:border-primary aria-pressed:font-semibold aria-pressed:text-primary"
              >
                {{ recent: "Recentes", frequent: "Mais usados", favorites: "Favoritos" }[id]}
              </button>
            ))}
          </div>
          <div className="mt-2 flex max-h-44 flex-wrap gap-2 overflow-y-auto">
            {quick.map((product) => (
              <button
                key={product.id}
                type="button"
                className="emit-count max-w-full truncate"
                onClick={() => {
                  setSelected(product);
                  onChange(product);
                }}
              >
                {product.name}
              </button>
            ))}
            {!quick.length && (
              <p className="text-xs text-muted-foreground">
                {mode === "favorites"
                  ? "Selecione um produto e toque em Favoritar produto."
                  : "Sem emissões recentes."}
              </p>
            )}
          </div>
        </div>
      )}
      {selectionError && (
        <p role="alert" className="mt-2 text-xs text-destructive">
          Não foi possível carregar o produto selecionado. Selecione novamente.
        </p>
      )}
    </div>
  );
}
