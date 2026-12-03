/**
 * A customer's balance AS OF the end of any given day, rebuilt from the
 * records that already exist (bills, their payments, advance deposits and
 * manually entered arrears). Nothing is written or changed.
 *
 * It follows the same business rules the billing screens use today:
 *
 *  - A bill's grand total already carries the customer's earlier balance
 *    (previousArrears) and nets off advance credit / advance used. When a newer
 *    bill is saved, the earlier open bills are marked "carried forward"
 *    (absorbedIntoBillId), so only the NEWEST bill holds the customer's
 *    outstanding balance.
 *  - A bill's open balance = its grand total - the payments received on it.
 *  - Manually entered arrears stay outstanding until the next bill is saved.
 *  - Advance deposits are separate: deposited amount - advance used on bills.
 *
 *  Arrears  = what the customer still owes (never negative)
 *  Advance  = unused deposits + any overpayment credit
 *  Remaining balance = Arrears - Advance
 *
 * On the day of a customer's last bill this gives exactly that bill's
 * remaining balance, which is also what Create Bill shows as "Existing Arrears".
 */

export interface BillRec {
  id: string;
  /** day key of the bill date, YYYY-MM-DD */
  dayKey: string;
  createdAt?: Date | null;
  subtotal?: number;
  discount?: number;
  deliveryCharges?: number;
  rentCharges?: number;
  extraCharges?: number;
  previousArrears?: number;
  advanceCredit?: number;
  advanceUsed?: number;
  grandTotal: number;
  receivedAmount?: number;
  absorbedIntoBillId?: string | null;
}

export interface PaymentRec {
  billId: string;
  amount: number;
  /** day key the payment falls on, YYYY-MM-DD */
  dayKey: string;
}

export interface DepositRec {
  amount: number;
  dayKey: string;
}

export interface ArrearsRec {
  amount: number;
  dayKey: string;
  createdAt?: Date | null;
}

export interface BalanceState {
  /** what the customer owes (>= 0) */
  arrears: number;
  /** unused advance deposits + overpayment credit */
  advance: number;
  /** unused advance deposits only */
  deposits: number;
  /** arrears - advance */
  remaining: number;
}

const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;
const num = (n: unknown) => Number(n) || 0;

/** What the customer bought on this bill: goods - discount + delivery + rent + extra. */
export function purchaseAmount(b: BillRec): number {
  const hasCharges =
    b.subtotal !== undefined && b.subtotal !== null && Number(b.subtotal) !== 0;
  if (hasCharges) {
    return round2(
      num(b.subtotal) -
        num(b.discount) +
        num(b.deliveryCharges) +
        num(b.rentCharges) +
        num(b.extraCharges),
    );
  }
  // Very old bills without a stored subtotal: strip the carried balance off the grand total.
  return round2(
    num(b.grandTotal) -
      num(b.previousArrears) +
      num(b.advanceCredit) +
      num(b.advanceUsed),
  );
}

export class CustomerTimeline {
  private bills: BillRec[];
  private byId = new Map<string, BillRec>();
  private paymentsByBill = new Map<string, PaymentRec[]>();
  private shortfallByBill = new Map<string, number>();

  constructor(
    bills: BillRec[],
    payments: PaymentRec[],
    private deposits: DepositRec[],
    private arrears: ArrearsRec[],
  ) {
    this.bills = [...bills].sort(
      (a, b) =>
        a.dayKey.localeCompare(b.dayKey) ||
        (a.createdAt?.getTime() || 0) - (b.createdAt?.getTime() || 0) ||
        a.id.localeCompare(b.id),
    );
    for (const b of this.bills) this.byId.set(b.id, b);
    for (const p of payments) {
      const list = this.paymentsByBill.get(p.billId) || [];
      list.push(p);
      this.paymentsByBill.set(p.billId, list);
    }
    // A bill can say "received X" while its payment rows add up to less (older
    // records). The bill's own received amount is what the customer sees on the
    // bill, so the missing part counts as received on the bill's date.
    for (const b of this.bills) {
      const rows = this.paymentsByBill.get(b.id) || [];
      const recorded = rows.reduce((s, p) => s + num(p.amount), 0);
      const gap = round2(num(b.receivedAmount) - recorded);
      if (gap > 0.005) this.shortfallByBill.set(b.id, gap);
    }
  }

  /** Received on the bill itself but missing from the payment rows (see constructor). */
  shortfall(billId: string): number {
    return this.shortfallByBill.get(billId) || 0;
  }

  /** Total received on a bill up to and including `dayKey`. */
  paidOnBill(b: BillRec, dayKey: string): number {
    let paid = 0;
    for (const p of this.paymentsByBill.get(b.id) || []) {
      if (p.dayKey <= dayKey) paid += num(p.amount);
    }
    if (b.dayKey <= dayKey) paid += this.shortfall(b.id);
    return round2(paid);
  }

  /** True when a newer bill, dated on/before `dayKey`, already carries this bill's balance. */
  private isCarriedForward(
    index: number,
    upTo: BillRec[],
    dayKey: string,
  ): boolean {
    const b = upTo[index];
    if (b.absorbedIntoBillId) {
      const absorber = this.byId.get(String(b.absorbedIntoBillId));
      return !!absorber && absorber.dayKey <= dayKey;
    }
    // Records saved before bills were marked as carried forward: a later bill that
    // shows previous arrears already contains the earlier open balances.
    for (let j = index + 1; j < upTo.length; j++) {
      if (num(upTo[j].previousArrears) > 0) return true;
    }
    return false;
  }

  stateAt(dayKey: string): BalanceState {
    const upTo = this.bills.filter((b) => b.dayKey <= dayKey);

    let dues = 0;
    upTo.forEach((b, i) => {
      if (this.isCarriedForward(i, upTo, dayKey)) return;
      dues += num(b.grandTotal) - this.paidOnBill(b, dayKey);
    });

    // manual arrears stay outstanding until the next bill is saved
    for (const a of this.arrears) {
      if (a.dayKey > dayKey) continue;
      const consumed = upTo.some((b) =>
        a.createdAt && b.createdAt
          ? b.createdAt.getTime() >= a.createdAt.getTime()
          : b.dayKey >= a.dayKey,
      );
      if (!consumed) dues += num(a.amount);
    }

    const deposited = this.deposits
      .filter((d) => d.dayKey <= dayKey)
      .reduce((s, d) => s + num(d.amount), 0);
    const used = upTo.reduce((s, b) => s + num(b.advanceUsed), 0);
    const deposits = Math.max(0, round2(deposited - used));

    dues = round2(dues);
    const arrears = round2(Math.max(dues, 0));
    const advance = round2(deposits + Math.max(-dues, 0));
    return { arrears, advance, deposits, remaining: round2(arrears - advance) };
  }
}
