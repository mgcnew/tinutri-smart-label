import { useId, useRef, useState, type InputHTMLAttributes } from "react";
import { format, isValid, parse } from "date-fns";
import { ptBR } from "react-day-picker/locale";
import { CalendarDays } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

const toDate = (value: string | undefined) => {
  if (!value) return undefined;
  const date = parse(value, "yyyy-MM-dd", new Date());
  return isValid(date) ? date : undefined;
};

/** Escreve no campo nativo pelo setter do navegador para o onChange do React disparar como numa digitação. */
function emit(input: HTMLInputElement | null, value: string) {
  if (!input) return;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

/**
 * Data com o calendário do sistema, no lugar do seletor nativo (que segue o tema do navegador).
 * Mesma interface de <input type="date">: valor "yyyy-MM-dd", min, max, required e onChange.
 */
export function SystemDate({
  value,
  onChange,
  min,
  max,
  id,
  disabled,
  required,
  name,
  className,
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, "type">) {
  const errorId = useId();
  const native = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const current = String(value ?? "");
  const selected = toDate(current);
  const minDate = toDate(min ? String(min) : undefined);
  const maxDate = toDate(max ? String(max) : undefined);
  const today = new Date();
  const todayAllowed = (!minDate || today >= minDate) && (!maxDate || today <= maxDate);
  const pick = (date: Date | undefined) => {
    emit(native.current, date ? format(date, "yyyy-MM-dd") : "");
    setOpen(false);
    trigger.current?.focus();
  };
  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            ref={trigger}
            type="button"
            id={id}
            disabled={disabled}
            aria-label={props["aria-label"]}
            aria-labelledby={props["aria-labelledby"]}
            aria-describedby={
              [props["aria-describedby"], invalid ? errorId : undefined]
                .filter(Boolean)
                .join(" ") || undefined
            }
            aria-required={required}
            aria-invalid={invalid || props["aria-invalid"]}
            aria-haspopup="dialog"
            className={cn(
              "system-select-trigger system-date-trigger flex w-full cursor-pointer items-center justify-between gap-2 text-left disabled:cursor-not-allowed disabled:opacity-50",
              !selected && "text-muted-foreground",
              className,
            )}
          >
            <span className="truncate">
              {selected ? format(selected, "dd/MM/yyyy") : "dd/mm/aaaa"}
            </span>
            <CalendarDays aria-hidden="true" className="size-4 shrink-0 opacity-60" />
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="system-date-content w-auto p-0">
          <Calendar
            mode="single"
            locale={ptBR}
            selected={selected}
            defaultMonth={selected ?? (minDate && minDate > today ? minDate : today)}
            onSelect={(date) => {
              if (date || !required) pick(date);
            }}
            disabled={[
              ...(minDate ? [{ before: minDate }] : []),
              ...(maxDate ? [{ after: maxDate }] : []),
            ]}
            captionLayout="dropdown"
            startMonth={minDate ?? new Date(today.getFullYear() - 10, 0)}
            endMonth={maxDate ?? new Date(today.getFullYear() + 10, 11)}
          />
          <div className="flex items-center justify-between gap-2 border-t px-3 py-2">
            {!required && current ? (
              <Button type="button" variant="ghost" size="sm" onClick={() => pick(undefined)}>
                Limpar
              </Button>
            ) : (
              <span />
            )}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={!todayAllowed}
              onClick={() => pick(today)}
            >
              Hoje
            </Button>
          </div>
        </PopoverContent>
      </Popover>
      <input
        {...props}
        ref={native}
        type="date"
        value={current}
        min={min}
        max={max}
        name={name}
        disabled={disabled}
        required={required}
        hidden
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          setInvalid(false);
          onChange?.(event);
        }}
        onInvalid={(event) => {
          event.preventDefault();
          setInvalid(true);
          trigger.current?.focus();
        }}
      />
      {invalid && (
        <span id={errorId} role="alert" className="mt-1 block text-xs text-destructive">
          Escolha uma data.
        </span>
      )}
    </>
  );
}
