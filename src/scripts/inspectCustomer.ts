/**
 * READ-ONLY check of one customer's records against the Daily Report.
 * It never writes, updates or deletes anything.
 *
 *   npm run inspect:customer -- Usman
 *
 * Prints the customer's bills (newest last), the payments recorded on each,
 * advance deposits and manual arrears, the live balances the app uses on
 * Create Bill, and the balance the Daily Report calculates at the end of each
 * bill day. The "Daily Report" balance on the day of the last bill must equal
 * that bill's remaining balance.
 */
import mongoose from "mongoose";
import { connectDB } from "../config/db";
import Customer from "../models/Customer";
import Bill from "../models/Bill";
import Payment from "../models/Payment";
import Advance from "../models/Advance";
import Arrears from "../models/Arrears";
import {
  customerOutstanding,
  customerAdvanceBalance,
  splitNetBalance,
} from "../controllers/bill.controller";
import {
  CustomerTimeline,
  BillRec,
  purchaseAmount,
} from "../utils/customerTimeline";

const money = (n: any) =>
  (Number(n) || 0).toLocaleString("en-US", { maximumFractionDigits: 2 });
const day = (d: Date) => new Date(d).toISOString().slice(0, 10);

async function main() {
  const term = process.argv
    .slice(2)
    .filter((a) => !a.startsWith("--"))
    .join(" ")
    .trim();
  if (!term) {
    console.log(
      "Usage: npm run inspect:customer -- <part of the customer name>",
    );
    process.exit(1);
  }
  await connectDB();
  const rx = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
  const customers = await Customer.find({
    $or: [{ fullName: rx }, { displayId: rx }, { phone: rx }],
  }).lean();
  if (!customers.length) console.log(`No customer matches "${term}".`);

  for (const c of customers as any[]) {
    const id = String(c._id);
    console.log(
      `\n==================================================================`,
    );
    console.log(`${c.fullName} (${c.displayId}) - ${c.city} - ${c.phone}`);
    console.log(
      `==================================================================`,
    );

    const [bills, payments, advances, arrears, net, liveAdv] =
      await Promise.all([
        Bill.find({ customerId: id }).sort({ date: 1, createdAt: 1 }).lean(),
        Payment.find({ customerId: id }).sort({ paymentDate: 1 }).lean(),
        Advance.find({ customerId: id }).sort({ date: 1 }).lean(),
        Arrears.find({ customerId: id }).sort({ date: 1 }).lean(),
        customerOutstanding(id),
        customerAdvanceBalance(id),
      ]);

    const paidBy = new Map<string, number>();
    for (const p of payments as any[])
      paidBy.set(
        String(p.billId),
        (paidBy.get(String(p.billId)) || 0) + p.receivedAmount,
      );

    console.log(`\nBILLS (${bills.length})`);
    for (const b of bills as any[]) {
      const rows = paidBy.get(String(b._id)) || 0;
      const flag =
        Math.abs(rows - (b.receivedAmount || 0)) > 0.005
          ? "  <-- received amount differs from payment rows"
          : "";
      console.log(
        `  ${b.displayId}  ${day(b.date)}  purchase ${money(purchaseAmount({ id: "", dayKey: "", ...b } as any))}  previous ${money(b.previousArrears)}  advanceCredit ${money(b.advanceCredit)}  advanceUsed ${money(b.advanceUsed)}  grand ${money(b.grandTotal)}  received ${money(b.receivedAmount)} (payment rows ${money(rows)})  remaining ${money(b.remainingBalance)}${b.absorbedIntoBillId ? "  [carried into a newer bill]" : ""}${flag}`,
      );
    }
    console.log(`\nADVANCE DEPOSITS (${advances.length})`);
    for (const a of advances as any[])
      console.log(
        `  ${a.displayId}  ${day(a.date)}  amount ${money(a.amount)}  remaining ${money(a.remainingAdvance)}`,
      );
    console.log(`\nMANUAL ARREARS (${arrears.length})`);
    for (const a of arrears as any[])
      console.log(
        `  ${a.displayId}  ${day(a.date)}  amount ${money(a.amount)}  remaining ${money(a.remainingArrears)}`,
      );

    const live = splitNetBalance(net);
    console.log(`\nLIVE BALANCE (what Create Bill shows)`);
    console.log(
      `  Arrears ${money(live.previousArrears)}   Advance ${money(live.advanceCredit + liveAdv)} (credit ${money(live.advanceCredit)} + deposits ${money(liveAdv)})`,
    );

    const recs: BillRec[] = (bills as any[]).map((b) => ({
      id: String(b._id),
      dayKey: day(b.date),
      createdAt: b.createdAt,
      subtotal: b.subtotal,
      discount: b.discount,
      deliveryCharges: b.deliveryCharges,
      rentCharges: b.rentCharges,
      extraCharges: b.extraCharges,
      previousArrears: b.previousArrears,
      advanceCredit: b.advanceCredit,
      advanceUsed: b.advanceUsed,
      grandTotal: b.grandTotal,
      receivedAmount: b.receivedAmount,
      absorbedIntoBillId: b.absorbedIntoBillId
        ? String(b.absorbedIntoBillId)
        : null,
    }));
    const t = new CustomerTimeline(
      recs,
      (payments as any[]).map((p) => ({
        billId: String(p.billId),
        amount: p.receivedAmount,
        dayKey: day(p.paymentDate),
      })),
      (advances as any[]).map((a) => ({
        amount: a.amount,
        dayKey: day(a.date),
      })),
      (arrears as any[]).map((a) => ({
        amount: a.amount,
        dayKey: day(a.date),
        createdAt: a.createdAt,
      })),
    );
    console.log(
      `\nDAILY REPORT balance at the end of each bill day (UTC dates)`,
    );
    for (const k of [...new Set(recs.map((r) => r.dayKey))]) {
      const s = t.stateAt(k);
      console.log(
        `  ${k}  arrears ${money(s.arrears)}  advance ${money(s.advance)}  remaining ${money(s.remaining)}`,
      );
    }
    const lastBill: any = (bills as any[])[bills.length - 1];
    if (lastBill) {
      const s = t.stateAt(day(new Date()));
      const ok =
        Math.abs(s.arrears - live.previousArrears) < 0.01 &&
        Math.abs(s.advance - (live.advanceCredit + liveAdv)) < 0.01;
      console.log(
        `\nLAST BILL ${lastBill.displayId}: remaining ${money(lastBill.remainingBalance)}`,
      );
      console.log(
        `Daily Report today: arrears ${money(s.arrears)}, advance ${money(s.advance)}  ->  ${ok ? "MATCHES the live balance" : "DIFFERS from the live balance (review the flagged bills above)"}`,
      );
    }
  }
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
