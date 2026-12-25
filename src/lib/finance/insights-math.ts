/** Indicadores e avisos do painel: puros, testados, só com lançamentos reais. Valores em centavos. */
import { daysInMonth } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { lastMonths } from "./analytics-math";

export type InsightTx = {
  type: "income" | "expense";
  amountCents: number;
  occurredOn: string;
  categoryId: string | null;
  description: string;
  isFixed: boolean;
  isInstallment: boolean;
};
type Cat = { id: string; name: string; parentId: string | null; color: string | null };

const NO_CATEGORY = { id: "none", name: "Sem categoria", color: null };
const sum = (rows: InsightTx[]) => rows.reduce((s, r) => s + r.amountCents, 0);
const pct = (part: number, total: number) => (total > 0 ? Math.round((part * 100) / total) : 0);

/** Quantos dias do mês já contam: até hoje no mês atual, todos nos passados, nenhum nos futuros. */
function elapsedDays(month: string, today: string): number {
  const current = today.slice(0, 7);
  if (month > current) return 0;
  return month < current ? daysInMonth(Number(month.slice(0, 4)), Number(month.slice(5, 7))) : Number(today.slice(8, 10));
}

export function spendByDay(rows: InsightTx[], month: string): number[] {
  const days = Array<number>(daysInMonth(Number(month.slice(0, 4)), Number(month.slice(5, 7)))).fill(0);
  for (const r of rows) if (r.type === "expense" && r.occurredOn.startsWith(month)) days[Number(r.occurredOn.slice(8, 10)) - 1] += r.amountCents;
  return days;
}

/** Nível 0 a 4 por posição entre os dias com gasto: um aluguel não apaga o resto do mês. */
export function heatLevels(days: number[]): number[] {
  const sorted = days.filter((d) => d > 0).sort((a, b) => a - b);
  return days.map((d) => (d > 0 ? Math.ceil(((sorted.lastIndexOf(d) + 1) * 4) / sorted.length) : 0));
}

function parentOf(categoryId: string | null, byId: Map<string, Cat>) {
  const c = categoryId ? byId.get(categoryId) : undefined;
  return (c?.parentId ? byId.get(c.parentId) : c) ?? NO_CATEGORY;
}

export type CategorySlice = { id: string; name: string; color: string | null; cents: number; pct: number; items: { name: string; cents: number }[] };

/** Despesas do mês por categoria-mãe, maiores primeiro, com as subcategorias dentro. */
export function categoryBreakdown(rows: InsightTx[], categories: Cat[], month: string): CategorySlice[] {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const out = new Map<string, Omit<CategorySlice, "items" | "pct"> & { subs: Map<string, number> }>();
  for (const r of rows) {
    if (r.type !== "expense" || !r.occurredOn.startsWith(month)) continue;
    const p = parentOf(r.categoryId, byId);
    const slice = out.get(p.id) ?? { id: p.id, name: p.name, color: p.color, cents: 0, subs: new Map() };
    slice.cents += r.amountCents;
    const sub = r.categoryId && r.categoryId !== p.id ? byId.get(r.categoryId)!.name : "Geral";
    slice.subs.set(sub, (slice.subs.get(sub) ?? 0) + r.amountCents);
    out.set(p.id, slice);
  }
  const total = [...out.values()].reduce((s, x) => s + x.cents, 0);
  return [...out.values()]
    .sort((a, b) => b.cents - a.cents)
    .map(({ subs, ...s }) => ({
      ...s,
      pct: pct(s.cents, total),
      items: [...subs].map(([name, cents]) => ({ name, cents })).sort((a, b) => b.cents - a.cents),
    }));
}

/** Gasto até o mesmo dia no mês anterior: comparar dia 5 com um mês inteiro enganaria. */
export function samePeriodSpend(rows: InsightTx[], month: string, today: string) {
  const day = elapsedDays(month, today);
  const [prev] = lastMonths(month, 2);
  const upTo = (m: string, d: number) => sum(rows.filter((r) => r.type === "expense" && r.occurredOn.startsWith(m) && Number(r.occurredOn.slice(8, 10)) <= d));
  const whole = month < today.slice(0, 7);
  return { currentCents: upTo(month, whole ? 31 : day), previousCents: upTo(prev, whole ? 31 : day), wholeMonth: whole };
}

export function monthKpis({ rows, month, today, balanceCents, pendingBillsCents }: {
  rows: InsightTx[];
  month: string;
  today: string;
  balanceCents: number;
  pendingBillsCents: number;
}) {
  const inMonth = rows.filter((r) => r.occurredOn.startsWith(month));
  const income = sum(inMonth.filter((r) => r.type === "income"));
  const expenses = inMonth.filter((r) => r.type === "expense");
  const expense = sum(expenses);
  const days = elapsedDays(month, today);

  // Dia a dia: sem contas fixas nem parcelas, que não se repetem a cada dia.
  const daily = sum(expenses.filter((r) => !r.isFixed && !r.isInstallment && r.occurredOn <= today));
  const avgDailyCents = days > 0 ? Math.round(daily / days) : null;

  // Projeção só com 5 dias ou mais de mês atual: antes disso um gasto grande distorce tudo.
  const isCurrent = month === today.slice(0, 7);
  const remaining = daysInMonth(Number(month.slice(0, 4)), Number(month.slice(5, 7))) - days;
  const projectedCents = isCurrent && days >= 5 && expense > 0 ? expense + pendingBillsCents + (avgDailyCents ?? 0) * remaining : null;

  // Fôlego: saldo ÷ despesa média dos últimos 3 meses fechados que têm lançamentos.
  const closed = lastMonths(today.slice(0, 7), 4)
    .slice(0, 3)
    .map((m) => sum(rows.filter((r) => r.type === "expense" && r.occurredOn.startsWith(m))))
    .filter((c) => c > 0);
  const avgMonth = closed.length ? closed.reduce((a, b) => a + b, 0) / closed.length : 0;
  return {
    savingsPct: income > 0 ? Math.round(((income - expense) * 100) / income) : null,
    savedCents: income - expense,
    avgDailyCents,
    projectedCents,
    runwayMonths: avgMonth > 0 && balanceCents > 0 ? Math.round((balanceCents * 10) / avgMonth) / 10 : null,
  };
}

// ------------------------------------------------------------------ Avisos
export type Insight = { id: string; tone: "warning" | "info" | "positive"; title: string; detail: string; href: string };

/** "NETFLIX.COM 12/26" e "Netflix.com" viram a mesma coisa. */
export function merchantKey(description: string): string {
  return description
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z]+/g, " ")
    .trim();
}

const dayNumber = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / 86_400_000;

export function buildInsights({ rows, categories, month, today, limit = 4 }: {
  rows: InsightTx[];
  categories: Cat[];
  month: string;
  today: string;
  limit?: number;
}): Insight[] {
  const expenses = rows.filter((r) => r.type === "expense" && r.occurredOn <= today);
  const inMonth = expenses.filter((r) => r.occurredOn.startsWith(month));
  const search = (description: string) => `/transacoes?${new URLSearchParams({ mes: month, q: description })}`;
  const out: Insight[] = [];

  const byMerchant = new Map<string, InsightTx[]>();
  for (const r of expenses) {
    const key = merchantKey(r.description);
    if (key && !r.isInstallment) byMerchant.set(key, [...(byMerchant.get(key) ?? []), r]);
  }

  // 1. Mesma descrição e valor em até 1 dia (a partir de R$ 20: dois ônibus no dia são normais).
  for (const [key, list] of byMerchant) {
    const here = list.filter((r) => r.occurredOn.startsWith(month) && r.amountCents >= 2000);
    const pair = here.find((a, i) => here.some((b, j) => j > i && a.amountCents === b.amountCents && Math.abs(dayNumber(a.occurredOn) - dayNumber(b.occurredOn)) <= 1));
    if (pair) {
      out.push({ id: `dup-${key}`, tone: "warning", title: "Pode ser cobrança repetida", detail: `${pair.description}: ${formatBRL(pair.amountCents)} mais de uma vez em até 1 dia.`, href: search(pair.description) });
    }
  }

  // 2 e 3. O que aparece uma vez por mês, nos últimos 3 meses.
  const last3 = lastMonths(month, 3);
  for (const [key, list] of byMerchant) {
    const perMonth = last3.map((m) => list.filter((r) => r.occurredOn.startsWith(m)));
    if (perMonth.some((l) => l.length !== 1)) continue;
    const [a, b, c] = perMonth.map((l) => l[0]);
    const near = (x: InsightTx, y: InsightTx, tolerance: number) => Math.abs(x.amountCents - y.amountCents) <= y.amountCents * tolerance;
    if (near(b, a, 0.01) && c.amountCents - b.amountCents >= Math.max(200, b.amountCents * 0.05)) {
      out.push({ id: `up-${key}`, tone: "warning", title: `${c.description} ficou mais caro`, detail: `De ${formatBRL(b.amountCents)} para ${formatBRL(c.amountCents)}: ${formatBRL((c.amountCents - b.amountCents) * 12)} a mais por ano.`, href: search(c.description) });
    } else if (!c.isFixed && near(b, a, 0.05) && near(c, b, 0.05)) {
      out.push({ id: `rec-${key}`, tone: "info", title: `${c.description} se repete todo mês`, detail: `São ${formatBRL(c.amountCents * 12)} por ano. Cadastre em Contas a pagar para entrar na previsão.`, href: "/contas-a-pagar" });
    }
  }

  // 4. Categoria acima da própria média (meses anteriores inteiros, com pelo menos 2 meses de dado).
  const byId = new Map(categories.map((c) => [c.id, c]));
  const before = lastMonths(month, 4).slice(0, 3);
  for (const slice of categoryBreakdown(inMonth, categories, month)) {
    const past = before.map((m) => sum(expenses.filter((r) => r.occurredOn.startsWith(m) && parentOf(r.categoryId, byId).id === slice.id))).filter((v) => v > 0);
    if (past.length < 2) continue;
    const avg = Math.round(past.reduce((s, v) => s + v, 0) / past.length);
    if (slice.cents >= avg * 1.25 && slice.cents - avg >= 5000) {
      out.push({ id: `cat-${slice.id}`, tone: "warning", title: `${slice.name} acima da média`, detail: `${formatBRL(slice.cents)} no mês. Sua média é ${formatBRL(avg)}.`, href: slice.id === "none" ? `/transacoes?mes=${month}` : `/transacoes?mes=${month}&categoria=${slice.id}` });
    }
  }

  // 5. Notícia boa: gastando pelo menos 10% menos que no mesmo período do mês anterior.
  const s = samePeriodSpend(expenses, month, today);
  if (s.previousCents > 0 && s.currentCents > 0 && s.currentCents <= s.previousCents * 0.9) {
    out.push({ id: "less", tone: "positive", title: "Você está gastando menos", detail: `${formatBRL(s.previousCents - s.currentCents)} a menos que ${s.wholeMonth ? "no mês anterior" : "no mesmo período do mês anterior"}.`, href: `/transacoes?mes=${month}` });
  }

  const order = { warning: 0, positive: 1, info: 2 };
  // No máximo 2 do mesmo tipo, para um assunto não esconder os outros.
  const kind = (i: Insight) => i.id.split("-")[0];
  return out
    .filter((i, at) => out.slice(0, at).filter((x) => kind(x) === kind(i)).length < 2)
    .sort((x, y) => order[x.tone] - order[y.tone])
    .slice(0, limit);
}
