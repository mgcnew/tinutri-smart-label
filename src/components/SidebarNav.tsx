import { createContext, useContext, useEffect, useId, useState, type ReactNode } from "react";
import { ChevronDown, PanelLeftClose, PanelLeftOpen, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SheetClose } from "@/components/ui/sheet";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const CompactSidebar = createContext(false);
const preference = "tinutri:sidebar-collapsed";

export function DesktopSidebar({ children }: { children: ReactNode }) {
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    try {
      setCompact(localStorage.getItem(preference) === "true");
    } catch {
      /* O menu também funciona sem armazenamento local. */
    }
  }, []);
  const label = compact ? "Expandir menu lateral" : "Recolher menu lateral";
  return (
    <aside className="workspace-sidebar hidden shrink-0 lg:block" data-compact={compact}>
      <div className="workspace-sidebar-content flex flex-col">
        <Button
          variant="ghost"
          aria-expanded={!compact}
          title={label}
          aria-label={label}
          className="workspace-nav-item mb-3 h-10 w-full shrink-0 justify-start"
          onClick={() => {
            setCompact(!compact);
            try {
              localStorage.setItem(preference, String(!compact));
            } catch {
              /* Mantém a escolha nesta página. */
            }
          }}
        >
          {compact ? (
            <PanelLeftOpen />
          ) : (
            <>
              <PanelLeftClose />
              Recolher menu
            </>
          )}
        </Button>
        <CompactSidebar.Provider value={compact}>{children}</CompactSidebar.Provider>
      </div>
    </aside>
  );
}

type Badge = { count: number; label: string };
export type SidebarChild = {
  id: string;
  label: string;
  selected: boolean;
  onSelect: () => void;
  badge?: Badge;
};
export type SidebarEntry = {
  id: string;
  label: string;
  icon: LucideIcon;
  selected: boolean;
  onSelect: () => void;
  badge?: Badge;
  /** Subpáginas: abrem logo abaixo do item, com recuo; um nível só. */
  children?: SidebarChild[];
};

function Count({ badge }: { badge?: Badge }) {
  if (!badge || badge.count <= 0) return null;
  return (
    <span
      className="ml-auto rounded-full bg-destructive px-2 py-0.5 text-xs font-bold text-destructive-foreground"
      aria-label={badge.label}
    >
      {badge.count > 99 ? "99+" : badge.count}
    </span>
  );
}

/** Menu lateral do app e da Área Master. No menu do celular (`inSheet`) os grupos ficam sempre abertos. */
export function SidebarNav({
  entries,
  inSheet = false,
}: {
  entries: SidebarEntry[];
  inSheet?: boolean;
}) {
  const compact = useContext(CompactSidebar);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const base = useId();
  const wrap = (node: ReactNode, key: string) =>
    inSheet ? (
      <SheetClose asChild key={key}>
        {node}
      </SheetClose>
    ) : (
      node
    );
  return (
    <>
      {entries.map((entry) => {
        const children = entry.children ?? [];
        const childSelected = children.some((child) => child.selected);
        const expanded = children.length > 0 && (inSheet || (open[entry.id] ?? entry.selected));
        const listId = `${base}-${entry.id}`;
        if (compact) {
          const icon = (
            <Button
              variant="ghost"
              className="workspace-nav-item h-11 w-full"
              title={entry.label}
              aria-label={entry.label}
              aria-current={entry.selected ? "page" : undefined}
              onClick={children.length ? undefined : entry.onSelect}
            >
              <entry.icon />
              <Count badge={entry.badge} />
            </Button>
          );
          return (
            <div key={entry.id}>
              {children.length ? (
                <DropdownMenu modal={false}>
                  <DropdownMenuTrigger asChild>{icon}</DropdownMenuTrigger>
                  <DropdownMenuContent
                    side="right"
                    align="start"
                    sideOffset={10}
                    collisionPadding={8}
                    className="w-56 max-h-[var(--radix-dropdown-menu-content-available-height)] overflow-y-auto"
                  >
                    <DropdownMenuLabel>{entry.label}</DropdownMenuLabel>
                    {children.map((child) => (
                      <DropdownMenuItem
                        key={child.id}
                        onSelect={child.onSelect}
                        aria-current={child.selected ? "page" : undefined}
                        className="min-h-10 cursor-pointer aria-[current=page]:bg-secondary aria-[current=page]:text-primary"
                      >
                        {child.label}
                        <Count badge={child.badge} />
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : (
                icon
              )}
            </div>
          );
        }
        const item = (
          <Button
            key={entry.id}
            variant="ghost"
            className="workspace-nav-item h-11 w-full justify-start"
            aria-current={entry.selected && !childSelected ? "page" : undefined}
            data-ancestor={childSelected ? "" : undefined}
            // O grupo da página atual abre sozinho; ao sair dele, volta a ficar fechado.
            onClick={entry.onSelect}
          >
            <entry.icon />
            {entry.label}
            <Count badge={entry.badge} />
          </Button>
        );
        if (!children.length) return wrap(item, entry.id);
        return (
          <div key={entry.id} className="sidebar-group">
            <div className="relative">
              {wrap(item, entry.id)}
              {!inSheet && (
                <button
                  type="button"
                  className="sidebar-group-toggle"
                  aria-expanded={expanded}
                  aria-controls={listId}
                  aria-label={`${expanded ? "Fechar" : "Abrir"} ${entry.label}`}
                  onClick={() => setOpen((prev) => ({ ...prev, [entry.id]: !expanded }))}
                >
                  <ChevronDown aria-hidden="true" />
                </button>
              )}
            </div>
            {expanded && (
              <ul id={listId} className="sidebar-subnav" aria-label={entry.label}>
                {children.map((child) => (
                  <li key={child.id}>
                    {wrap(
                      <Button
                        variant="ghost"
                        className="workspace-nav-item workspace-subnav-item h-10 w-full justify-start"
                        aria-current={child.selected ? "page" : undefined}
                        onClick={child.onSelect}
                      >
                        {child.label}
                        <Count badge={child.badge} />
                      </Button>,
                      child.id,
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
    </>
  );
}
