import Link from "next/link";
import { CalendarDays, ChevronDown, ChevronRight, CircleCheck, Hourglass, PiggyBank, Repeat, TrendingUp, TriangleAlert } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatCard } from "@/components/shared/stat-card";
import type { CategorySlice, Insight, monthKpis } from "@/lib/finance/insights-math";
import { formatBRL } from "@/lib/money";
import { monthLabel } from "./bits";

export function KpiRow({ savingsPct, savedCents, avgDailyCents, projectedCents, runwayMonths }: ReturnType<typeof monthKpis>) {
  const months = runwayMonths?.toLocaleString("pt-BR");
  return (
    <>
      <StatCard
        label="Economia"
        cents={null}
        text={savingsPct === null ? undefined : `${savingsPct}%`}
        icon={PiggyBank}
        tone={savedCents < 0 ? "negative" : "positive"}
        hint={savingsPct === null ? "Sem receita no mês" : savedCents < 0 ? "Gastou mais que ganhou" : "Sobrou do que entrou"}
      />
      <StatCard label="Média por dia" cents={avgDailyCents} icon={CalendarDays} hint="Sem fixas e parcelas" />
      <StatCard label="Gasto previsto" cents={projectedCents} icon={TrendingUp} hint={projectedCents === null ? "A partir do dia 5" : "Até o fim do mês"} />
      <StatCard
        label="Reserva dura"
        cents={null}
        text={months && `${months} ${runwayMonths === 1 ? "mês" : "meses"}`}
        icon={Hourglass}
        hint={months ? "No seu gasto médio" : "Falta um mês fechado"}
      />
    </>
  );
}

const insightIcon = {
  warning: { Icon: TriangleAlert, color: "text-warning" },
  positive: { Icon: CircleCheck, color: "text-positive" },
  info: { Icon: Repeat, color: "text-info" },
};

export function InsightList({ insights }: { insights: Insight[] }) {
  if (!insights.length) return null;
  return (
    <section>
      <h2 className="mb-2 text-sm font-medium text-muted-foreground">O que merece sua atenção</h2>
      <ul className="grid gap-2 md:grid-cols-2">
        {insights.map((i) => {
          const { Icon, color } = insightIcon[i.tone];
          return (
            <li key={i.id}>
              <Link href={i.href} className="flex h-full items-start gap-3 rounded-xl border bg-surface-1 p-3 transition-colors hover:bg-surface-2">
                <Icon className={`mt-0.5 size-4 shrink-0 ${color}`} />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">{i.title}</span>
                  <span className="block text-xs text-muted-foreground">{i.detail}</span>
                </span>
                <ChevronRight className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const R = 52;
const C = 2 * Math.PI * R;
const FALLBACK = "#64748b";

/** Anel com a cor da própria categoria; a lista ao lado traz nome e valor, sem depender da cor. */
export function CategoryDonut({ slices, month }: { slices: CategorySlice[]; month: string }) {
  const total = slices.reduce((s, x) => s + x.cents, 0);
  const starts = slices.map((_, i) => slices.slice(0, i).reduce((s, x) => s + x.cents, 0));
  return (
    <Card>
      <CardHeader>
        <CardTitle>Para onde foi o dinheiro</CardTitle>
      </CardHeader>
      <CardContent>
        {!total ? (
          <p className="text-sm text-muted-foreground">Nenhuma despesa neste mês.</p>
        ) : (
          <div className="grid gap-4">
            <div className="relative mx-auto size-52">
              <svg viewBox="0 0 120 120" className="size-full -rotate-90" role="img" aria-label={`Despesas de ${monthLabel(month)} por categoria`}>
                {slices.map((s, i) => {
                  const gap = slices.length > 1 ? 2 : 0;
                  return (
                    <circle
                      key={s.id}
                      cx="60"
                      cy="60"
                      r={R}
                      fill="none"
                      stroke={s.color ?? FALLBACK}
                      strokeWidth="9"
                      strokeDasharray={`${Math.max(0.6, (s.cents / total) * C - gap)} ${C}`}
                      strokeDashoffset={-(starts[i] / total) * C}
                    >
                      <title>{`${s.name}: ${formatBRL(s.cents)} (${s.pct}%)`}</title>
                    </circle>
                  );
                })}
              </svg>
              <div className="pointer-events-none absolute inset-0 grid place-content-center text-center">
                <span className="tabular text-xl font-semibold tracking-tight">{formatBRL(total)}</span>
                <span className="text-xs text-muted-foreground">gastos em {monthLabel(month)}</span>
              </div>
            </div>
            <ul className="divide-y">
              {slices.map((s) => (
                <li key={s.id}>
                  <details className="group">
                    <summary className="flex cursor-pointer list-none items-center gap-3 py-2.5 text-sm [&::-webkit-details-marker]:hidden">
                      <span className="size-3 shrink-0 rounded-full" style={{ backgroundColor: s.color ?? FALLBACK }} />
                      <span className="min-w-0 flex-1 truncate">{s.name}</span>
                      <span className="tabular text-xs text-muted-foreground">{s.pct}%</span>
                      <span className="tabular font-medium">{formatBRL(s.cents)}</span>
                      <ChevronDown className="size-4 text-muted-foreground transition-transform group-open:rotate-180" />
                    </summary>
                    <div className="grid gap-1.5 pb-3 pl-6 text-xs text-muted-foreground">
                      {s.items.map((x) => (
                        <p key={x.name} className="flex justify-between gap-2">
                          <span className="truncate">{x.name}</span>
                          <span className="tabular">{formatBRL(x.cents)}</span>
                        </p>
                      ))}
                      {s.id !== "none" && (
                        <Link href={`/transacoes?mes=${month}&categoria=${s.id}`} className="py-1 text-primary hover:underline">
                          Ver lançamentos
                        </Link>
                      )}
                    </div>
                  </details>
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
