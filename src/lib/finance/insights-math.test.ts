import { describe, expect, it } from "vitest";
import { buildInsights, categoryBreakdown, heatLevels, merchantKey, monthKpis, samePeriodSpend, spendByDay, type InsightTx } from "./insights-math";

const tx = (occurredOn: string, reais: number, description = "Mercado", extra: Partial<InsightTx> = {}): InsightTx => ({
  type: "expense",
  amountCents: Math.round(reais * 100),
  occurredOn,
  categoryId: "food",
  description,
  isFixed: false,
  isInstallment: false,
  ...extra,
});
const categories = [
  { id: "food", name: "Alimentação", parentId: null, color: "#f59e0b" },
  { id: "rest", name: "Restaurantes", parentId: "food", color: null },
];
const at = { month: "2026-12", today: "2026-12-10" };
const ids = (rows: InsightTx[]) => buildInsights({ rows, categories, ...at, limit: 20 }).map((i) => i.id);

describe("dias e categorias", () => {
  it("soma por dia e gradua sem deixar um gasto enorme apagar os outros", () => {
    const days = spendByDay([tx("2026-12-01", 2000), tx("2026-12-02", 10), tx("2026-12-02", 5), tx("2026-11-02", 9)], "2026-12");
    expect(days).toHaveLength(31);
    expect(days.slice(0, 3)).toEqual([200000, 1500, 0]);
    expect(heatLevels([0, 100, 200, 300, 1_000_000])).toEqual([0, 1, 2, 3, 4]);
    expect(heatLevels([0, 0])).toEqual([0, 0]);
  });
  it("junta subcategorias na categoria-mãe e guarda o detalhe", () => {
    const out = categoryBreakdown([tx("2026-12-01", 30), tx("2026-12-02", 60, "Pizza", { categoryId: "rest" }), tx("2026-12-03", 10, "?", { categoryId: null })], categories, "2026-12");
    expect(out.map((c) => [c.name, c.cents, c.pct])).toEqual([["Alimentação", 9000, 90], ["Sem categoria", 1000, 10]]);
    expect(out[0].items).toEqual([{ name: "Restaurantes", cents: 6000 }, { name: "Geral", cents: 3000 }]);
  });
});

describe("indicadores", () => {
  it("compara com o mesmo período do mês anterior, não com o mês inteiro", () => {
    const rows = [tx("2026-12-05", 100), tx("2026-11-05", 80), tx("2026-11-25", 900)];
    expect(samePeriodSpend(rows, at.month, at.today)).toMatchObject({ currentCents: 10000, previousCents: 8000 });
    expect(samePeriodSpend(rows, "2026-11", at.today)).toMatchObject({ currentCents: 98000, wholeMonth: true });
  });
  it("projeção repete só o dia a dia; fixas e parcelas contam uma vez", () => {
    const rows = [tx("2026-12-02", 1000, "Aluguel", { isFixed: true }), tx("2026-12-03", 500, "TV", { isInstallment: true }), tx("2026-12-04", 100), tx("2026-12-01", 4000, "Salário", { type: "income" })];
    const k = monthKpis({ rows, ...at, balanceCents: 0, pendingBillsCents: 20000 });
    expect(k.avgDailyCents).toBe(1000);
    expect(k.projectedCents).toBe(160000 + 20000 + 1000 * 21);
    expect(k.savingsPct).toBe(60);
  });
  it("sem dado suficiente fica null em vez de inventar", () => {
    expect(monthKpis({ rows: [], ...at, balanceCents: 100000, pendingBillsCents: 0 })).toMatchObject({ savingsPct: null, projectedCents: null, runwayMonths: null });
    expect(monthKpis({ rows: [tx("2026-12-01", 10)], month: "2026-12", today: "2026-12-03", balanceCents: 0, pendingBillsCents: 0 }).projectedCents).toBeNull();
  });
  it("fôlego usa só meses fechados", () => {
    const rows = [tx("2026-11-05", 1000), tx("2026-10-05", 3000), tx("2026-12-05", 9999)];
    expect(monthKpis({ rows, ...at, balanceCents: 500000, pendingBillsCents: 0 }).runwayMonths).toBe(2.5);
  });
});

describe("avisos", () => {
  it("cobrança repetida: mesmo nome e valor em até 1 dia; valores baixos e parcelas não contam", () => {
    expect(ids([tx("2026-12-01", 59.9, "Uber"), tx("2026-12-02", 59.9, "UBER")])).toContain("dup-uber");
    expect(ids([tx("2026-12-01", 5, "Ônibus"), tx("2026-12-01", 5, "Ônibus")])).toEqual([]);
    expect(ids([tx("2026-12-01", 59.9, "Uber"), tx("2026-12-04", 59.9, "Uber")])).toEqual([]);
    const parcel = { isInstallment: true };
    expect(ids([tx("2026-12-01", 100, "TV", parcel), tx("2026-12-01", 100, "TV", parcel)])).toEqual([]);
  });
  it("assinatura que se repete e assinatura que subiu", () => {
    const subs = (v: number, fixed = false) => [tx("2026-10-05", 40, "Netflix", { isFixed: fixed }), tx("2026-11-05", 40, "Netflix", { isFixed: fixed }), tx("2026-12-05", v, "Netflix.com 12", { isFixed: fixed })];
    expect(merchantKey("Netflix.com 12")).toBe("netflix com");
    const same = subs(40).map((r) => ({ ...r, description: "Netflix" }));
    expect(ids(same)).toEqual(["rec-netflix"]);
    expect(ids(same.map((r) => ({ ...r, isFixed: true })))).toEqual([]);
    const up = subs(50, true).map((r) => ({ ...r, description: "Netflix" }));
    expect(ids(up)).toEqual(["up-netflix"]);
  });
  it("categoria acima da média exige 2 meses de histórico", () => {
    const now = tx("2026-12-05", 500, "a");
    expect(ids([now, tx("2026-11-20", 200, "b"), tx("2026-10-20", 200, "c")])).toContain("cat-food");
    expect(ids([now, tx("2026-11-20", 200, "b")])).toEqual([]);
  });
  it("no máximo 2 avisos do mesmo tipo", () => {
    expect(ids(["Uber", "Cinema", "Padaria"].flatMap((d) => [tx("2026-12-01", 50, d), tx("2026-12-01", 50, d)]))).toEqual(["dup-uber", "dup-cinema"]);
  });
  it("lançamento futuro não gera aviso", () => {
    expect(ids([tx("2026-12-20", 100, "Uber"), tx("2026-12-20", 100, "Uber")])).toEqual([]);
  });
});
