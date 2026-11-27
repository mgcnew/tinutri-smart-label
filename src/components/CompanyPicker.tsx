import { useState } from "react";
import { SearchCombobox } from "@/components/ui/search-combobox";

export const ALL_COMPANIES = "Todas as empresas";

/** Seletor da empresa em foco no topo: vale para todas as telas; vazio = todas. */
export function CompanyPicker({
  companies,
  value,
  onChange,
}: {
  companies: { id: string; name: string }[];
  value: string;
  onChange: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const term = query.trim().toLocaleLowerCase("pt-BR");
  const options = companies
    .filter((item) => !term || item.name.toLocaleLowerCase("pt-BR").includes(term))
    .map((item) => ({ id: item.id, label: item.name }));
  return (
    <div className="company-picker min-w-0">
      <label htmlFor="company-picker" className="sr-only">
        Empresa em foco
      </label>
      <SearchCombobox
        id="company-picker"
        value={value}
        selectedLabel={companies.find((item) => item.id === value)?.name ?? ALL_COMPANIES}
        options={options}
        query={query}
        onQueryChange={setQuery}
        onSelect={(id) => onChange(id)}
        loading={false}
        total={options.length}
        page={1}
        size={Math.max(options.length, 1)}
        onPageChange={() => undefined}
        clearLabel={ALL_COMPANIES}
        placeholder="Pesquisar empresa"
      />
    </div>
  );
}
