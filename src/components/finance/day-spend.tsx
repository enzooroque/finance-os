"use client";

import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { heatLevels } from "@/lib/finance/insights-math";
import { formatBRL } from "@/lib/money";
import { cn } from "@/lib/utils";

const WEEK = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const MIX = [0, 25, 45, 70, 100]; // % do roxo em cada nível
const shade = (level: number) => (level ? `color-mix(in oklab, var(--primary) ${MIX[level]}%, var(--surface-2))` : "var(--surface-2)");

/** Calendário do mês: quanto mais forte o roxo, mais se gastou no dia. Toque mostra o valor. */
export function DaySpend({ days, month, today }: { days: number[]; month: string; today: string }) {
  const max = Math.max(...days);
  const isCurrent = today.startsWith(month);
  const [selected, setSelected] = useState(isCurrent ? Number(today.slice(8, 10)) : max > 0 ? days.indexOf(max) + 1 : 1);
  const levels = heatLevels(days);
  const offset = new Date(`${month}-01T00:00:00Z`).getUTCDay();
  const date = (day: number) => `${String(day).padStart(2, "0")}/${month.slice(5, 7)}`;
  const past = month > today.slice(0, 7) ? [] : isCurrent ? days.slice(0, Number(today.slice(8, 10))) : days;
  const free = past.filter((d) => d === 0).length;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Gastos por dia</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3">
        <p aria-live="polite" className="flex items-baseline justify-between gap-2">
          <span className="text-sm text-muted-foreground">
            {WEEK[(offset + selected - 1) % 7]}, {date(selected)}
          </span>
          <span className="tabular text-xl font-semibold tracking-tight">{formatBRL(days[selected - 1])}</span>
        </p>
        <div className="grid grid-cols-7 gap-1.5">
          {WEEK.map((w) => (
            <span key={w} aria-hidden className="text-center text-[11px] text-muted-foreground">
              {w}
            </span>
          ))}
          {days.map((cents, i) => {
            const day = i + 1;
            return (
              <button
                key={day}
                type="button"
                aria-pressed={day === selected}
                aria-label={`${date(day)}: ${formatBRL(cents)}`}
                onClick={() => setSelected(day)}
                onMouseEnter={() => setSelected(day)}
                style={{ backgroundColor: shade(levels[i]), gridColumnStart: i === 0 ? offset + 1 : undefined }}
                className={cn(
                  "tabular h-10 rounded-md text-xs outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring",
                  levels[i] ? "text-white" : "text-muted-foreground",
                  day === selected && "ring-2 ring-foreground",
                )}
              >
                {day}
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <span>{past.length > 0 && `${free} ${free === 1 ? "dia" : "dias"} sem gastar`}{max > 0 && ` · maior gasto em ${date(days.indexOf(max) + 1)}`}</span>
          <span className="flex items-center gap-1" aria-hidden>
            menos {MIX.map((_, l) => <i key={l} className="size-3 rounded-sm" style={{ backgroundColor: shade(l) }} />)} mais
          </span>
        </div>
      </CardContent>
    </Card>
  );
}
