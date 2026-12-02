// // import { Response } from "express";
// // import Bill from "../models/Bill";
// // import Customer from "../models/Customer";
// // import Payment from "../models/Payment";
// // import Advance from "../models/Advance";
// // import { asyncHandler } from "../utils/asyncHandler";
// // import { ok, fail } from "../utils/apiResponse";
// // import { AuthRequest } from "../types";
// // import { customerOutstanding } from "./bill.controller";

// // function filterByPeriod<T extends { date: Date }>(
// //   rows: T[],
// //   period: string,
// // ): T[] {
// //   const now = new Date();
// //   if (period === "daily")
// //     return rows.filter(
// //       (r) => new Date(r.date).toDateString() === now.toDateString(),
// //     );
// //   if (period === "weekly") {
// //     const wk = new Date(now);
// //     wk.setDate(now.getDate() - 7);
// //     return rows.filter((r) => new Date(r.date) >= wk);
// //   }
// //   if (period === "monthly")
// //     return rows.filter((r) => {
// //       const d = new Date(r.date);
// //       return (
// //         d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear()
// //       );
// //     });
// //   if (period === "yearly")
// //     return rows.filter(
// //       (r) => new Date(r.date).getFullYear() === now.getFullYear(),
// //     );
// //   return rows;
// // }

// // export const salesReport = asyncHandler(
// //   async (req: AuthRequest, res: Response) => {
// //     const period = String(req.query.period || "monthly");
// //     const bills = await Bill.find()
// //       .populate("customerId", "fullName")
// //       .sort({ date: -1 });
// //     const filtered: typeof bills =
// //       period === "all" ? bills : filterByPeriod(bills, period);
// //     const total = filtered.reduce((s, b) => s + Number(b.grandTotal || 0), 0);
// //     return ok(res, { bills: filtered, total }, "Sales report generated.");
// //   },
// // );

// // export const ledgerReport = asyncHandler(
// //   async (req: AuthRequest, res: Response) => {
// //     const { customerId } = req.query;
// //     if (!customerId) return fail(res, "customerId is required.", 400);

// //     const [bills, payments, advances] = await Promise.all([
// //       Bill.find({ customerId }),
// //       Payment.find({ customerId }),
// //       Advance.find({ customerId }),
// //     ]);

// //     const rows: any[] = [];
// //     bills.forEach((b) =>
// //       rows.push({
// //         date: b.date,
// //         type: "Bill",
// //         ref: b.displayId,
// //         debit: b.grandTotal,
// //         credit: 0,
// //       }),
// //     );
// //     payments.forEach((p) =>
// //       rows.push({
// //         date: p.paymentDate,
// //         type: "Payment",
// //         ref: p.displayId,
// //         debit: 0,
// //         credit: p.receivedAmount,
// //       }),
// //     );
// //     advances.forEach((a) =>
// //       rows.push({
// //         date: a.date,
// //         type: "Advance Deposit",
// //         ref: a.displayId,
// //         debit: 0,
// //         credit: a.amount,
// //       }),
// //     );
// //     rows.sort(
// //       (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime(),
// //     );

// //     return ok(res, rows, "Ledger report generated.");
// //   },
// // );

// // export const outstandingReport = asyncHandler(
// //   async (req: AuthRequest, res: Response) => {
// //     const customers = await Customer.find();
// //     const owing: { customer: (typeof customers)[number]; due: number }[] = [];
// //     for (const c of customers) {
// //       const due = await customerOutstanding(String(c._id));
// //       if (due > 0) owing.push({ customer: c, due });
// //     }
// //     owing.sort((a, b) => b.due - a.due);
// //     return ok(res, owing, "Outstanding report generated.");
// //   },
// // );

// // export const productSalesReport = asyncHandler(
// //   async (req: AuthRequest, res: Response) => {
// //     const bills = await Bill.find();
// //     const map: Record<
// //       string,
// //       { name: string; packets: number; total: number }
// //     > = {};
// //     bills.forEach((b) => {
// //       b.items.forEach((i) => {
// //         const key = String(i.productId || i.productName);
// //         if (!map[key]) map[key] = { name: i.productName, packets: 0, total: 0 };
// //         map[key].packets += Number(i.packets);
// //         map[key].total += Number(i.total);
// //       });
// //     });
// //     const rows = Object.values(map).sort((a, b) => b.total - a.total);
// //     return ok(res, rows, "Product sales report generated.");
// //   },
// // );

// // export const paymentReport = asyncHandler(
// //   async (req: AuthRequest, res: Response) => {
// //     const payments = await Payment.find()
// //       .populate("customerId", "fullName")
// //       .populate("billId", "displayId")
// //       .sort({ paymentDate: -1 });
// //     const total = payments.reduce(
// //       (s, p) => s + Number(p.receivedAmount || 0),
// //       0,
// //     );
// //     return ok(res, { payments, total }, "Payment report generated.");
// //   },
// // );

// // export const advanceReport = asyncHandler(
// //   async (req: AuthRequest, res: Response) => {
// //     const advances = await Advance.find()
// //       .populate("customerId", "fullName")
// //       .sort({ date: -1 });
// //     return ok(res, advances, "Advance report generated.");
// //   },
// // );

// import { Response } from "express";
// import Bill from "../models/Bill";
// import Customer from "../models/Customer";
// import Payment from "../models/Payment";
// import Advance from "../models/Advance";
// import { asyncHandler } from "../utils/asyncHandler";
// import { ok, fail } from "../utils/apiResponse";
// import { AuthRequest } from "../types";
// import Arrears from "../models/Arrears";
// import Product from "../models/Product";

// /**
//  * Date filter for a report period, answered by MongoDB (indexed) instead of
//  * loading every bill and filtering in Node. Same rules as before:
//  * daily = today, weekly = last 7 days, monthly = this calendar month,
//  * yearly = this calendar year, anything else = all time.
//  */
// function periodFilter(period: string): Record<string, any> {
//   const now = new Date();
//   const y = now.getFullYear();
//   const m = now.getMonth();
//   const d = now.getDate();
//   if (period === "daily")
//     return { date: { $gte: new Date(y, m, d), $lt: new Date(y, m, d + 1) } };
//   if (period === "weekly") {
//     const wk = new Date(now);
//     wk.setDate(now.getDate() - 7);
//     return { date: { $gte: wk } };
//   }
//   if (period === "monthly")
//     return { date: { $gte: new Date(y, m, 1), $lt: new Date(y, m + 1, 1) } };
//   if (period === "yearly")
//     return { date: { $gte: new Date(y, 0, 1), $lt: new Date(y + 1, 0, 1) } };
//   return {};
// }

// export const salesReport = asyncHandler(
//   async (req: AuthRequest, res: Response) => {
//     const period = String(req.query.period || "monthly");
//     const bills = await Bill.find(periodFilter(period))
//       .select("displayId customerId date grandTotal items")
//       .populate("customerId", "fullName")
//       .sort({ date: -1 })
//       .lean();
//     const total = bills.reduce((s, b: any) => s + Number(b.grandTotal || 0), 0);
//     return ok(res, { bills, total }, "Sales report generated.");
//   },
// );

// export const ledgerReport = asyncHandler(
//   async (req: AuthRequest, res: Response) => {
//     const { customerId } = req.query;
//     if (!customerId) return fail(res, "customerId is required.", 400);

//     const [bills, payments, advances] = await Promise.all([
//       Bill.find({ customerId }).select("date displayId grandTotal").lean(),
//       Payment.find({ customerId })
//         .select("paymentDate displayId receivedAmount")
//         .lean(),
//       Advance.find({ customerId }).select("date displayId amount").lean(),
//     ]);

//     const rows: any[] = [];
//     bills.forEach((b) =>
//       rows.push({
//         date: b.date,
//         type: "Bill",
//         ref: b.displayId,
//         debit: b.grandTotal,
//         credit: 0,
//       }),
//     );
//     payments.forEach((p) =>
//       rows.push({
//         date: p.paymentDate,
//         type: "Payment",
//         ref: p.displayId,
//         debit: 0,
//         credit: p.receivedAmount,
//       }),
//     );
//     advances.forEach((a) =>
//       rows.push({
//         date: a.date,
//         type: "Advance Deposit",
//         ref: a.displayId,
//         debit: 0,
//         credit: a.amount,
//       }),
//     );
//     rows.sort(
//       (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime(),
//     );

//     return ok(res, rows, "Ledger report generated.");
//   },
// );

// export const outstandingReport = asyncHandler(
//   async (req: AuthRequest, res: Response) => {
//     // Same total as before (open bill balances + manual arrears not yet billed),
//     // but computed with two aggregations instead of two queries per customer.
//     const [billRows, arrearRows, customers] = await Promise.all([
//       Bill.aggregate([
//         { $match: { absorbedIntoBillId: null } },
//         {
//           $group: {
//             _id: "$customerId",
//             due: { $sum: { $ifNull: ["$remainingBalance", 0] } },
//           },
//         },
//       ]),
//       Arrears.aggregate([
//         {
//           $group: {
//             _id: "$customerId",
//             due: { $sum: { $ifNull: ["$remainingArrears", 0] } },
//           },
//         },
//       ]),
//       Customer.find().lean(),
//     ]);
//     const dues = new Map<string, number>();
//     for (const r of billRows)
//       dues.set(
//         String(r._id),
//         (dues.get(String(r._id)) || 0) + Number(r.due || 0),
//       );
//     for (const r of arrearRows)
//       dues.set(
//         String(r._id),
//         (dues.get(String(r._id)) || 0) + Number(r.due || 0),
//       );

//     const owing = customers
//       .map((c) => ({ customer: c, due: dues.get(String(c._id)) || 0 }))
//       .filter((o) => o.due > 0)
//       .sort((a, b) => b.due - a.due);
//     return ok(res, owing, "Outstanding report generated.");
//   },
// );

// /**
//  * Product sales straight from the bill line items stored in the database.
//  * Per product: type, packets sold, total quantity and revenue (sum of the
//  * line totals), for the chosen period. Old bills that were saved without a
//  * type get it from the product record.
//  */
// export const productSalesReport = asyncHandler(
//   async (req: AuthRequest, res: Response) => {
//     const period = String(req.query.period || "all");
//     const grouped = await Bill.aggregate([
//       { $match: periodFilter(period) },
//       { $unwind: "$items" },
//       {
//         $group: {
//           _id: { $ifNull: ["$items.productId", "$items.productName"] },
//           name: { $last: "$items.productName" },
//           type: { $max: { $ifNull: ["$items.type", ""] } },
//           qtyPerPacket: { $last: "$items.qtyPerPacket" },
//           packets: { $sum: { $ifNull: ["$items.packets", 0] } },
//           totalQty: { $sum: { $ifNull: ["$items.totalQty", 0] } },
//           total: { $sum: { $ifNull: ["$items.total", 0] } },
//           bills: { $addToSet: "$_id" },
//         },
//       },
//       { $sort: { total: -1 } },
//     ]);

//     const needLookup = grouped
//       .filter((g) => (!g.type || !g.name) && g._id && typeof g._id !== "string")
//       .map((g) => g._id);
//     const products = needLookup.length
//       ? await Product.find({ _id: { $in: needLookup } })
//           .select("type description")
//           .lean()
//       : [];
//     const byId = new Map(products.map((p: any) => [String(p._id), p]));

//     const rows = grouped.map((g) => {
//       const prod: any = byId.get(String(g._id));
//       return {
//         productId: typeof g._id === "string" ? null : String(g._id),
//         name: g.name || prod?.description || "—",
//         type: g.type || prod?.type || "—",
//         qtyPerPacket: g.qtyPerPacket || "",
//         packets: g.packets,
//         totalQty: g.totalQty,
//         total: g.total,
//         billCount: g.bills.length,
//       };
//     });
//     return ok(res, rows, "Product sales report generated.");
//   },
// );

// export const paymentReport = asyncHandler(
//   async (req: AuthRequest, res: Response) => {
//     const payments = await Payment.find()
//       .populate("customerId", "fullName")
//       .populate("billId", "displayId")
//       .sort({ paymentDate: -1 })
//       .lean();
//     const total = payments.reduce(
//       (s, p) => s + Number(p.receivedAmount || 0),
//       0,
//     );
//     return ok(res, { payments, total }, "Payment report generated.");
//   },
// );

// export const advanceReport = asyncHandler(
//   async (req: AuthRequest, res: Response) => {
//     const advances = await Advance.find()
//       .populate("customerId", "fullName")
//       .sort({ date: -1 })
//       .lean();
//     return ok(res, advances, "Advance report generated.");
//   },
// );

import { Response } from "express";
import Bill from "../models/Bill";
import Customer from "../models/Customer";
import Payment from "../models/Payment";
import Advance from "../models/Advance";
import { asyncHandler } from "../utils/asyncHandler";
import { ok, fail } from "../utils/apiResponse";
import { AuthRequest } from "../types";
import Arrears from "../models/Arrears";
import Product from "../models/Product";

const YMD_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Reads a YYYY-MM-DD query value as UTC midnight (the way bill dates are stored). */
function readYmd(value: any, label: string): Date | null {
  if (value === undefined || value === null || value === "") return null;
  const text = String(value).trim();
  const d = new Date(`${text}T00:00:00.000Z`);
  if (!YMD_RE.test(text) || isNaN(d.getTime())) {
    throw Object.assign(
      new Error(`${label} must be a valid date (YYYY-MM-DD).`),
      { status: 400 },
    );
  }
  return d;
}

interface ReportRange {
  /** from / to as YYYY-MM-DD, echoed back so the screen can show what was applied */
  from: string | null;
  to: string | null;
  /** [start, end) for bill dates (stored as UTC midnight of the bill date) */
  bill: { $gte?: Date; $lt?: Date } | null;
  /** [start, end) for payments / advances (timestamps, so the client's time zone is applied) */
  pay: { $gte?: Date; $lt?: Date } | null;
}

/**
 * One date range for every report.
 *  - ?from=YYYY-MM-DD&to=YYYY-MM-DD   custom range, both days INCLUDED (either may be left out)
 *  - ?period=daily|weekly|monthly|yearly|all   same ranges as before, worked out on the server
 * The range is answered by MongoDB (indexed), never by filtering in Node.
 */
function resolveRange(query: any): ReportRange {
  const tz = Number(query.tzOffset) || 0; // minutes, like Date.getTimezoneOffset()
  const from = readYmd(query.from, "From date");
  const to = readYmd(query.to, "To date");

  if (from || to) {
    if (from && to && from > to) {
      throw Object.assign(new Error("From date cannot be after To date."), {
        status: 400,
      });
    }
    const end = to ? new Date(to.getTime() + 86_400_000) : null; // include the whole "to" day
    const bill: any = {};
    const pay: any = {};
    if (from) {
      bill.$gte = from;
      pay.$gte = new Date(from.getTime() + tz * 60_000);
    }
    if (end) {
      bill.$lt = end;
      pay.$lt = new Date(end.getTime() + tz * 60_000);
    }
    return {
      from: from ? String(query.from).trim() : null,
      to: to ? String(query.to).trim() : null,
      bill,
      pay,
    };
  }

  const period = String(query.period || "");
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  const d = now.getDate();
  let start: Date | null = null;
  let end: Date | null = null;
  if (period === "daily") {
    start = new Date(y, m, d);
    end = new Date(y, m, d + 1);
  } else if (period === "weekly") {
    start = new Date(now);
    start.setDate(now.getDate() - 7);
  } else if (period === "monthly") {
    start = new Date(y, m, 1);
    end = new Date(y, m + 1, 1);
  } else if (period === "yearly") {
    start = new Date(y, 0, 1);
    end = new Date(y + 1, 0, 1);
  }
  const range: any = {};
  if (start) range.$gte = start;
  if (end) range.$lt = end;
  const has = Object.keys(range).length > 0;
  return {
    from: null,
    to: null,
    bill: has ? range : null,
    pay: has ? range : null,
  };
}

/** Turns a thrown 400 (bad date) into a normal API error response. */
function rangeOr400(req: AuthRequest, res: Response): ReportRange | null {
  try {
    return resolveRange(req.query);
  } catch (err: any) {
    fail(res, err.message, err.status || 400);
    return null;
  }
}

const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

export const salesReport = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    // sales has always defaulted to the current month when nothing is chosen
    if (!req.query.from && !req.query.to && !req.query.period)
      req.query.period = "monthly";
    const range = rangeOr400(req, res);
    if (!range) return;

    const bills = await Bill.find(range.bill ? { date: range.bill } : {})
      .select(
        "displayId customerId date grandTotal previousArrears advanceCredit advanceUsed items",
      )
      .populate("customerId", "fullName")
      .sort({ date: -1, createdAt: -1 })
      .lean();

    // grandTotal also carries the customer's old balance forward and nets off advances,
    // so the real SALE of a bill is its own amount: subtotal - discount + charges.
    const rows = bills.map((b: any) => ({
      ...b,
      saleAmount: round2(
        (Number(b.grandTotal) || 0) -
          (Number(b.previousArrears) || 0) +
          (Number(b.advanceCredit) || 0) +
          (Number(b.advanceUsed) || 0),
      ),
    }));
    const total = round2(
      rows.reduce((s, b: any) => s + Number(b.grandTotal || 0), 0),
    );
    const totalSales = round2(rows.reduce((s, b: any) => s + b.saleAmount, 0));
    return ok(
      res,
      {
        bills: rows,
        total,
        totalSales,
        billCount: rows.length,
        from: range.from,
        to: range.to,
      },
      "Sales report generated.",
    );
  },
);

export const ledgerReport = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const { customerId } = req.query;
    if (!customerId) return fail(res, "customerId is required.", 400);

    const [bills, payments, advances] = await Promise.all([
      Bill.find({ customerId }).select("date displayId grandTotal").lean(),
      Payment.find({ customerId })
        .select("paymentDate displayId receivedAmount")
        .lean(),
      Advance.find({ customerId }).select("date displayId amount").lean(),
    ]);

    const rows: any[] = [];
    bills.forEach((b) =>
      rows.push({
        date: b.date,
        type: "Bill",
        ref: b.displayId,
        debit: b.grandTotal,
        credit: 0,
      }),
    );
    payments.forEach((p) =>
      rows.push({
        date: p.paymentDate,
        type: "Payment",
        ref: p.displayId,
        debit: 0,
        credit: p.receivedAmount,
      }),
    );
    advances.forEach((a) =>
      rows.push({
        date: a.date,
        type: "Advance Deposit",
        ref: a.displayId,
        debit: 0,
        credit: a.amount,
      }),
    );
    rows.sort(
      (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime(),
    );

    return ok(res, rows, "Ledger report generated.");
  },
);

export const outstandingReport = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    // Same total as before (open bill balances + manual arrears not yet billed),
    // but computed with two aggregations instead of two queries per customer.
    const [billRows, arrearRows, customers] = await Promise.all([
      Bill.aggregate([
        { $match: { absorbedIntoBillId: null } },
        {
          $group: {
            _id: "$customerId",
            due: { $sum: { $ifNull: ["$remainingBalance", 0] } },
          },
        },
      ]),
      Arrears.aggregate([
        {
          $group: {
            _id: "$customerId",
            due: { $sum: { $ifNull: ["$remainingArrears", 0] } },
          },
        },
      ]),
      Customer.find().lean(),
    ]);
    const dues = new Map<string, number>();
    for (const r of billRows)
      dues.set(
        String(r._id),
        (dues.get(String(r._id)) || 0) + Number(r.due || 0),
      );
    for (const r of arrearRows)
      dues.set(
        String(r._id),
        (dues.get(String(r._id)) || 0) + Number(r.due || 0),
      );

    const owing = customers
      .map((c) => ({ customer: c, due: dues.get(String(c._id)) || 0 }))
      .filter((o) => o.due > 0)
      .sort((a, b) => b.due - a.due);
    return ok(res, owing, "Outstanding report generated.");
  },
);

/**
 * Product sales straight from the bill line items stored in the database.
 * Per product: type, packets sold, total quantity and revenue (sum of the
 * line totals), for the chosen period. Old bills that were saved without a
 * type get it from the product record.
 */
export const productSalesReport = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    if (!req.query.from && !req.query.to && !req.query.period)
      req.query.period = "all";
    const range = rangeOr400(req, res);
    if (!range) return;
    const grouped = await Bill.aggregate([
      { $match: range.bill ? { date: range.bill } : {} },
      { $unwind: "$items" },
      {
        $group: {
          _id: { $ifNull: ["$items.productId", "$items.productName"] },
          name: { $last: "$items.productName" },
          type: { $max: { $ifNull: ["$items.type", ""] } },
          qtyPerPacket: { $last: "$items.qtyPerPacket" },
          packets: { $sum: { $ifNull: ["$items.packets", 0] } },
          totalQty: { $sum: { $ifNull: ["$items.totalQty", 0] } },
          total: { $sum: { $ifNull: ["$items.total", 0] } },
          bills: { $addToSet: "$_id" },
        },
      },
      { $sort: { total: -1 } },
    ]);

    const needLookup = grouped
      .filter((g) => (!g.type || !g.name) && g._id && typeof g._id !== "string")
      .map((g) => g._id);
    const products = needLookup.length
      ? await Product.find({ _id: { $in: needLookup } })
          .select("type description")
          .lean()
      : [];
    const byId = new Map(products.map((p: any) => [String(p._id), p]));

    const rows = grouped.map((g) => {
      const prod: any = byId.get(String(g._id));
      return {
        productId: typeof g._id === "string" ? null : String(g._id),
        name: g.name || prod?.description || "—",
        type: g.type || prod?.type || "—",
        qtyPerPacket: g.qtyPerPacket || "",
        packets: g.packets,
        totalQty: g.totalQty,
        total: g.total,
        billCount: g.bills.length,
      };
    });
    return ok(res, rows, "Product sales report generated.");
  },
);

export const paymentReport = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const range = rangeOr400(req, res);
    if (!range) return;
    const payments = await Payment.find(
      range.pay ? { paymentDate: range.pay } : {},
    )
      .populate("customerId", "fullName")
      .populate("billId", "displayId")
      .sort({ paymentDate: -1 })
      .lean();
    const total = payments.reduce(
      (s, p) => s + Number(p.receivedAmount || 0),
      0,
    );
    return ok(res, { payments, total }, "Payment report generated.");
  },
);

export const advanceReport = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const range = rangeOr400(req, res);
    if (!range) return;
    const advances = await Advance.find(range.pay ? { date: range.pay } : {})
      .populate("customerId", "fullName")
      .sort({ date: -1 })
      .lean();
    return ok(res, advances, "Advance report generated.");
  },
);
