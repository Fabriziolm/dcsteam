export type FinancialInvoice = {
  amount_with_tax: number;
  paid_amount: number;
  status: string;
  source_system?: string | null;
  withholding_amount?: number;
};

export type CashMovementAmount = {
  source_key: string;
  movement_type: string;
  amount: number;
};

export type CashClosing = { source_key: string; balance: number; balance_date: string };

export function hasPaidAmountDifference(row: FinancialInvoice) {
  return row.status.trim().toLowerCase() === "pagado"
    && Number(row.amount_with_tax) - Number(row.paid_amount || 0) >= 0.01;
}

export async function readFinancialRows<T, E>(
  page: (start: number, end: number) => PromiseLike<{ data: T[] | null; error: E | null }>,
) {
  const rows: T[] = [];
  const pageSize = 500;
  for (let start = 0; ; start += pageSize) {
    const { data, error } = await page(start, start + pageSize - 1);
    if (error) return { data: null, error };
    if (!data?.length) break;
    rows.push(...data);
    if (data.length < pageSize) break;
  }
  return { data: rows, error: null };
}

export function invoicePendingBalance(row: FinancialInvoice) {
  const status = row.status.trim().toLowerCase();
  if (status === "pagado" || status === "anulada") return 0;
  const withholding = row.source_system === "google_sheets" ? Number(row.withholding_amount) || 0 : 0;
  return Math.max(0, (Number(row.amount_with_tax) || 0) - withholding - invoiceCollectedAmount(row));
}

export function invoiceCollectedAmount(row: FinancialInvoice) {
  const status = row.status.trim().toLowerCase();
  if (row.source_system === "google_sheets" && status === "pendiente") return 0;
  return Number(row.paid_amount) || 0;
}

export function summarizeInvoices(rows: FinancialInvoice[]) {
  return rows.reduce((totals, row) => {
    const billed = Number(row.amount_with_tax) || 0;
    const collected = invoiceCollectedAmount(row);
    const pending = invoicePendingBalance(row);
    return {
      billed: totals.billed + billed,
      collected: totals.collected + collected,
      pending: totals.pending + pending,
      pendingCount: totals.pendingCount + Number(pending > 0),
      paidWithDifference: totals.paidWithDifference + Number(hasPaidAmountDifference(row)),
    };
  }, { billed: 0, collected: 0, pending: 0, pendingCount: 0, paidWithDifference: 0 });
}

export function summarizeCash(rows: CashMovementAmount[]) {
  return rows.reduce((totals, row) => {
    const amount = Number(row.amount);
    if (row.movement_type === "Ingreso") totals.income += amount;
    if (row.movement_type === "Egreso") totals.expense += amount;
    return totals;
  }, { income: 0, expense: 0 });
}

export function currentCashBalance(rows: CashMovementAmount[], closing: CashClosing | null) {
  const sheetRow = (key: string) => Number(key.split(":")[1]) || 0;
  const movements = closing ? rows.filter(row => sheetRow(row.source_key) > sheetRow(closing.source_key)) : rows;
  const { income, expense } = summarizeCash(movements);
  return Number(closing?.balance || 0) + income - expense;
}
