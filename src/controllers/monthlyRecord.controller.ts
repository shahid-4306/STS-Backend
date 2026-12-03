// // // import { Response } from "express";
// // // import mongoose from "mongoose";
// // // import Bill from "../models/Bill";
// // // import Customer from "../models/Customer";
// // // import Payment from "../models/Payment";
// // // import Advance from "../models/Advance";
// // // import Arrears from "../models/Arrears";
// // // import Counter from "../models/Counter";
// // // import MonthlyRecord from "../models/MonthlyRecord";
// // // import { asyncHandler } from "../utils/asyncHandler";
// // // import { ok, fail } from "../utils/apiResponse";
// // // import { AuthRequest } from "../types";
// // // import { buildXlsx, XlsxSheet } from "../utils/xlsxWriter";

// // // /*  purchases       = each bill's OWN amount (grandTotal - carried balance)
// // //  *  payments        = payments in the month + advance deposits
// // //  *  remaining       = opening + purchases + arrears added - payments
// // //  *  Nothing here writes to bills, payments, advances or arrears. */

// // // const MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;
// // // const DELETED_PREFIX = "monthly-deleted:";
// // // const MAX_MONTHS_BACK = 120;

// // // function httpError(message: string, status = 400): Error {
// // //   return Object.assign(new Error(message), { status });
// // // }
// // // const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

// // // interface MonthInfo {
// // //   key: string;
// // //   year: number;
// // //   month: number;
// // // }

// // // function parseMonth(value: any): MonthInfo {
// // //   const m = MONTH_RE.exec(String(value ?? "").trim());
// // //   if (!m) throw httpError("month must be in YYYY-MM format.");
// // //   return { key: `${m[1]}-${m[2]}`, year: Number(m[1]), month: Number(m[2]) };
// // // }
// // // function readTzOffset(value: any): number {
// // //   if (value === undefined || value === null || value === "") return 0;
// // //   const n = Number(value);
// // //   if (!isFinite(n) || Math.abs(n) > 14 * 60)
// // //     throw httpError("Invalid tzOffset.");
// // //   return n;
// // // }
// // // function currentMonthKey(tz: number): string {
// // //   const local = new Date(Date.now() - tz * 60_000);
// // //   return `${local.getUTCFullYear()}-${String(local.getUTCMonth() + 1).padStart(2, "0")}`;
// // // }
// // // const monthIndex = (m: MonthInfo) => m.year * 12 + (m.month - 1);
// // // const monthKeyFromIndex = (idx: number) =>
// // //   `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, "0")}`;

// // // interface Bounds {
// // //   billStart: Date;
// // //   billEnd: Date;
// // //   payStart: Date;
// // //   payEnd: Date;
// // // }
// // // function boundsFor(m: MonthInfo, tz: number): Bounds {
// // //   const s = Date.UTC(m.year, m.month - 1, 1);
// // //   const e = Date.UTC(m.year, m.month, 1);
// // //   return {
// // //     billStart: new Date(s),
// // //     billEnd: new Date(e),
// // //     payStart: new Date(s + tz * 60_000),
// // //     payEnd: new Date(e + tz * 60_000),
// // //   };
// // // }
// // // function assertNotFuture(m: MonthInfo, tz: number) {
// // //   if (monthIndex(m) > monthIndex(parseMonth(currentMonthKey(tz))))
// // //     throw httpError("That month has not started yet.");
// // // }

// // // /** Creates any missing record so a new month appears automatically. Deleted ones are remembered. */
// // // async function ensureMonthRecords(m: MonthInfo, tz: number): Promise<void> {
// // //   const { billEnd, payEnd } = boundsFor(m, tz);
// // //   const [customers, existing, deleted] = await Promise.all([
// // //     (async () => {
// // //       const [created, billed, paid] = await Promise.all([
// // //         Customer.find({ createdAt: { $lt: payEnd } })
// // //           .select("_id")
// // //           .lean(),
// // //         Bill.distinct("customerId", { date: { $lt: billEnd } }),
// // //         Payment.distinct("customerId", { paymentDate: { $lt: payEnd } }),
// // //       ]);
// // //       const ids = new Set<string>([
// // //         ...created.map((c: any) => String(c._id)),
// // //         ...billed.map(String),
// // //         ...paid.map(String),
// // //       ]);
// // //       return Customer.find({ _id: { $in: [...ids] } })
// // //         .select("_id")
// // //         .lean();
// // //     })(),
// // //     MonthlyRecord.find({ monthKey: m.key }).select("customerId").lean(),
// // //     Counter.find({ _id: { $regex: `^${DELETED_PREFIX}${m.key}:` } })
// // //       .select("_id")
// // //       .lean(),
// // //   ]);
// // //   const have = new Set(existing.map((r: any) => String(r.customerId)));
// // //   const gone = new Set(
// // //     deleted.map((d: any) =>
// // //       String(d._id).slice(`${DELETED_PREFIX}${m.key}:`.length),
// // //     ),
// // //   );
// // //   const missing = customers
// // //     .map((c: any) => String(c._id))
// // //     .filter((id) => !have.has(id) && !gone.has(id));
// // //   if (!missing.length) return;
// // //   try {
// // //     await MonthlyRecord.insertMany(
// // //       missing.map((customerId) => ({ customerId, monthKey: m.key })),
// // //       { ordered: false },
// // //     );
// // //   } catch (err: any) {
// // //     if (err?.code !== 11000 && !err?.writeErrors) throw err;
// // //   }
// // // }

// // // interface Figures {
// // //   openingBalance: number;
// // //   purchases: number;
// // //   arrearsAdded: number;
// // //   paymentsReceived: number;
// // //   remainingBalance: number;
// // //   billCount: number;
// // //   paymentCount: number;
// // // }
// // // const emptyFigures = (): Figures => ({
// // //   openingBalance: 0,
// // //   purchases: 0,
// // //   arrearsAdded: 0,
// // //   paymentsReceived: 0,
// // //   remainingBalance: 0,
// // //   billCount: 0,
// // //   paymentCount: 0,
// // // });

// // // const OWN_AMOUNT_EXPR = {
// // //   $subtract: [
// // //     {
// // //       $add: [
// // //         { $ifNull: ["$grandTotal", 0] },
// // //         { $ifNull: ["$advanceCredit", 0] },
// // //         { $ifNull: ["$advanceUsed", 0] },
// // //       ],
// // //     },
// // //     { $ifNull: ["$previousArrears", 0] },
// // //   ],
// // // };

// // // function replaceStart(node: any, start: Date): any {
// // //   if (node === "__START__") return start;
// // //   if (Array.isArray(node)) return node.map((n) => replaceStart(n, start));
// // //   if (node && typeof node === "object" && !(node instanceof Date)) {
// // //     const o: any = {};
// // //     for (const k of Object.keys(node)) o[k] = replaceStart(node[k], start);
// // //     return o;
// // //   }
// // //   return node;
// // // }

// // // async function computeFigures(
// // //   customerIds: mongoose.Types.ObjectId[],
// // //   b: Bounds,
// // // ): Promise<Map<string, Figures>> {
// // //   const match = { customerId: { $in: customerIds } };
// // //   const monthGroup = (dateField: string, amountExpr: any) => ({
// // //     _id: "$customerId",
// // //     opening: {
// // //       $sum: { $cond: [{ $lt: [`$${dateField}`, "__START__"] }, amountExpr, 0] },
// // //     },
// // //     month: {
// // //       $sum: { $cond: [{ $lt: [`$${dateField}`, "__START__"] }, 0, amountExpr] },
// // //     },
// // //     count: { $sum: { $cond: [{ $lt: [`$${dateField}`, "__START__"] }, 0, 1] } },
// // //   });
// // //   const withStart = (stage: any, start: Date) => replaceStart(stage, start);

// // //   const [bills, payments, advances, arrears] = await Promise.all([
// // //     Bill.aggregate([
// // //       { $match: { ...match, date: { $lt: b.billEnd } } },
// // //       { $project: { customerId: 1, date: 1, own: OWN_AMOUNT_EXPR } },
// // //       { $group: withStart(monthGroup("date", "$own"), b.billStart) },
// // //     ]),
// // //     Payment.aggregate([
// // //       { $match: { ...match, paymentDate: { $lt: b.payEnd } } },
// // //       {
// // //         $group: withStart(
// // //           monthGroup("paymentDate", "$receivedAmount"),
// // //           b.payStart,
// // //         ),
// // //       },
// // //     ]),
// // //     Advance.aggregate([
// // //       { $match: { ...match, date: { $lt: b.payEnd } } },
// // //       { $group: withStart(monthGroup("date", "$amount"), b.payStart) },
// // //     ]),
// // //     Arrears.aggregate([
// // //       { $match: { ...match, date: { $lt: b.payEnd } } },
// // //       { $group: withStart(monthGroup("date", "$amount"), b.payStart) },
// // //     ]),
// // //   ]);

// // //   const out = new Map<string, Figures>();
// // //   const get = (id: any) => {
// // //     const k = String(id);
// // //     if (!out.has(k)) out.set(k, emptyFigures());
// // //     return out.get(k)!;
// // //   };
// // //   const opening = new Map<string, number>();
// // //   const addOpening = (id: any, v: number) =>
// // //     opening.set(String(id), (opening.get(String(id)) || 0) + v);

// // //   for (const r of bills) {
// // //     const f = get(r._id);
// // //     f.purchases += r.month;
// // //     f.billCount += r.count;
// // //     addOpening(r._id, r.opening);
// // //   }
// // //   for (const r of payments) {
// // //     const f = get(r._id);
// // //     f.paymentsReceived += r.month;
// // //     f.paymentCount += r.count;
// // //     addOpening(r._id, -r.opening);
// // //   }
// // //   for (const r of advances) {
// // //     const f = get(r._id);
// // //     f.paymentsReceived += r.month;
// // //     f.paymentCount += r.count;
// // //     addOpening(r._id, -r.opening);
// // //   }
// // //   for (const r of arrears) {
// // //     const f = get(r._id);
// // //     f.arrearsAdded += r.month;
// // //     addOpening(r._id, r.opening);
// // //   }

// // //   for (const id of customerIds) {
// // //     const f = get(id);
// // //     f.openingBalance = round2(opening.get(String(id)) || 0);
// // //     f.purchases = round2(f.purchases);
// // //     f.arrearsAdded = round2(f.arrearsAdded);
// // //     f.paymentsReceived = round2(f.paymentsReceived);
// // //     f.remainingBalance = round2(
// // //       f.openingBalance + f.purchases + f.arrearsAdded - f.paymentsReceived,
// // //     );
// // //   }
// // //   return out;
// // // }

// // // interface Row {
// // //   recordId: string;
// // //   customer: {
// // //     _id: string;
// // //     displayId: string;
// // //     fullName: string;
// // //     city: string;
// // //     phone: string;
// // //   };
// // //   figures: Figures;
// // // }

// // // async function loadRows(m: MonthInfo, tz: number): Promise<Row[]> {
// // //   const records = await MonthlyRecord.find({ monthKey: m.key })
// // //     .populate("customerId", "displayId fullName city phone")
// // //     .lean();
// // //   const live = records.filter((r: any) => r.customerId && r.customerId._id);
// // //   const figures = await computeFigures(
// // //     live.map((r: any) => r.customerId._id),
// // //     boundsFor(m, tz),
// // //   );
// // //   return live
// // //     .map((r: any) => ({
// // //       recordId: String(r._id),
// // //       customer: {
// // //         _id: String(r.customerId._id),
// // //         displayId: r.customerId.displayId,
// // //         fullName: r.customerId.fullName,
// // //         city: r.customerId.city,
// // //         phone: r.customerId.phone,
// // //       },
// // //       figures: figures.get(String(r.customerId._id)) || emptyFigures(),
// // //     }))
// // //     .sort((a, b) => a.customer.fullName.localeCompare(b.customer.fullName));
// // // }

// // // function totalsOf(rows: Row[]) {
// // //   const t = {
// // //     customers: rows.length,
// // //     openingBalance: 0,
// // //     purchases: 0,
// // //     arrearsAdded: 0,
// // //     paymentsReceived: 0,
// // //     remainingBalance: 0,
// // //   };
// // //   for (const r of rows) {
// // //     t.openingBalance += r.figures.openingBalance;
// // //     t.purchases += r.figures.purchases;
// // //     t.arrearsAdded += r.figures.arrearsAdded;
// // //     t.paymentsReceived += r.figures.paymentsReceived;
// // //     t.remainingBalance += r.figures.remainingBalance;
// // //   }
// // //   return {
// // //     customers: t.customers,
// // //     openingBalance: round2(t.openingBalance),
// // //     purchases: round2(t.purchases),
// // //     arrearsAdded: round2(t.arrearsAdded),
// // //     paymentsReceived: round2(t.paymentsReceived),
// // //     remainingBalance: round2(t.remainingBalance),
// // //   };
// // // }

// // // interface Detail {
// // //   purchases: {
// // //     billId: string;
// // //     displayId: string;
// // //     biltiNumber: string;
// // //     date: string;
// // //     billAmount: number;
// // //     billTotal: number;
// // //   }[];
// // //   payments: {
// // //     id: string;
// // //     kind: "payment" | "advance_deposit";
// // //     date: string;
// // //     billRef: string | null;
// // //     method: string;
// // //     amount: number;
// // //     remarks: string;
// // //   }[];
// // //   arrears: { id: string; date: string; amount: number; remarks: string }[];
// // // }

// // // async function loadDetails(
// // //   customerIds: mongoose.Types.ObjectId[],
// // //   b: Bounds,
// // // ): Promise<Map<string, Detail>> {
// // //   const match = { customerId: { $in: customerIds } };
// // //   const [bills, payments, advances, arrears] = await Promise.all([
// // //     Bill.find({ ...match, date: { $gte: b.billStart, $lt: b.billEnd } })
// // //       .select(
// // //         "displayId biltiNumber date customerId grandTotal previousArrears advanceCredit advanceUsed",
// // //       )
// // //       .sort({ date: 1, createdAt: 1 })
// // //       .lean(),
// // //     Payment.find({ ...match, paymentDate: { $gte: b.payStart, $lt: b.payEnd } })
// // //       .populate("billId", "displayId")
// // //       .sort({ paymentDate: 1, _id: 1 })
// // //       .lean(),
// // //     Advance.find({ ...match, date: { $gte: b.payStart, $lt: b.payEnd } })
// // //       .sort({ date: 1 })
// // //       .lean(),
// // //     Arrears.find({ ...match, date: { $gte: b.payStart, $lt: b.payEnd } })
// // //       .sort({ date: 1 })
// // //       .lean(),
// // //   ]);

// // //   const out = new Map<string, Detail>();
// // //   const get = (id: any) => {
// // //     const k = String(id);
// // //     if (!out.has(k)) out.set(k, { purchases: [], payments: [], arrears: [] });
// // //     return out.get(k)!;
// // //   };

// // //   for (const x of bills as any[]) {
// // //     get(x.customerId).purchases.push({
// // //       billId: String(x._id),
// // //       displayId: x.displayId,
// // //       biltiNumber: x.biltiNumber || "",
// // //       date: new Date(x.date).toISOString(),
// // //       billAmount: round2(
// // //         (Number(x.grandTotal) || 0) -
// // //           (Number(x.previousArrears) || 0) +
// // //           (Number(x.advanceCredit) || 0) +
// // //           (Number(x.advanceUsed) || 0),
// // //       ),
// // //       billTotal: round2(Number(x.grandTotal) || 0),
// // //     });
// // //   }
// // //   for (const x of payments as any[]) {
// // //     get(x.customerId).payments.push({
// // //       id: String(x._id),
// // //       kind: "payment",
// // //       date: new Date(x.paymentDate).toISOString(),
// // //       billRef: x.billId?.displayId || null,
// // //       method: x.method || "",
// // //       amount: round2(Number(x.receivedAmount) || 0),
// // //       remarks: x.remarks || "",
// // //     });
// // //   }
// // //   for (const x of advances as any[]) {
// // //     get(x.customerId).payments.push({
// // //       id: String(x._id),
// // //       kind: "advance_deposit",
// // //       date: new Date(x.date).toISOString(),
// // //       billRef: null,
// // //       method: "Advance deposit",
// // //       amount: round2(Number(x.amount) || 0),
// // //       remarks: `Advance ${x.displayId}`,
// // //     });
// // //   }
// // //   for (const x of arrears as any[]) {
// // //     get(x.customerId).arrears.push({
// // //       id: String(x._id),
// // //       date: new Date(x.date).toISOString(),
// // //       amount: round2(Number(x.amount) || 0),
// // //       remarks: x.remarks || `Arrears ${x.displayId}`,
// // //     });
// // //   }
// // //   for (const d of out.values())
// // //     d.payments.sort(
// // //       (a, c) => new Date(a.date).getTime() - new Date(c.date).getTime(),
// // //     );
// // //   return out;
// // // }

// // // /* ------------------------------- handlers -------------------------------- */

// // // export const listMonths = asyncHandler(
// // //   async (req: AuthRequest, res: Response) => {
// // //     let tz: number;
// // //     try {
// // //       tz = readTzOffset(req.query.tzOffset);
// // //     } catch (err: any) {
// // //       return fail(res, err.message, err.status || 400);
// // //     }
// // //     const cur = parseMonth(currentMonthKey(tz));
// // //     const [firstBill, firstPayment, firstRecord] = await Promise.all([
// // //       Bill.findOne().sort({ date: 1 }).select("date").lean(),
// // //       Payment.findOne().sort({ paymentDate: 1 }).select("paymentDate").lean(),
// // //       MonthlyRecord.findOne().sort({ monthKey: 1 }).select("monthKey").lean(),
// // //     ]);
// // //     let earliest = monthIndex(cur);
// // //     const consider = (d?: Date | null) => {
// // //       if (!d) return;
// // //       const t = new Date(d);
// // //       if (isNaN(t.getTime())) return;
// // //       earliest = Math.min(earliest, t.getUTCFullYear() * 12 + t.getUTCMonth());
// // //     };
// // //     consider((firstBill as any)?.date);
// // //     consider((firstPayment as any)?.paymentDate);
// // //     if ((firstRecord as any)?.monthKey)
// // //       earliest = Math.min(
// // //         earliest,
// // //         monthIndex(parseMonth((firstRecord as any).monthKey)),
// // //       );
// // //     earliest = Math.max(earliest, monthIndex(cur) - MAX_MONTHS_BACK);
// // //     const months: { key: string }[] = [];
// // //     for (let i = monthIndex(cur); i >= earliest; i--)
// // //       months.push({ key: monthKeyFromIndex(i) });
// // //     return ok(res, { currentMonth: cur.key, months }, "Months fetched.");
// // //   },
// // // );

// // // export const listMonthlyRecords = asyncHandler(
// // //   async (req: AuthRequest, res: Response) => {
// // //     let m: MonthInfo, tz: number;
// // //     try {
// // //       tz = readTzOffset(req.query.tzOffset);
// // //       m = parseMonth(req.query.month ?? currentMonthKey(tz));
// // //       assertNotFuture(m, tz);
// // //     } catch (err: any) {
// // //       return fail(res, err.message, err.status || 400);
// // //     }
// // //     await ensureMonthRecords(m, tz);
// // //     const rows = await loadRows(m, tz);
// // //     return ok(
// // //       res,
// // //       { month: m.key, rows, totals: totalsOf(rows) },
// // //       "Monthly records fetched.",
// // //     );
// // //   },
// // // );

// // // export const getMonthlyRecord = asyncHandler(
// // //   async (req: AuthRequest, res: Response) => {
// // //     const { id } = req.params;
// // //     if (!mongoose.Types.ObjectId.isValid(id))
// // //       return fail(res, "Invalid record id.", 400);
// // //     let tz: number;
// // //     try {
// // //       tz = readTzOffset(req.query.tzOffset);
// // //     } catch (err: any) {
// // //       return fail(res, err.message, err.status || 400);
// // //     }
// // //     const record: any = await MonthlyRecord.findById(id)
// // //       .populate("customerId", "displayId fullName city phone")
// // //       .lean();
// // //     if (!record || !record.customerId)
// // //       return fail(res, "Monthly record not found.", 404);
// // //     const m = parseMonth(record.monthKey);
// // //     const b = boundsFor(m, tz);
// // //     const customerId = record.customerId._id as mongoose.Types.ObjectId;
// // //     const [figures, details] = await Promise.all([
// // //       computeFigures([customerId], b),
// // //       loadDetails([customerId], b),
// // //     ]);
// // //     const f = figures.get(String(customerId)) || emptyFigures();
// // //     const d = details.get(String(customerId)) || {
// // //       purchases: [],
// // //       payments: [],
// // //       arrears: [],
// // //     };
// // //     return ok(
// // //       res,
// // //       {
// // //         recordId: String(record._id),
// // //         month: m.key,
// // //         customer: {
// // //           _id: String(customerId),
// // //           displayId: record.customerId.displayId,
// // //           fullName: record.customerId.fullName,
// // //           city: record.customerId.city,
// // //           phone: record.customerId.phone,
// // //         },
// // //         summary: f,
// // //         purchases: d.purchases,
// // //         payments: d.payments,
// // //         arrears: d.arrears,
// // //       },
// // //       "Monthly record fetched.",
// // //     );
// // //   },
// // // );

// // // export const deleteMonthlyRecord = asyncHandler(
// // //   async (req: AuthRequest, res: Response) => {
// // //     const { id } = req.params;
// // //     if (!mongoose.Types.ObjectId.isValid(id))
// // //       return fail(res, "Invalid record id.", 400);
// // //     const record = await MonthlyRecord.findByIdAndDelete(id);
// // //     if (!record) return fail(res, "Monthly record not found.", 404);
// // //     await Counter.updateOne(
// // //       { _id: `${DELETED_PREFIX}${record.monthKey}:${record.customerId}` },
// // //       { $setOnInsert: { seq: 1 } },
// // //       { upsert: true },
// // //     );
// // //     return ok(
// // //       res,
// // //       { id: String(record._id), monthKey: record.monthKey },
// // //       "Monthly record deleted.",
// // //     );
// // //   },
// // // );

// // // export const exportMonthlyRecords = asyncHandler(
// // //   async (req: AuthRequest, res: Response) => {
// // //     let m: MonthInfo, tz: number;
// // //     try {
// // //       tz = readTzOffset(req.query.tzOffset);
// // //       m = parseMonth(req.query.month ?? currentMonthKey(tz));
// // //       assertNotFuture(m, tz);
// // //     } catch (err: any) {
// // //       return fail(res, err.message, err.status || 400);
// // //     }
// // //     await ensureMonthRecords(m, tz);
// // //     const rows = await loadRows(m, tz);
// // //     const details = await loadDetails(
// // //       rows.map((r) => new mongoose.Types.ObjectId(r.customer._id)),
// // //       boundsFor(m, tz),
// // //     );

// // //     const serialUtc = (iso: string) =>
// // //       Math.floor(new Date(iso).getTime() / 86_400_000) + 25569;
// // //     const serialLocal = (iso: string) =>
// // //       Math.floor((new Date(iso).getTime() - tz * 60_000) / 86_400_000) + 25569;
// // //     const totals = totalsOf(rows);

// // //     const summary: XlsxSheet = {
// // //       name: "Summary",
// // //       columns: [
// // //         { header: "Customer", width: 28 },
// // //         { header: "City", width: 16 },
// // //         { header: "Phone", width: 16 },
// // //         { header: "Opening Balance", width: 17, type: "number" },
// // //         { header: "Total Purchases", width: 17, type: "number" },
// // //         { header: "Arrears Added", width: 15, type: "number" },
// // //         { header: "Total Payments Received", width: 22, type: "number" },
// // //         { header: "Remaining Balance", width: 18, type: "number" },
// // //       ],
// // //       rows: rows.map((r) => [
// // //         r.customer.fullName,
// // //         r.customer.city,
// // //         r.customer.phone,
// // //         r.figures.openingBalance,
// // //         r.figures.purchases,
// // //         r.figures.arrearsAdded,
// // //         r.figures.paymentsReceived,
// // //         r.figures.remainingBalance,
// // //       ]),
// // //       totalsRow: [
// // //         "TOTAL",
// // //         "",
// // //         "",
// // //         totals.openingBalance,
// // //         totals.purchases,
// // //         totals.arrearsAdded,
// // //         totals.paymentsReceived,
// // //         totals.remainingBalance,
// // //       ],
// // //     };

// // //     const purchaseRows: (string | number | null)[][] = [];
// // //     const paymentRows: (string | number | null)[][] = [];
// // //     const arrearsRows: (string | number | null)[][] = [];
// // //     let pTotal = 0,
// // //       rTotal = 0,
// // //       aTotal = 0;
// // //     for (const r of rows) {
// // //       const d = details.get(r.customer._id);
// // //       if (!d) continue;
// // //       for (const p of d.purchases) {
// // //         purchaseRows.push([
// // //           r.customer.fullName,
// // //           serialUtc(p.date),
// // //           p.displayId,
// // //           p.biltiNumber,
// // //           p.billAmount,
// // //           p.billTotal,
// // //         ]);
// // //         pTotal += p.billAmount;
// // //       }
// // //       for (const p of d.payments) {
// // //         paymentRows.push([
// // //           r.customer.fullName,
// // //           serialLocal(p.date),
// // //           p.kind === "advance_deposit" ? "Advance deposit" : "Payment",
// // //           p.billRef || "",
// // //           p.method,
// // //           p.amount,
// // //           p.remarks,
// // //         ]);
// // //         rTotal += p.amount;
// // //       }
// // //       for (const a of d.arrears) {
// // //         arrearsRows.push([
// // //           r.customer.fullName,
// // //           serialLocal(a.date),
// // //           a.amount,
// // //           a.remarks,
// // //         ]);
// // //         aTotal += a.amount;
// // //       }
// // //     }

// // //     const sheets: XlsxSheet[] = [
// // //       summary,
// // //       {
// // //         name: "Purchases",
// // //         columns: [
// // //           { header: "Customer", width: 28 },
// // //           { header: "Purchase Date", width: 15, type: "date" },
// // //           { header: "Bill No.", width: 14 },
// // //           { header: "Bilti No.", width: 14 },
// // //           { header: "Bill Amount", width: 15, type: "number" },
// // //           {
// // //             header: "Bill Total (incl. previous balance)",
// // //             width: 30,
// // //             type: "number",
// // //           },
// // //         ],
// // //         rows: purchaseRows,
// // //         totalsRow: ["TOTAL", "", "", "", round2(pTotal), ""],
// // //       },
// // //       {
// // //         name: "Payments Received",
// // //         columns: [
// // //           { header: "Customer", width: 28 },
// // //           { header: "Payment Date", width: 15, type: "date" },
// // //           { header: "Type", width: 16 },
// // //           { header: "Bill No.", width: 14 },
// // //           { header: "Method", width: 16 },
// // //           { header: "Amount Received", width: 17, type: "number" },
// // //           { header: "Remarks", width: 32 },
// // //         ],
// // //         rows: paymentRows,
// // //         totalsRow: ["TOTAL", "", "", "", "", round2(rTotal), ""],
// // //       },
// // //     ];
// // //     if (arrearsRows.length) {
// // //       sheets.push({
// // //         name: "Arrears Added",
// // //         columns: [
// // //           { header: "Customer", width: 28 },
// // //           { header: "Date", width: 15, type: "date" },
// // //           { header: "Amount", width: 15, type: "number" },
// // //           { header: "Remarks", width: 32 },
// // //         ],
// // //         rows: arrearsRows,
// // //         totalsRow: ["TOTAL", "", round2(aTotal), ""],
// // //       });
// // //     }

// // //     const file = buildXlsx(sheets);
// // //     res.setHeader(
// // //       "Content-Type",
// // //       "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
// // //     );
// // //     res.setHeader(
// // //       "Content-Disposition",
// // //       `attachment; filename="Monthly_Customer_Report_${m.key}.xlsx"`,
// // //     );
// // //     res.setHeader("Content-Length", String(file.length));
// // //     res.setHeader("Access-Control-Expose-Headers", "Content-Disposition");
// // //     return res.status(200).send(file);
// // //   },
// // // );

// // import { Response } from "express";
// // import mongoose from "mongoose";
// // import Bill from "../models/Bill";
// // import Customer from "../models/Customer";
// // import Payment from "../models/Payment";
// // import Advance from "../models/Advance";
// // import Arrears from "../models/Arrears";
// // import Counter from "../models/Counter";
// // import MonthlyRecord from "../models/MonthlyRecord";
// // import { asyncHandler } from "../utils/asyncHandler";
// // import { ok, fail } from "../utils/apiResponse";
// // import { AuthRequest } from "../types";
// // import { buildXlsx, XlsxSheet } from "../utils/xlsxWriter";

// // /*  purchases       = each bill's OWN amount (grandTotal - carried balance)
// //  *  payments        = payments in the month + advance deposits
// //  *  opening         = PREVIOUS MONTH'S CLOSING BALANCE, derived from every
// //  *                    transaction dated before the 1st of the selected month
// //  *                    (never displayed in the Monthly Record table)
// //  *  remaining       = opening + purchases + arrears added - payments
// //  *                  = this month's closing balance, which is automatically the
// //  *                    next month's opening (both months use the same
// //  *                    boundsFor() cut-off, so nothing is skipped or counted
// //  *                    twice at the month boundary).
// //  *  Nothing here writes to bills, payments, advances or arrears. */

// // const MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;
// // const DELETED_PREFIX = "monthly-deleted:";
// // const MAX_MONTHS_BACK = 120;

// // function httpError(message: string, status = 400): Error {
// //   return Object.assign(new Error(message), { status });
// // }
// // const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

// // interface MonthInfo {
// //   key: string;
// //   year: number;
// //   month: number;
// // }

// // function parseMonth(value: any): MonthInfo {
// //   const m = MONTH_RE.exec(String(value ?? "").trim());
// //   if (!m) throw httpError("month must be in YYYY-MM format.");
// //   return { key: `${m[1]}-${m[2]}`, year: Number(m[1]), month: Number(m[2]) };
// // }
// // function readTzOffset(value: any): number {
// //   if (value === undefined || value === null || value === "") return 0;
// //   const n = Number(value);
// //   if (!isFinite(n) || Math.abs(n) > 14 * 60)
// //     throw httpError("Invalid tzOffset.");
// //   return n;
// // }
// // function currentMonthKey(tz: number): string {
// //   const local = new Date(Date.now() - tz * 60_000);
// //   return `${local.getUTCFullYear()}-${String(local.getUTCMonth() + 1).padStart(2, "0")}`;
// // }
// // const monthIndex = (m: MonthInfo) => m.year * 12 + (m.month - 1);
// // const monthKeyFromIndex = (idx: number) =>
// //   `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, "0")}`;

// // interface Bounds {
// //   billStart: Date;
// //   billEnd: Date;
// //   payStart: Date;
// //   payEnd: Date;
// // }
// // function boundsFor(m: MonthInfo, tz: number): Bounds {
// //   const s = Date.UTC(m.year, m.month - 1, 1);
// //   const e = Date.UTC(m.year, m.month, 1);
// //   return {
// //     billStart: new Date(s),
// //     billEnd: new Date(e),
// //     payStart: new Date(s + tz * 60_000),
// //     payEnd: new Date(e + tz * 60_000),
// //   };
// // }
// // function assertNotFuture(m: MonthInfo, tz: number) {
// //   if (monthIndex(m) > monthIndex(parseMonth(currentMonthKey(tz))))
// //     throw httpError("That month has not started yet.");
// // }

// // /** Creates any missing record so a new month appears automatically. Deleted ones are remembered. */
// // async function ensureMonthRecords(m: MonthInfo, tz: number): Promise<void> {
// //   const { billEnd, payEnd } = boundsFor(m, tz);
// //   const [customers, existing, deleted] = await Promise.all([
// //     (async () => {
// //       const [created, billed, paid] = await Promise.all([
// //         Customer.find({ createdAt: { $lt: payEnd } })
// //           .select("_id")
// //           .lean(),
// //         Bill.distinct("customerId", { date: { $lt: billEnd } }),
// //         Payment.distinct("customerId", { paymentDate: { $lt: payEnd } }),
// //       ]);
// //       const ids = new Set<string>([
// //         ...created.map((c: any) => String(c._id)),
// //         ...billed.map(String),
// //         ...paid.map(String),
// //       ]);
// //       return Customer.find({ _id: { $in: [...ids] } })
// //         .select("_id")
// //         .lean();
// //     })(),
// //     MonthlyRecord.find({ monthKey: m.key }).select("customerId").lean(),
// //     Counter.find({ _id: { $regex: `^${DELETED_PREFIX}${m.key}:` } })
// //       .select("_id")
// //       .lean(),
// //   ]);
// //   const have = new Set(existing.map((r: any) => String(r.customerId)));
// //   const gone = new Set(
// //     deleted.map((d: any) =>
// //       String(d._id).slice(`${DELETED_PREFIX}${m.key}:`.length),
// //     ),
// //   );
// //   const missing = customers
// //     .map((c: any) => String(c._id))
// //     .filter((id) => !have.has(id) && !gone.has(id));
// //   if (!missing.length) return;
// //   try {
// //     await MonthlyRecord.insertMany(
// //       missing.map((customerId) => ({ customerId, monthKey: m.key })),
// //       { ordered: false },
// //     );
// //   } catch (err: any) {
// //     if (err?.code !== 11000 && !err?.writeErrors) throw err;
// //   }
// // }

// // interface Figures {
// //   openingBalance: number;
// //   purchases: number;
// //   arrearsAdded: number;
// //   paymentsReceived: number;
// //   remainingBalance: number;
// //   billCount: number;
// //   paymentCount: number;
// // }
// // const emptyFigures = (): Figures => ({
// //   openingBalance: 0,
// //   purchases: 0,
// //   arrearsAdded: 0,
// //   paymentsReceived: 0,
// //   remainingBalance: 0,
// //   billCount: 0,
// //   paymentCount: 0,
// // });

// // const OWN_AMOUNT_EXPR = {
// //   $subtract: [
// //     {
// //       $add: [
// //         { $ifNull: ["$grandTotal", 0] },
// //         { $ifNull: ["$advanceCredit", 0] },
// //         { $ifNull: ["$advanceUsed", 0] },
// //       ],
// //     },
// //     { $ifNull: ["$previousArrears", 0] },
// //   ],
// // };

// // function replaceStart(node: any, start: Date): any {
// //   if (node === "__START__") return start;
// //   if (Array.isArray(node)) return node.map((n) => replaceStart(n, start));
// //   if (node && typeof node === "object" && !(node instanceof Date)) {
// //     const o: any = {};
// //     for (const k of Object.keys(node)) o[k] = replaceStart(node[k], start);
// //     return o;
// //   }
// //   return node;
// // }

// // async function computeFigures(
// //   customerIds: mongoose.Types.ObjectId[],
// //   b: Bounds,
// // ): Promise<Map<string, Figures>> {
// //   const match = { customerId: { $in: customerIds } };
// //   const monthGroup = (dateField: string, amountExpr: any) => ({
// //     _id: "$customerId",
// //     opening: {
// //       $sum: { $cond: [{ $lt: [`$${dateField}`, "__START__"] }, amountExpr, 0] },
// //     },
// //     month: {
// //       $sum: { $cond: [{ $lt: [`$${dateField}`, "__START__"] }, 0, amountExpr] },
// //     },
// //     count: { $sum: { $cond: [{ $lt: [`$${dateField}`, "__START__"] }, 0, 1] } },
// //   });
// //   const withStart = (stage: any, start: Date) => replaceStart(stage, start);

// //   const [bills, payments, advances, arrears] = await Promise.all([
// //     Bill.aggregate([
// //       { $match: { ...match, date: { $lt: b.billEnd } } },
// //       { $project: { customerId: 1, date: 1, own: OWN_AMOUNT_EXPR } },
// //       { $group: withStart(monthGroup("date", "$own"), b.billStart) },
// //     ]),
// //     Payment.aggregate([
// //       { $match: { ...match, paymentDate: { $lt: b.payEnd } } },
// //       {
// //         $group: withStart(
// //           monthGroup("paymentDate", "$receivedAmount"),
// //           b.payStart,
// //         ),
// //       },
// //     ]),
// //     Advance.aggregate([
// //       { $match: { ...match, date: { $lt: b.payEnd } } },
// //       { $group: withStart(monthGroup("date", "$amount"), b.payStart) },
// //     ]),
// //     Arrears.aggregate([
// //       { $match: { ...match, date: { $lt: b.payEnd } } },
// //       { $group: withStart(monthGroup("date", "$amount"), b.payStart) },
// //     ]),
// //   ]);

// //   const out = new Map<string, Figures>();
// //   const get = (id: any) => {
// //     const k = String(id);
// //     if (!out.has(k)) out.set(k, emptyFigures());
// //     return out.get(k)!;
// //   };
// //   const opening = new Map<string, number>();
// //   const addOpening = (id: any, v: number) =>
// //     opening.set(String(id), (opening.get(String(id)) || 0) + v);

// //   for (const r of bills) {
// //     const f = get(r._id);
// //     f.purchases += r.month;
// //     f.billCount += r.count;
// //     addOpening(r._id, r.opening);
// //   }
// //   for (const r of payments) {
// //     const f = get(r._id);
// //     f.paymentsReceived += r.month;
// //     f.paymentCount += r.count;
// //     addOpening(r._id, -r.opening);
// //   }
// //   for (const r of advances) {
// //     const f = get(r._id);
// //     f.paymentsReceived += r.month;
// //     f.paymentCount += r.count;
// //     addOpening(r._id, -r.opening);
// //   }
// //   for (const r of arrears) {
// //     const f = get(r._id);
// //     f.arrearsAdded += r.month;
// //     addOpening(r._id, r.opening);
// //   }

// //   for (const id of customerIds) {
// //     const f = get(id);
// //     f.openingBalance = round2(opening.get(String(id)) || 0);
// //     f.purchases = round2(f.purchases);
// //     f.arrearsAdded = round2(f.arrearsAdded);
// //     f.paymentsReceived = round2(f.paymentsReceived);
// //     f.remainingBalance = round2(
// //       f.openingBalance + f.purchases + f.arrearsAdded - f.paymentsReceived,
// //     );
// //   }
// //   return out;
// // }

// // interface Row {
// //   recordId: string;
// //   customer: {
// //     _id: string;
// //     displayId: string;
// //     fullName: string;
// //     city: string;
// //     phone: string;
// //   };
// //   figures: Figures;
// // }

// // async function loadRows(m: MonthInfo, tz: number): Promise<Row[]> {
// //   const records = await MonthlyRecord.find({ monthKey: m.key })
// //     .populate("customerId", "displayId fullName city phone")
// //     .lean();
// //   const live = records.filter((r: any) => r.customerId && r.customerId._id);
// //   const figures = await computeFigures(
// //     live.map((r: any) => r.customerId._id),
// //     boundsFor(m, tz),
// //   );
// //   return live
// //     .map((r: any) => ({
// //       recordId: String(r._id),
// //       customer: {
// //         _id: String(r.customerId._id),
// //         displayId: r.customerId.displayId,
// //         fullName: r.customerId.fullName,
// //         city: r.customerId.city,
// //         phone: r.customerId.phone,
// //       },
// //       figures: figures.get(String(r.customerId._id)) || emptyFigures(),
// //     }))
// //     .sort((a, b) => a.customer.fullName.localeCompare(b.customer.fullName));
// // }

// // function totalsOf(rows: Row[]) {
// //   const t = {
// //     customers: rows.length,
// //     openingBalance: 0,
// //     purchases: 0,
// //     arrearsAdded: 0,
// //     paymentsReceived: 0,
// //     remainingBalance: 0,
// //   };
// //   for (const r of rows) {
// //     t.openingBalance += r.figures.openingBalance;
// //     t.purchases += r.figures.purchases;
// //     t.arrearsAdded += r.figures.arrearsAdded;
// //     t.paymentsReceived += r.figures.paymentsReceived;
// //     t.remainingBalance += r.figures.remainingBalance;
// //   }
// //   return {
// //     customers: t.customers,
// //     openingBalance: round2(t.openingBalance),
// //     purchases: round2(t.purchases),
// //     arrearsAdded: round2(t.arrearsAdded),
// //     paymentsReceived: round2(t.paymentsReceived),
// //     remainingBalance: round2(t.remainingBalance),
// //   };
// // }

// // interface Detail {
// //   purchases: {
// //     billId: string;
// //     displayId: string;
// //     biltiNumber: string;
// //     date: string;
// //     billAmount: number;
// //     billTotal: number;
// //   }[];
// //   payments: {
// //     id: string;
// //     kind: "payment" | "advance_deposit";
// //     date: string;
// //     billRef: string | null;
// //     method: string;
// //     amount: number;
// //     remarks: string;
// //   }[];
// //   arrears: { id: string; date: string; amount: number; remarks: string }[];
// // }

// // async function loadDetails(
// //   customerIds: mongoose.Types.ObjectId[],
// //   b: Bounds,
// // ): Promise<Map<string, Detail>> {
// //   const match = { customerId: { $in: customerIds } };
// //   const [bills, payments, advances, arrears] = await Promise.all([
// //     Bill.find({ ...match, date: { $gte: b.billStart, $lt: b.billEnd } })
// //       .select(
// //         "displayId biltiNumber date customerId grandTotal previousArrears advanceCredit advanceUsed",
// //       )
// //       .sort({ date: 1, createdAt: 1 })
// //       .lean(),
// //     Payment.find({ ...match, paymentDate: { $gte: b.payStart, $lt: b.payEnd } })
// //       .populate("billId", "displayId")
// //       .sort({ paymentDate: 1, _id: 1 })
// //       .lean(),
// //     Advance.find({ ...match, date: { $gte: b.payStart, $lt: b.payEnd } })
// //       .sort({ date: 1 })
// //       .lean(),
// //     Arrears.find({ ...match, date: { $gte: b.payStart, $lt: b.payEnd } })
// //       .sort({ date: 1 })
// //       .lean(),
// //   ]);

// //   const out = new Map<string, Detail>();
// //   const get = (id: any) => {
// //     const k = String(id);
// //     if (!out.has(k)) out.set(k, { purchases: [], payments: [], arrears: [] });
// //     return out.get(k)!;
// //   };

// //   for (const x of bills as any[]) {
// //     get(x.customerId).purchases.push({
// //       billId: String(x._id),
// //       displayId: x.displayId,
// //       biltiNumber: x.biltiNumber || "",
// //       date: new Date(x.date).toISOString(),
// //       billAmount: round2(
// //         (Number(x.grandTotal) || 0) -
// //           (Number(x.previousArrears) || 0) +
// //           (Number(x.advanceCredit) || 0) +
// //           (Number(x.advanceUsed) || 0),
// //       ),
// //       billTotal: round2(Number(x.grandTotal) || 0),
// //     });
// //   }
// //   for (const x of payments as any[]) {
// //     get(x.customerId).payments.push({
// //       id: String(x._id),
// //       kind: "payment",
// //       date: new Date(x.paymentDate).toISOString(),
// //       billRef: x.billId?.displayId || null,
// //       method: x.method || "",
// //       amount: round2(Number(x.receivedAmount) || 0),
// //       remarks: x.remarks || "",
// //     });
// //   }
// //   for (const x of advances as any[]) {
// //     get(x.customerId).payments.push({
// //       id: String(x._id),
// //       kind: "advance_deposit",
// //       date: new Date(x.date).toISOString(),
// //       billRef: null,
// //       method: "Advance deposit",
// //       amount: round2(Number(x.amount) || 0),
// //       remarks: `Advance ${x.displayId}`,
// //     });
// //   }
// //   for (const x of arrears as any[]) {
// //     get(x.customerId).arrears.push({
// //       id: String(x._id),
// //       date: new Date(x.date).toISOString(),
// //       amount: round2(Number(x.amount) || 0),
// //       remarks: x.remarks || `Arrears ${x.displayId}`,
// //     });
// //   }
// //   for (const d of out.values())
// //     d.payments.sort(
// //       (a, c) => new Date(a.date).getTime() - new Date(c.date).getTime(),
// //     );
// //   return out;
// // }

// // /* ------------------------------- handlers -------------------------------- */

// // export const listMonths = asyncHandler(
// //   async (req: AuthRequest, res: Response) => {
// //     let tz: number;
// //     try {
// //       tz = readTzOffset(req.query.tzOffset);
// //     } catch (err: any) {
// //       return fail(res, err.message, err.status || 400);
// //     }
// //     const cur = parseMonth(currentMonthKey(tz));
// //     const [firstBill, firstPayment, firstRecord] = await Promise.all([
// //       Bill.findOne().sort({ date: 1 }).select("date").lean(),
// //       Payment.findOne().sort({ paymentDate: 1 }).select("paymentDate").lean(),
// //       MonthlyRecord.findOne().sort({ monthKey: 1 }).select("monthKey").lean(),
// //     ]);
// //     let earliest = monthIndex(cur);
// //     const consider = (d?: Date | null) => {
// //       if (!d) return;
// //       const t = new Date(d);
// //       if (isNaN(t.getTime())) return;
// //       earliest = Math.min(earliest, t.getUTCFullYear() * 12 + t.getUTCMonth());
// //     };
// //     consider((firstBill as any)?.date);
// //     consider((firstPayment as any)?.paymentDate);
// //     if ((firstRecord as any)?.monthKey)
// //       earliest = Math.min(
// //         earliest,
// //         monthIndex(parseMonth((firstRecord as any).monthKey)),
// //       );
// //     earliest = Math.max(earliest, monthIndex(cur) - MAX_MONTHS_BACK);
// //     const months: { key: string }[] = [];
// //     for (let i = monthIndex(cur); i >= earliest; i--)
// //       months.push({ key: monthKeyFromIndex(i) });
// //     return ok(res, { currentMonth: cur.key, months }, "Months fetched.");
// //   },
// // );

// // export const listMonthlyRecords = asyncHandler(
// //   async (req: AuthRequest, res: Response) => {
// //     let m: MonthInfo, tz: number;
// //     try {
// //       tz = readTzOffset(req.query.tzOffset);
// //       m = parseMonth(req.query.month ?? currentMonthKey(tz));
// //       assertNotFuture(m, tz);
// //     } catch (err: any) {
// //       return fail(res, err.message, err.status || 400);
// //     }
// //     await ensureMonthRecords(m, tz);
// //     const rows = await loadRows(m, tz);
// //     return ok(
// //       res,
// //       { month: m.key, rows, totals: totalsOf(rows) },
// //       "Monthly records fetched.",
// //     );
// //   },
// // );

// // export const getMonthlyRecord = asyncHandler(
// //   async (req: AuthRequest, res: Response) => {
// //     const { id } = req.params;
// //     if (!mongoose.Types.ObjectId.isValid(id))
// //       return fail(res, "Invalid record id.", 400);
// //     let tz: number;
// //     try {
// //       tz = readTzOffset(req.query.tzOffset);
// //     } catch (err: any) {
// //       return fail(res, err.message, err.status || 400);
// //     }
// //     const record: any = await MonthlyRecord.findById(id)
// //       .populate("customerId", "displayId fullName city phone")
// //       .lean();
// //     if (!record || !record.customerId)
// //       return fail(res, "Monthly record not found.", 404);
// //     const m = parseMonth(record.monthKey);
// //     const b = boundsFor(m, tz);
// //     const customerId = record.customerId._id as mongoose.Types.ObjectId;
// //     const [figures, details] = await Promise.all([
// //       computeFigures([customerId], b),
// //       loadDetails([customerId], b),
// //     ]);
// //     const f = figures.get(String(customerId)) || emptyFigures();
// //     const d = details.get(String(customerId)) || {
// //       purchases: [],
// //       payments: [],
// //       arrears: [],
// //     };
// //     return ok(
// //       res,
// //       {
// //         recordId: String(record._id),
// //         month: m.key,
// //         customer: {
// //           _id: String(customerId),
// //           displayId: record.customerId.displayId,
// //           fullName: record.customerId.fullName,
// //           city: record.customerId.city,
// //           phone: record.customerId.phone,
// //         },
// //         summary: f,
// //         purchases: d.purchases,
// //         payments: d.payments,
// //         arrears: d.arrears,
// //       },
// //       "Monthly record fetched.",
// //     );
// //   },
// // );

// // /**
// //  * GET /monthly-records/daily?customerId=…&month=YYYY-MM&tzOffset=…
// //  *
// //  * Day-by-day history of one customer for one calendar month (every day of the
// //  * month, 28-31 according to the real calendar). It uses exactly the same
// //  * month boundaries and the same ledger as the Monthly Record page, so:
// //  *   previous month closing + month purchases + arrears added - month payments
// //  *   = the last day's closing balance = the Monthly Record "remaining balance".
// //  * Bills are placed on their bill date; payments, advance deposits and manual
// //  * arrears are placed on the (client-time-zone) day they were recorded.
// //  */
// // export const getDailyHistory = asyncHandler(
// //   async (req: AuthRequest, res: Response) => {
// //     const customerIdRaw = String(req.query.customerId || "");
// //     if (!mongoose.Types.ObjectId.isValid(customerIdRaw))
// //       return fail(res, "A valid customerId is required.", 400);
// //     let m: MonthInfo, tz: number;
// //     try {
// //       tz = readTzOffset(req.query.tzOffset);
// //       m = parseMonth(req.query.month ?? currentMonthKey(tz));
// //       assertNotFuture(m, tz);
// //     } catch (err: any) {
// //       return fail(res, err.message, err.status || 400);
// //     }
// //     const customer: any = await Customer.findById(customerIdRaw)
// //       .select("displayId fullName city phone")
// //       .lean();
// //     if (!customer) return fail(res, "Customer not found.", 404);

// //     const customerId = new mongoose.Types.ObjectId(customerIdRaw);
// //     const b = boundsFor(m, tz);
// //     const match = { customerId };

// //     const [figuresMap, bills, payments, advances, arrears] = await Promise.all([
// //       computeFigures([customerId], b),
// //       Bill.find({ ...match, date: { $gte: b.billStart, $lt: b.billEnd } })
// //         .select(
// //           "displayId biltiNumber date items grandTotal previousArrears advanceCredit advanceUsed",
// //         )
// //         .sort({ date: 1, createdAt: 1 })
// //         .lean(),
// //       Payment.find({
// //         ...match,
// //         paymentDate: { $gte: b.payStart, $lt: b.payEnd },
// //       })
// //         .populate("billId", "displayId")
// //         .sort({ paymentDate: 1, _id: 1 })
// //         .lean(),
// //       Advance.find({ ...match, date: { $gte: b.payStart, $lt: b.payEnd } })
// //         .sort({ date: 1 })
// //         .lean(),
// //       Arrears.find({ ...match, date: { $gte: b.payStart, $lt: b.payEnd } })
// //         .sort({ date: 1 })
// //         .lean(),
// //     ]);
// //     const summary = figuresMap.get(String(customerId)) || emptyFigures();

// //     // One bucket per real calendar day of the month.
// //     const daysInMonth = new Date(Date.UTC(m.year, m.month, 0)).getUTCDate();
// //     const pad = (n: number) => String(n).padStart(2, "0");
// //     const dayKeyUtc = (d: Date) => new Date(d).toISOString().slice(0, 10);
// //     const dayKeyLocal = (d: Date) =>
// //       new Date(new Date(d).getTime() - tz * 60_000).toISOString().slice(0, 10);

// //     const todayKey = dayKeyLocal(new Date());
// //     const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
// //     interface Day {
// //       date: string;
// //       day: number;
// //       weekday: string;
// //       isFuture: boolean;
// //       isToday: boolean;
// //       openingBalance: number;
// //       purchases: any[];
// //       payments: any[];
// //       arrears: any[];
// //       purchaseTotal: number;
// //       paymentTotal: number;
// //       arrearsTotal: number;
// //       closingBalance: number;
// //       hasActivity: boolean;
// //     }
// //     const days = new Map<string, Day>();
// //     for (let d = 1; d <= daysInMonth; d++) {
// //       const key = `${m.year}-${pad(m.month)}-${pad(d)}`;
// //       days.set(key, {
// //         date: key,
// //         day: d,
// //         weekday:
// //           WEEKDAYS[new Date(Date.UTC(m.year, m.month - 1, d)).getUTCDay()],
// //         isFuture: key > todayKey,
// //         isToday: key === todayKey,
// //         openingBalance: 0,
// //         purchases: [],
// //         payments: [],
// //         arrears: [],
// //         purchaseTotal: 0,
// //         paymentTotal: 0,
// //         arrearsTotal: 0,
// //         closingBalance: 0,
// //         hasActivity: false,
// //       });
// //     }

// //     for (const x of bills as any[]) {
// //       const day = days.get(dayKeyUtc(x.date));
// //       if (!day) continue;
// //       const own = round2(
// //         (Number(x.grandTotal) || 0) -
// //           (Number(x.previousArrears) || 0) +
// //           (Number(x.advanceCredit) || 0) +
// //           (Number(x.advanceUsed) || 0),
// //       );
// //       day.purchases.push({
// //         billId: String(x._id),
// //         displayId: x.displayId,
// //         biltiNumber: x.biltiNumber || "",
// //         amount: own,
// //         billTotal: round2(Number(x.grandTotal) || 0),
// //         items: (x.items || []).map((i: any) => ({
// //           productName: i.productName || "",
// //           type: i.type || "",
// //           qtyPerPacket: i.qtyPerPacket || "",
// //           packets: Number(i.packets) || 0,
// //           totalQty: Number(i.totalQty) || 0,
// //           unitPrice: Number(i.unitPrice) || 0,
// //           total: round2(Number(i.total) || 0),
// //         })),
// //       });
// //       day.purchaseTotal += own;
// //     }
// //     for (const x of payments as any[]) {
// //       const day = days.get(dayKeyLocal(x.paymentDate));
// //       if (!day) continue;
// //       const amount = round2(Number(x.receivedAmount) || 0);
// //       day.payments.push({
// //         id: String(x._id),
// //         kind: "payment",
// //         billRef: x.billId?.displayId || null,
// //         method: x.method || "",
// //         amount,
// //         remarks: x.remarks || "",
// //       });
// //       day.paymentTotal += amount;
// //     }
// //     for (const x of advances as any[]) {
// //       const day = days.get(dayKeyLocal(x.date));
// //       if (!day) continue;
// //       const amount = round2(Number(x.amount) || 0);
// //       day.payments.push({
// //         id: String(x._id),
// //         kind: "advance_deposit",
// //         billRef: null,
// //         method: "Advance deposit",
// //         amount,
// //         remarks: `Advance ${x.displayId}`,
// //       });
// //       day.paymentTotal += amount;
// //     }
// //     for (const x of arrears as any[]) {
// //       const day = days.get(dayKeyLocal(x.date));
// //       if (!day) continue;
// //       const amount = round2(Number(x.amount) || 0);
// //       day.arrears.push({
// //         id: String(x._id),
// //         amount,
// //         remarks: x.remarks || `Arrears ${x.displayId}`,
// //       });
// //       day.arrearsTotal += amount;
// //     }

// //     // Running balance: starts from the previous month's closing balance.
// //     let running = summary.openingBalance;
// //     const list = [...days.values()].map((d) => {
// //       d.purchaseTotal = round2(d.purchaseTotal);
// //       d.paymentTotal = round2(d.paymentTotal);
// //       d.arrearsTotal = round2(d.arrearsTotal);
// //       d.openingBalance = round2(running);
// //       running = round2(
// //         running + d.purchaseTotal + d.arrearsTotal - d.paymentTotal,
// //       );
// //       d.closingBalance = running;
// //       d.hasActivity = !!(
// //         d.purchases.length ||
// //         d.payments.length ||
// //         d.arrears.length
// //       );
// //       return d;
// //     });

// //     return ok(
// //       res,
// //       {
// //         month: m.key,
// //         daysInMonth,
// //         customer: {
// //           _id: String(customer._id),
// //           displayId: customer.displayId,
// //           fullName: customer.fullName,
// //           city: customer.city,
// //           phone: customer.phone,
// //         },
// //         summary,
// //         days: list,
// //       },
// //       "Daily history fetched.",
// //     );
// //   },
// // );

// // export const deleteMonthlyRecord = asyncHandler(
// //   async (req: AuthRequest, res: Response) => {
// //     const { id } = req.params;
// //     if (!mongoose.Types.ObjectId.isValid(id))
// //       return fail(res, "Invalid record id.", 400);
// //     const record = await MonthlyRecord.findByIdAndDelete(id);
// //     if (!record) return fail(res, "Monthly record not found.", 404);
// //     await Counter.updateOne(
// //       { _id: `${DELETED_PREFIX}${record.monthKey}:${record.customerId}` },
// //       { $setOnInsert: { seq: 1 } },
// //       { upsert: true },
// //     );
// //     return ok(
// //       res,
// //       { id: String(record._id), monthKey: record.monthKey },
// //       "Monthly record deleted.",
// //     );
// //   },
// // );

// // export const exportMonthlyRecords = asyncHandler(
// //   async (req: AuthRequest, res: Response) => {
// //     let m: MonthInfo, tz: number;
// //     try {
// //       tz = readTzOffset(req.query.tzOffset);
// //       m = parseMonth(req.query.month ?? currentMonthKey(tz));
// //       assertNotFuture(m, tz);
// //     } catch (err: any) {
// //       return fail(res, err.message, err.status || 400);
// //     }
// //     await ensureMonthRecords(m, tz);
// //     const rows = await loadRows(m, tz);
// //     const details = await loadDetails(
// //       rows.map((r) => new mongoose.Types.ObjectId(r.customer._id)),
// //       boundsFor(m, tz),
// //     );

// //     const serialUtc = (iso: string) =>
// //       Math.floor(new Date(iso).getTime() / 86_400_000) + 25569;
// //     const serialLocal = (iso: string) =>
// //       Math.floor((new Date(iso).getTime() - tz * 60_000) / 86_400_000) + 25569;
// //     const totals = totalsOf(rows);

// //     const summary: XlsxSheet = {
// //       name: "Summary",
// //       columns: [
// //         { header: "Customer", width: 28 },
// //         { header: "City", width: 16 },
// //         { header: "Phone", width: 16 },
// //         { header: "Total Purchases", width: 17, type: "number" },
// //         { header: "Arrears Added", width: 15, type: "number" },
// //         { header: "Total Payments Received", width: 22, type: "number" },
// //         { header: "Remaining Balance", width: 18, type: "number" },
// //       ],
// //       rows: rows.map((r) => [
// //         r.customer.fullName,
// //         r.customer.city,
// //         r.customer.phone,
// //         r.figures.purchases,
// //         r.figures.arrearsAdded,
// //         r.figures.paymentsReceived,
// //         r.figures.remainingBalance,
// //       ]),
// //       totalsRow: [
// //         "TOTAL",
// //         "",
// //         "",
// //         totals.purchases,
// //         totals.arrearsAdded,
// //         totals.paymentsReceived,
// //         totals.remainingBalance,
// //       ],
// //     };

// //     const purchaseRows: (string | number | null)[][] = [];
// //     const paymentRows: (string | number | null)[][] = [];
// //     const arrearsRows: (string | number | null)[][] = [];
// //     let pTotal = 0,
// //       rTotal = 0,
// //       aTotal = 0;
// //     for (const r of rows) {
// //       const d = details.get(r.customer._id);
// //       if (!d) continue;
// //       for (const p of d.purchases) {
// //         purchaseRows.push([
// //           r.customer.fullName,
// //           serialUtc(p.date),
// //           p.displayId,
// //           p.biltiNumber,
// //           p.billAmount,
// //           p.billTotal,
// //         ]);
// //         pTotal += p.billAmount;
// //       }
// //       for (const p of d.payments) {
// //         paymentRows.push([
// //           r.customer.fullName,
// //           serialLocal(p.date),
// //           p.kind === "advance_deposit" ? "Advance deposit" : "Payment",
// //           p.billRef || "",
// //           p.method,
// //           p.amount,
// //           p.remarks,
// //         ]);
// //         rTotal += p.amount;
// //       }
// //       for (const a of d.arrears) {
// //         arrearsRows.push([
// //           r.customer.fullName,
// //           serialLocal(a.date),
// //           a.amount,
// //           a.remarks,
// //         ]);
// //         aTotal += a.amount;
// //       }
// //     }

// //     const sheets: XlsxSheet[] = [
// //       summary,
// //       {
// //         name: "Purchases",
// //         columns: [
// //           { header: "Customer", width: 28 },
// //           { header: "Purchase Date", width: 15, type: "date" },
// //           { header: "Bill No.", width: 14 },
// //           { header: "Bilti No.", width: 14 },
// //           { header: "Bill Amount", width: 15, type: "number" },
// //           {
// //             header: "Bill Total (incl. previous balance)",
// //             width: 30,
// //             type: "number",
// //           },
// //         ],
// //         rows: purchaseRows,
// //         totalsRow: ["TOTAL", "", "", "", round2(pTotal), ""],
// //       },
// //       {
// //         name: "Payments Received",
// //         columns: [
// //           { header: "Customer", width: 28 },
// //           { header: "Payment Date", width: 15, type: "date" },
// //           { header: "Type", width: 16 },
// //           { header: "Bill No.", width: 14 },
// //           { header: "Method", width: 16 },
// //           { header: "Amount Received", width: 17, type: "number" },
// //           { header: "Remarks", width: 32 },
// //         ],
// //         rows: paymentRows,
// //         totalsRow: ["TOTAL", "", "", "", "", round2(rTotal), ""],
// //       },
// //     ];
// //     if (arrearsRows.length) {
// //       sheets.push({
// //         name: "Arrears Added",
// //         columns: [
// //           { header: "Customer", width: 28 },
// //           { header: "Date", width: 15, type: "date" },
// //           { header: "Amount", width: 15, type: "number" },
// //           { header: "Remarks", width: 32 },
// //         ],
// //         rows: arrearsRows,
// //         totalsRow: ["TOTAL", "", round2(aTotal), ""],
// //       });
// //     }

// //     const file = buildXlsx(sheets);
// //     res.setHeader(
// //       "Content-Type",
// //       "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
// //     );
// //     res.setHeader(
// //       "Content-Disposition",
// //       `attachment; filename="Monthly_Customer_Report_${m.key}.xlsx"`,
// //     );
// //     res.setHeader("Content-Length", String(file.length));
// //     res.setHeader("Access-Control-Expose-Headers", "Content-Disposition");
// //     return res.status(200).send(file);
// //   },
// // );

// import { Response } from "express";
// import mongoose from "mongoose";
// import Bill from "../models/Bill";
// import Customer from "../models/Customer";
// import Payment from "../models/Payment";
// import Advance from "../models/Advance";
// import Arrears from "../models/Arrears";
// import Counter from "../models/Counter";
// import MonthlyRecord from "../models/MonthlyRecord";
// import { asyncHandler } from "../utils/asyncHandler";
// import { ok, fail } from "../utils/apiResponse";
// import { AuthRequest } from "../types";
// import { buildXlsx, XlsxSheet } from "../utils/xlsxWriter";

// /*  purchases       = each bill's OWN amount (grandTotal - carried balance)
//  *  payments        = payments in the month + advance deposits
//  *  opening         = PREVIOUS MONTH'S CLOSING BALANCE, derived from every
//  *                    transaction dated before the 1st of the selected month
//  *                    (never displayed in the Monthly Record table)
//  *  remaining       = opening + purchases + arrears added - payments
//  *                  = this month's closing balance, which is automatically the
//  *                    next month's opening (both months use the same
//  *                    boundsFor() cut-off, so nothing is skipped or counted
//  *                    twice at the month boundary).
//  *  Nothing here writes to bills, payments, advances or arrears. */

// const MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;
// const DELETED_PREFIX = "monthly-deleted:";
// const MAX_MONTHS_BACK = 120;

// function httpError(message: string, status = 400): Error {
//   return Object.assign(new Error(message), { status });
// }
// const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

// interface MonthInfo {
//   key: string;
//   year: number;
//   month: number;
// }

// function parseMonth(value: any): MonthInfo {
//   const m = MONTH_RE.exec(String(value ?? "").trim());
//   if (!m) throw httpError("month must be in YYYY-MM format.");
//   return { key: `${m[1]}-${m[2]}`, year: Number(m[1]), month: Number(m[2]) };
// }
// function readTzOffset(value: any): number {
//   if (value === undefined || value === null || value === "") return 0;
//   const n = Number(value);
//   if (!isFinite(n) || Math.abs(n) > 14 * 60)
//     throw httpError("Invalid tzOffset.");
//   return n;
// }
// function currentMonthKey(tz: number): string {
//   const local = new Date(Date.now() - tz * 60_000);
//   return `${local.getUTCFullYear()}-${String(local.getUTCMonth() + 1).padStart(2, "0")}`;
// }
// const monthIndex = (m: MonthInfo) => m.year * 12 + (m.month - 1);
// const monthKeyFromIndex = (idx: number) =>
//   `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, "0")}`;

// interface Bounds {
//   billStart: Date;
//   billEnd: Date;
//   payStart: Date;
//   payEnd: Date;
// }
// function boundsFor(m: MonthInfo, tz: number): Bounds {
//   const s = Date.UTC(m.year, m.month - 1, 1);
//   const e = Date.UTC(m.year, m.month, 1);
//   return {
//     billStart: new Date(s),
//     billEnd: new Date(e),
//     payStart: new Date(s + tz * 60_000),
//     payEnd: new Date(e + tz * 60_000),
//   };
// }
// function assertNotFuture(m: MonthInfo, tz: number) {
//   if (monthIndex(m) > monthIndex(parseMonth(currentMonthKey(tz))))
//     throw httpError("That month has not started yet.");
// }

// /** Creates any missing record so a new month appears automatically. Deleted ones are remembered. */
// async function ensureMonthRecords(m: MonthInfo, tz: number): Promise<void> {
//   const { billEnd, payEnd } = boundsFor(m, tz);
//   const [customers, existing, deleted] = await Promise.all([
//     (async () => {
//       const [created, billed, paid] = await Promise.all([
//         Customer.find({ createdAt: { $lt: payEnd } })
//           .select("_id")
//           .lean(),
//         Bill.distinct("customerId", { date: { $lt: billEnd } }),
//         Payment.distinct("customerId", { paymentDate: { $lt: payEnd } }),
//       ]);
//       const ids = new Set<string>([
//         ...created.map((c: any) => String(c._id)),
//         ...billed.map(String),
//         ...paid.map(String),
//       ]);
//       return Customer.find({ _id: { $in: [...ids] } })
//         .select("_id")
//         .lean();
//     })(),
//     MonthlyRecord.find({ monthKey: m.key }).select("customerId").lean(),
//     Counter.find({ _id: { $regex: `^${DELETED_PREFIX}${m.key}:` } })
//       .select("_id")
//       .lean(),
//   ]);
//   const have = new Set(existing.map((r: any) => String(r.customerId)));
//   const gone = new Set(
//     deleted.map((d: any) =>
//       String(d._id).slice(`${DELETED_PREFIX}${m.key}:`.length),
//     ),
//   );
//   const missing = customers
//     .map((c: any) => String(c._id))
//     .filter((id) => !have.has(id) && !gone.has(id));
//   if (!missing.length) return;
//   try {
//     await MonthlyRecord.insertMany(
//       missing.map((customerId) => ({ customerId, monthKey: m.key })),
//       { ordered: false },
//     );
//   } catch (err: any) {
//     if (err?.code !== 11000 && !err?.writeErrors) throw err;
//   }
// }

// interface Figures {
//   openingBalance: number;
//   purchases: number;
//   arrearsAdded: number;
//   paymentsReceived: number;
//   remainingBalance: number;
//   billCount: number;
//   paymentCount: number;
//   /** What the customer still OWES at the end of the month (never negative). */
//   arrears: number;
//   /** What the customer holds IN ADVANCE at the end of the month: unused advance deposits + overpayment credit. */
//   advance: number;
//   /** Unused advance deposits at the end of the month (part of `advance`). */
//   advanceDeposits: number;
//   /** Unused advance deposits on the 1st of the month (used by the daily history). */
//   advanceOpening: number;
// }
// const emptyFigures = (): Figures => ({
//   openingBalance: 0,
//   purchases: 0,
//   arrearsAdded: 0,
//   paymentsReceived: 0,
//   remainingBalance: 0,
//   billCount: 0,
//   paymentCount: 0,
//   arrears: 0,
//   advance: 0,
//   advanceDeposits: 0,
//   advanceOpening: 0,
// });

// const OWN_AMOUNT_EXPR = {
//   $subtract: [
//     {
//       $add: [
//         { $ifNull: ["$grandTotal", 0] },
//         { $ifNull: ["$advanceCredit", 0] },
//         { $ifNull: ["$advanceUsed", 0] },
//       ],
//     },
//     { $ifNull: ["$previousArrears", 0] },
//   ],
// };

// function replaceStart(node: any, start: Date): any {
//   if (node === "__START__") return start;
//   if (Array.isArray(node)) return node.map((n) => replaceStart(n, start));
//   if (node && typeof node === "object" && !(node instanceof Date)) {
//     const o: any = {};
//     for (const k of Object.keys(node)) o[k] = replaceStart(node[k], start);
//     return o;
//   }
//   return node;
// }

// async function computeFigures(
//   customerIds: mongoose.Types.ObjectId[],
//   b: Bounds,
// ): Promise<Map<string, Figures>> {
//   const match = { customerId: { $in: customerIds } };
//   const monthGroup = (dateField: string, amountExpr: any) => ({
//     _id: "$customerId",
//     opening: {
//       $sum: { $cond: [{ $lt: [`$${dateField}`, "__START__"] }, amountExpr, 0] },
//     },
//     month: {
//       $sum: { $cond: [{ $lt: [`$${dateField}`, "__START__"] }, 0, amountExpr] },
//     },
//     count: { $sum: { $cond: [{ $lt: [`$${dateField}`, "__START__"] }, 0, 1] } },
//   });
//   const withStart = (stage: any, start: Date) => replaceStart(stage, start);

//   const [bills, payments, advances, arrears] = await Promise.all([
//     Bill.aggregate([
//       { $match: { ...match, date: { $lt: b.billEnd } } },
//       {
//         $project: {
//           customerId: 1,
//           date: 1,
//           own: OWN_AMOUNT_EXPR,
//           used: { $ifNull: ["$advanceUsed", 0] },
//         },
//       },
//       {
//         $group: {
//           ...withStart(monthGroup("date", "$own"), b.billStart),
//           usedOpening: {
//             $sum: { $cond: [{ $lt: ["$date", b.billStart] }, "$used", 0] },
//           },
//           usedMonth: {
//             $sum: { $cond: [{ $lt: ["$date", b.billStart] }, 0, "$used"] },
//           },
//         },
//       },
//     ]),
//     Payment.aggregate([
//       { $match: { ...match, paymentDate: { $lt: b.payEnd } } },
//       {
//         $group: withStart(
//           monthGroup("paymentDate", "$receivedAmount"),
//           b.payStart,
//         ),
//       },
//     ]),
//     Advance.aggregate([
//       { $match: { ...match, date: { $lt: b.payEnd } } },
//       { $group: withStart(monthGroup("date", "$amount"), b.payStart) },
//     ]),
//     Arrears.aggregate([
//       { $match: { ...match, date: { $lt: b.payEnd } } },
//       { $group: withStart(monthGroup("date", "$amount"), b.payStart) },
//     ]),
//   ]);

//   const out = new Map<string, Figures>();
//   const get = (id: any) => {
//     const k = String(id);
//     if (!out.has(k)) out.set(k, emptyFigures());
//     return out.get(k)!;
//   };
//   const opening = new Map<string, number>();
//   const addOpening = (id: any, v: number) =>
//     opening.set(String(id), (opening.get(String(id)) || 0) + v);
//   // advance deposits received / advance used up on bills, split at the 1st of the month
//   const depOpen = new Map<string, number>();
//   const depMonth = new Map<string, number>();
//   const usedOpen = new Map<string, number>();
//   const usedMonth = new Map<string, number>();

//   for (const r of bills) {
//     const f = get(r._id);
//     f.purchases += r.month;
//     f.billCount += r.count;
//     addOpening(r._id, r.opening);
//     usedOpen.set(String(r._id), Number(r.usedOpening) || 0);
//     usedMonth.set(String(r._id), Number(r.usedMonth) || 0);
//   }
//   for (const r of payments) {
//     const f = get(r._id);
//     f.paymentsReceived += r.month;
//     f.paymentCount += r.count;
//     addOpening(r._id, -r.opening);
//   }
//   for (const r of advances) {
//     const f = get(r._id);
//     f.paymentsReceived += r.month;
//     f.paymentCount += r.count;
//     addOpening(r._id, -r.opening);
//     depOpen.set(String(r._id), Number(r.opening) || 0);
//     depMonth.set(String(r._id), Number(r.month) || 0);
//   }
//   for (const r of arrears) {
//     const f = get(r._id);
//     f.arrearsAdded += r.month;
//     addOpening(r._id, r.opening);
//   }

//   for (const id of customerIds) {
//     const f = get(id);
//     f.openingBalance = round2(opening.get(String(id)) || 0);
//     f.purchases = round2(f.purchases);
//     f.arrearsAdded = round2(f.arrearsAdded);
//     f.paymentsReceived = round2(f.paymentsReceived);
//     f.remainingBalance = round2(
//       f.openingBalance + f.purchases + f.arrearsAdded - f.paymentsReceived,
//     );

//     /* Arrears and Advance, separately, from the real records.
//      *   unused deposits  = advance deposits received - advance already used on bills
//      *   open dues        = remaining balance + unused deposits
//      *                      (deposits are counted as payments above, so they are added back)
//      *   Arrears          = open dues when positive
//      *   Advance          = unused deposits + overpayment credit (open dues when negative)
//      * Always:  Arrears - Advance = Remaining Balance. */
//     const k = String(id);
//     const depToEnd = (depOpen.get(k) || 0) + (depMonth.get(k) || 0);
//     const usedToEnd = (usedOpen.get(k) || 0) + (usedMonth.get(k) || 0);
//     const unusedEnd = Math.max(0, round2(depToEnd - usedToEnd));
//     const dues = round2(f.remainingBalance + unusedEnd);
//     f.advanceDeposits = unusedEnd;
//     f.advanceOpening = Math.max(
//       0,
//       round2((depOpen.get(k) || 0) - (usedOpen.get(k) || 0)),
//     );
//     f.arrears = round2(Math.max(dues, 0));
//     f.advance = round2(unusedEnd + Math.max(-dues, 0));
//   }
//   return out;
// }

// interface Row {
//   recordId: string;
//   customer: {
//     _id: string;
//     displayId: string;
//     fullName: string;
//     city: string;
//     phone: string;
//   };
//   figures: Figures;
// }

// async function loadRows(m: MonthInfo, tz: number): Promise<Row[]> {
//   const records = await MonthlyRecord.find({ monthKey: m.key })
//     .populate("customerId", "displayId fullName city phone")
//     .lean();
//   const live = records.filter((r: any) => r.customerId && r.customerId._id);
//   const figures = await computeFigures(
//     live.map((r: any) => r.customerId._id),
//     boundsFor(m, tz),
//   );
//   return live
//     .map((r: any) => ({
//       recordId: String(r._id),
//       customer: {
//         _id: String(r.customerId._id),
//         displayId: r.customerId.displayId,
//         fullName: r.customerId.fullName,
//         city: r.customerId.city,
//         phone: r.customerId.phone,
//       },
//       figures: figures.get(String(r.customerId._id)) || emptyFigures(),
//     }))
//     .sort((a, b) => a.customer.fullName.localeCompare(b.customer.fullName));
// }

// function totalsOf(rows: Row[]) {
//   const t = {
//     customers: rows.length,
//     openingBalance: 0,
//     purchases: 0,
//     arrearsAdded: 0,
//     paymentsReceived: 0,
//     remainingBalance: 0,
//     arrears: 0,
//     advance: 0,
//   };
//   for (const r of rows) {
//     t.openingBalance += r.figures.openingBalance;
//     t.purchases += r.figures.purchases;
//     t.arrearsAdded += r.figures.arrearsAdded;
//     t.paymentsReceived += r.figures.paymentsReceived;
//     t.remainingBalance += r.figures.remainingBalance;
//     t.arrears += r.figures.arrears;
//     t.advance += r.figures.advance;
//   }
//   return {
//     customers: t.customers,
//     openingBalance: round2(t.openingBalance),
//     purchases: round2(t.purchases),
//     arrearsAdded: round2(t.arrearsAdded),
//     paymentsReceived: round2(t.paymentsReceived),
//     remainingBalance: round2(t.remainingBalance),
//     arrears: round2(t.arrears),
//     advance: round2(t.advance),
//   };
// }

// interface Detail {
//   purchases: {
//     billId: string;
//     displayId: string;
//     biltiNumber: string;
//     date: string;
//     billAmount: number;
//     billTotal: number;
//   }[];
//   payments: {
//     id: string;
//     kind: "payment" | "advance_deposit";
//     date: string;
//     billRef: string | null;
//     method: string;
//     amount: number;
//     remarks: string;
//   }[];
//   arrears: { id: string; date: string; amount: number; remarks: string }[];
// }

// async function loadDetails(
//   customerIds: mongoose.Types.ObjectId[],
//   b: Bounds,
// ): Promise<Map<string, Detail>> {
//   const match = { customerId: { $in: customerIds } };
//   const [bills, payments, advances, arrears] = await Promise.all([
//     Bill.find({ ...match, date: { $gte: b.billStart, $lt: b.billEnd } })
//       .select(
//         "displayId biltiNumber date customerId grandTotal previousArrears advanceCredit advanceUsed",
//       )
//       .sort({ date: 1, createdAt: 1 })
//       .lean(),
//     Payment.find({ ...match, paymentDate: { $gte: b.payStart, $lt: b.payEnd } })
//       .populate("billId", "displayId")
//       .sort({ paymentDate: 1, _id: 1 })
//       .lean(),
//     Advance.find({ ...match, date: { $gte: b.payStart, $lt: b.payEnd } })
//       .sort({ date: 1 })
//       .lean(),
//     Arrears.find({ ...match, date: { $gte: b.payStart, $lt: b.payEnd } })
//       .sort({ date: 1 })
//       .lean(),
//   ]);

//   const out = new Map<string, Detail>();
//   const get = (id: any) => {
//     const k = String(id);
//     if (!out.has(k)) out.set(k, { purchases: [], payments: [], arrears: [] });
//     return out.get(k)!;
//   };

//   for (const x of bills as any[]) {
//     get(x.customerId).purchases.push({
//       billId: String(x._id),
//       displayId: x.displayId,
//       biltiNumber: x.biltiNumber || "",
//       date: new Date(x.date).toISOString(),
//       billAmount: round2(
//         (Number(x.grandTotal) || 0) -
//           (Number(x.previousArrears) || 0) +
//           (Number(x.advanceCredit) || 0) +
//           (Number(x.advanceUsed) || 0),
//       ),
//       billTotal: round2(Number(x.grandTotal) || 0),
//     });
//   }
//   for (const x of payments as any[]) {
//     get(x.customerId).payments.push({
//       id: String(x._id),
//       kind: "payment",
//       date: new Date(x.paymentDate).toISOString(),
//       billRef: x.billId?.displayId || null,
//       method: x.method || "",
//       amount: round2(Number(x.receivedAmount) || 0),
//       remarks: x.remarks || "",
//     });
//   }
//   for (const x of advances as any[]) {
//     get(x.customerId).payments.push({
//       id: String(x._id),
//       kind: "advance_deposit",
//       date: new Date(x.date).toISOString(),
//       billRef: null,
//       method: "Advance deposit",
//       amount: round2(Number(x.amount) || 0),
//       remarks: `Advance ${x.displayId}`,
//     });
//   }
//   for (const x of arrears as any[]) {
//     get(x.customerId).arrears.push({
//       id: String(x._id),
//       date: new Date(x.date).toISOString(),
//       amount: round2(Number(x.amount) || 0),
//       remarks: x.remarks || `Arrears ${x.displayId}`,
//     });
//   }
//   for (const d of out.values())
//     d.payments.sort(
//       (a, c) => new Date(a.date).getTime() - new Date(c.date).getTime(),
//     );
//   return out;
// }

// /* ------------------------------- handlers -------------------------------- */

// export const listMonths = asyncHandler(
//   async (req: AuthRequest, res: Response) => {
//     let tz: number;
//     try {
//       tz = readTzOffset(req.query.tzOffset);
//     } catch (err: any) {
//       return fail(res, err.message, err.status || 400);
//     }
//     const cur = parseMonth(currentMonthKey(tz));
//     const [firstBill, firstPayment, firstRecord] = await Promise.all([
//       Bill.findOne().sort({ date: 1 }).select("date").lean(),
//       Payment.findOne().sort({ paymentDate: 1 }).select("paymentDate").lean(),
//       MonthlyRecord.findOne().sort({ monthKey: 1 }).select("monthKey").lean(),
//     ]);
//     let earliest = monthIndex(cur);
//     const consider = (d?: Date | null) => {
//       if (!d) return;
//       const t = new Date(d);
//       if (isNaN(t.getTime())) return;
//       earliest = Math.min(earliest, t.getUTCFullYear() * 12 + t.getUTCMonth());
//     };
//     consider((firstBill as any)?.date);
//     consider((firstPayment as any)?.paymentDate);
//     if ((firstRecord as any)?.monthKey)
//       earliest = Math.min(
//         earliest,
//         monthIndex(parseMonth((firstRecord as any).monthKey)),
//       );
//     earliest = Math.max(earliest, monthIndex(cur) - MAX_MONTHS_BACK);
//     const months: { key: string }[] = [];
//     for (let i = monthIndex(cur); i >= earliest; i--)
//       months.push({ key: monthKeyFromIndex(i) });
//     return ok(res, { currentMonth: cur.key, months }, "Months fetched.");
//   },
// );

// export const listMonthlyRecords = asyncHandler(
//   async (req: AuthRequest, res: Response) => {
//     let m: MonthInfo, tz: number;
//     try {
//       tz = readTzOffset(req.query.tzOffset);
//       m = parseMonth(req.query.month ?? currentMonthKey(tz));
//       assertNotFuture(m, tz);
//     } catch (err: any) {
//       return fail(res, err.message, err.status || 400);
//     }
//     await ensureMonthRecords(m, tz);
//     const rows = await loadRows(m, tz);
//     return ok(
//       res,
//       { month: m.key, rows, totals: totalsOf(rows) },
//       "Monthly records fetched.",
//     );
//   },
// );

// export const getMonthlyRecord = asyncHandler(
//   async (req: AuthRequest, res: Response) => {
//     const { id } = req.params;
//     if (!mongoose.Types.ObjectId.isValid(id))
//       return fail(res, "Invalid record id.", 400);
//     let tz: number;
//     try {
//       tz = readTzOffset(req.query.tzOffset);
//     } catch (err: any) {
//       return fail(res, err.message, err.status || 400);
//     }
//     const record: any = await MonthlyRecord.findById(id)
//       .populate("customerId", "displayId fullName city phone")
//       .lean();
//     if (!record || !record.customerId)
//       return fail(res, "Monthly record not found.", 404);
//     const m = parseMonth(record.monthKey);
//     const b = boundsFor(m, tz);
//     const customerId = record.customerId._id as mongoose.Types.ObjectId;
//     const [figures, details] = await Promise.all([
//       computeFigures([customerId], b),
//       loadDetails([customerId], b),
//     ]);
//     const f = figures.get(String(customerId)) || emptyFigures();
//     const d = details.get(String(customerId)) || {
//       purchases: [],
//       payments: [],
//       arrears: [],
//     };
//     return ok(
//       res,
//       {
//         recordId: String(record._id),
//         month: m.key,
//         customer: {
//           _id: String(customerId),
//           displayId: record.customerId.displayId,
//           fullName: record.customerId.fullName,
//           city: record.customerId.city,
//           phone: record.customerId.phone,
//         },
//         summary: f,
//         purchases: d.purchases,
//         payments: d.payments,
//         arrears: d.arrears,
//       },
//       "Monthly record fetched.",
//     );
//   },
// );

// /**
//  * GET /monthly-records/daily?customerId=…&month=YYYY-MM&tzOffset=…
//  *
//  * Day-by-day history of one customer for one calendar month (every day of the
//  * month, 28-31 according to the real calendar). It uses exactly the same
//  * month boundaries and the same ledger as the Monthly Record page, so:
//  *   previous month closing + month purchases + arrears added - month payments
//  *   = the last day's closing balance = the Monthly Record "remaining balance".
//  * Bills are placed on their bill date; payments, advance deposits and manual
//  * arrears are placed on the (client-time-zone) day they were recorded.
//  */
// export const getDailyHistory = asyncHandler(
//   async (req: AuthRequest, res: Response) => {
//     const customerIdRaw = String(req.query.customerId || "");
//     if (!mongoose.Types.ObjectId.isValid(customerIdRaw))
//       return fail(res, "A valid customerId is required.", 400);
//     let m: MonthInfo, tz: number;
//     try {
//       tz = readTzOffset(req.query.tzOffset);
//       m = parseMonth(req.query.month ?? currentMonthKey(tz));
//       assertNotFuture(m, tz);
//     } catch (err: any) {
//       return fail(res, err.message, err.status || 400);
//     }
//     const customer: any = await Customer.findById(customerIdRaw)
//       .select("displayId fullName city phone")
//       .lean();
//     if (!customer) return fail(res, "Customer not found.", 404);

//     const customerId = new mongoose.Types.ObjectId(customerIdRaw);
//     const b = boundsFor(m, tz);
//     const match = { customerId };

//     const [figuresMap, bills, payments, advances, arrears] = await Promise.all([
//       computeFigures([customerId], b),
//       Bill.find({ ...match, date: { $gte: b.billStart, $lt: b.billEnd } })
//         .select(
//           "displayId biltiNumber date items grandTotal previousArrears advanceCredit advanceUsed",
//         )
//         .sort({ date: 1, createdAt: 1 })
//         .lean(),
//       Payment.find({
//         ...match,
//         paymentDate: { $gte: b.payStart, $lt: b.payEnd },
//       })
//         .populate("billId", "displayId")
//         .sort({ paymentDate: 1, _id: 1 })
//         .lean(),
//       Advance.find({ ...match, date: { $gte: b.payStart, $lt: b.payEnd } })
//         .sort({ date: 1 })
//         .lean(),
//       Arrears.find({ ...match, date: { $gte: b.payStart, $lt: b.payEnd } })
//         .sort({ date: 1 })
//         .lean(),
//     ]);
//     const summary = figuresMap.get(String(customerId)) || emptyFigures();

//     // One bucket per real calendar day of the month.
//     const daysInMonth = new Date(Date.UTC(m.year, m.month, 0)).getUTCDate();
//     const pad = (n: number) => String(n).padStart(2, "0");
//     const dayKeyUtc = (d: Date) => new Date(d).toISOString().slice(0, 10);
//     const dayKeyLocal = (d: Date) =>
//       new Date(new Date(d).getTime() - tz * 60_000).toISOString().slice(0, 10);

//     const todayKey = dayKeyLocal(new Date());
//     const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
//     interface Day {
//       date: string;
//       day: number;
//       weekday: string;
//       isFuture: boolean;
//       isToday: boolean;
//       openingBalance: number;
//       purchases: any[];
//       payments: any[];
//       arrears: any[];
//       purchaseTotal: number;
//       paymentTotal: number;
//       arrearsTotal: number;
//       advanceUsedTotal: number;
//       advanceDepositTotal: number;
//       closingBalance: number;
//       closingArrears: number;
//       closingAdvance: number;
//       hasActivity: boolean;
//     }
//     const days = new Map<string, Day>();
//     for (let d = 1; d <= daysInMonth; d++) {
//       const key = `${m.year}-${pad(m.month)}-${pad(d)}`;
//       days.set(key, {
//         date: key,
//         day: d,
//         weekday:
//           WEEKDAYS[new Date(Date.UTC(m.year, m.month - 1, d)).getUTCDay()],
//         isFuture: key > todayKey,
//         isToday: key === todayKey,
//         openingBalance: 0,
//         purchases: [],
//         payments: [],
//         arrears: [],
//         purchaseTotal: 0,
//         paymentTotal: 0,
//         arrearsTotal: 0,
//         advanceUsedTotal: 0,
//         advanceDepositTotal: 0,
//         closingBalance: 0,
//         closingArrears: 0,
//         closingAdvance: 0,
//         hasActivity: false,
//       });
//     }

//     for (const x of bills as any[]) {
//       const day = days.get(dayKeyUtc(x.date));
//       if (!day) continue;
//       const own = round2(
//         (Number(x.grandTotal) || 0) -
//           (Number(x.previousArrears) || 0) +
//           (Number(x.advanceCredit) || 0) +
//           (Number(x.advanceUsed) || 0),
//       );
//       day.purchases.push({
//         billId: String(x._id),
//         displayId: x.displayId,
//         biltiNumber: x.biltiNumber || "",
//         amount: own,
//         advanceUsed: round2(Number(x.advanceUsed) || 0),
//         billTotal: round2(Number(x.grandTotal) || 0),
//         items: (x.items || []).map((i: any) => ({
//           productName: i.productName || "",
//           type: i.type || "",
//           qtyPerPacket: i.qtyPerPacket || "",
//           packets: Number(i.packets) || 0,
//           totalQty: Number(i.totalQty) || 0,
//           unitPrice: Number(i.unitPrice) || 0,
//           total: round2(Number(i.total) || 0),
//         })),
//       });
//       day.purchaseTotal += own;
//       day.advanceUsedTotal += Number(x.advanceUsed) || 0;
//     }
//     for (const x of payments as any[]) {
//       const day = days.get(dayKeyLocal(x.paymentDate));
//       if (!day) continue;
//       const amount = round2(Number(x.receivedAmount) || 0);
//       day.payments.push({
//         id: String(x._id),
//         kind: "payment",
//         billRef: x.billId?.displayId || null,
//         method: x.method || "",
//         amount,
//         remarks: x.remarks || "",
//       });
//       day.paymentTotal += amount;
//     }
//     for (const x of advances as any[]) {
//       const day = days.get(dayKeyLocal(x.date));
//       if (!day) continue;
//       const amount = round2(Number(x.amount) || 0);
//       day.payments.push({
//         id: String(x._id),
//         kind: "advance_deposit",
//         billRef: null,
//         method: "Advance deposit",
//         amount,
//         remarks: `Advance ${x.displayId}`,
//       });
//       day.paymentTotal += amount;
//       day.advanceDepositTotal += amount;
//     }
//     for (const x of arrears as any[]) {
//       const day = days.get(dayKeyLocal(x.date));
//       if (!day) continue;
//       const amount = round2(Number(x.amount) || 0);
//       day.arrears.push({
//         id: String(x._id),
//         amount,
//         remarks: x.remarks || `Arrears ${x.displayId}`,
//       });
//       day.arrearsTotal += amount;
//     }

//     // Running balance: starts from the previous month's closing balance.
//     let running = summary.openingBalance;
//     // unused advance deposits, carried day to day (deposit in, advance used on bills out)
//     let deposits = summary.advanceOpening;
//     const list = [...days.values()].map((d) => {
//       d.purchaseTotal = round2(d.purchaseTotal);
//       d.paymentTotal = round2(d.paymentTotal);
//       d.arrearsTotal = round2(d.arrearsTotal);
//       d.advanceUsedTotal = round2(d.advanceUsedTotal);
//       d.advanceDepositTotal = round2(d.advanceDepositTotal);
//       d.openingBalance = round2(running);
//       running = round2(
//         running + d.purchaseTotal + d.arrearsTotal - d.paymentTotal,
//       );
//       d.closingBalance = running;
//       deposits = Math.max(
//         0,
//         round2(deposits + d.advanceDepositTotal - d.advanceUsedTotal),
//       );
//       const dues = round2(running + deposits); // deposits were counted as payments above
//       d.closingArrears = round2(Math.max(dues, 0));
//       d.closingAdvance = round2(deposits + Math.max(-dues, 0));
//       d.hasActivity = !!(
//         d.purchases.length ||
//         d.payments.length ||
//         d.arrears.length
//       );
//       return d;
//     });

//     return ok(
//       res,
//       {
//         month: m.key,
//         daysInMonth,
//         customer: {
//           _id: String(customer._id),
//           displayId: customer.displayId,
//           fullName: customer.fullName,
//           city: customer.city,
//           phone: customer.phone,
//         },
//         summary,
//         days: list,
//       },
//       "Daily history fetched.",
//     );
//   },
// );

// export const deleteMonthlyRecord = asyncHandler(
//   async (req: AuthRequest, res: Response) => {
//     const { id } = req.params;
//     if (!mongoose.Types.ObjectId.isValid(id))
//       return fail(res, "Invalid record id.", 400);
//     const record = await MonthlyRecord.findByIdAndDelete(id);
//     if (!record) return fail(res, "Monthly record not found.", 404);
//     await Counter.updateOne(
//       { _id: `${DELETED_PREFIX}${record.monthKey}:${record.customerId}` },
//       { $setOnInsert: { seq: 1 } },
//       { upsert: true },
//     );
//     return ok(
//       res,
//       { id: String(record._id), monthKey: record.monthKey },
//       "Monthly record deleted.",
//     );
//   },
// );

// export const exportMonthlyRecords = asyncHandler(
//   async (req: AuthRequest, res: Response) => {
//     let m: MonthInfo, tz: number;
//     try {
//       tz = readTzOffset(req.query.tzOffset);
//       m = parseMonth(req.query.month ?? currentMonthKey(tz));
//       assertNotFuture(m, tz);
//     } catch (err: any) {
//       return fail(res, err.message, err.status || 400);
//     }
//     await ensureMonthRecords(m, tz);
//     const rows = await loadRows(m, tz);
//     const details = await loadDetails(
//       rows.map((r) => new mongoose.Types.ObjectId(r.customer._id)),
//       boundsFor(m, tz),
//     );

//     const serialUtc = (iso: string) =>
//       Math.floor(new Date(iso).getTime() / 86_400_000) + 25569;
//     const serialLocal = (iso: string) =>
//       Math.floor((new Date(iso).getTime() - tz * 60_000) / 86_400_000) + 25569;
//     const totals = totalsOf(rows);

//     const summary: XlsxSheet = {
//       name: "Summary",
//       columns: [
//         { header: "Customer", width: 28 },
//         { header: "City", width: 16 },
//         { header: "Phone", width: 16 },
//         { header: "Total Purchases", width: 17, type: "number" },
//         { header: "Arrears Added", width: 15, type: "number" },
//         { header: "Total Payments Received", width: 22, type: "number" },
//         { header: "Arrears (Due)", width: 16, type: "number" },
//         { header: "Advance (Credit)", width: 17, type: "number" },
//         { header: "Remaining Balance", width: 18, type: "number" },
//       ],
//       rows: rows.map((r) => [
//         r.customer.fullName,
//         r.customer.city,
//         r.customer.phone,
//         r.figures.purchases,
//         r.figures.arrearsAdded,
//         r.figures.paymentsReceived,
//         r.figures.arrears,
//         r.figures.advance,
//         r.figures.remainingBalance,
//       ]),
//       totalsRow: [
//         "TOTAL",
//         "",
//         "",
//         totals.purchases,
//         totals.arrearsAdded,
//         totals.paymentsReceived,
//         totals.arrears,
//         totals.advance,
//         totals.remainingBalance,
//       ],
//     };

//     const purchaseRows: (string | number | null)[][] = [];
//     const paymentRows: (string | number | null)[][] = [];
//     const arrearsRows: (string | number | null)[][] = [];
//     let pTotal = 0,
//       rTotal = 0,
//       aTotal = 0;
//     for (const r of rows) {
//       const d = details.get(r.customer._id);
//       if (!d) continue;
//       for (const p of d.purchases) {
//         purchaseRows.push([
//           r.customer.fullName,
//           serialUtc(p.date),
//           p.displayId,
//           p.biltiNumber,
//           p.billAmount,
//           p.billTotal,
//         ]);
//         pTotal += p.billAmount;
//       }
//       for (const p of d.payments) {
//         paymentRows.push([
//           r.customer.fullName,
//           serialLocal(p.date),
//           p.kind === "advance_deposit" ? "Advance deposit" : "Payment",
//           p.billRef || "",
//           p.method,
//           p.amount,
//           p.remarks,
//         ]);
//         rTotal += p.amount;
//       }
//       for (const a of d.arrears) {
//         arrearsRows.push([
//           r.customer.fullName,
//           serialLocal(a.date),
//           a.amount,
//           a.remarks,
//         ]);
//         aTotal += a.amount;
//       }
//     }

//     const sheets: XlsxSheet[] = [
//       summary,
//       {
//         name: "Purchases",
//         columns: [
//           { header: "Customer", width: 28 },
//           { header: "Purchase Date", width: 15, type: "date" },
//           { header: "Bill No.", width: 14 },
//           { header: "Bilti No.", width: 14 },
//           { header: "Bill Amount", width: 15, type: "number" },
//           {
//             header: "Bill Total (incl. previous balance)",
//             width: 30,
//             type: "number",
//           },
//         ],
//         rows: purchaseRows,
//         totalsRow: ["TOTAL", "", "", "", round2(pTotal), ""],
//       },
//       {
//         name: "Payments Received",
//         columns: [
//           { header: "Customer", width: 28 },
//           { header: "Payment Date", width: 15, type: "date" },
//           { header: "Type", width: 16 },
//           { header: "Bill No.", width: 14 },
//           { header: "Method", width: 16 },
//           { header: "Amount Received", width: 17, type: "number" },
//           { header: "Remarks", width: 32 },
//         ],
//         rows: paymentRows,
//         totalsRow: ["TOTAL", "", "", "", "", round2(rTotal), ""],
//       },
//     ];
//     if (arrearsRows.length) {
//       sheets.push({
//         name: "Arrears Added",
//         columns: [
//           { header: "Customer", width: 28 },
//           { header: "Date", width: 15, type: "date" },
//           { header: "Amount", width: 15, type: "number" },
//           { header: "Remarks", width: 32 },
//         ],
//         rows: arrearsRows,
//         totalsRow: ["TOTAL", "", round2(aTotal), ""],
//       });
//     }

//     const file = buildXlsx(sheets);
//     res.setHeader(
//       "Content-Type",
//       "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
//     );
//     res.setHeader(
//       "Content-Disposition",
//       `attachment; filename="Monthly_Customer_Report_${m.key}.xlsx"`,
//     );
//     res.setHeader("Content-Length", String(file.length));
//     res.setHeader("Access-Control-Expose-Headers", "Content-Disposition");
//     return res.status(200).send(file);
//   },
// );
import { Response } from "express";
import mongoose from "mongoose";
import Bill from "../models/Bill";
import Customer from "../models/Customer";
import Payment from "../models/Payment";
import Advance from "../models/Advance";
import Arrears from "../models/Arrears";
import Counter from "../models/Counter";
import MonthlyRecord from "../models/MonthlyRecord";
import { asyncHandler } from "../utils/asyncHandler";
import { ok, fail } from "../utils/apiResponse";
import { AuthRequest } from "../types";
import { buildXlsx, XlsxSheet } from "../utils/xlsxWriter";
import {
  CustomerTimeline,
  BillRec,
  purchaseAmount,
} from "../utils/customerTimeline";
import {
  customerOutstanding,
  customerAdvanceBalance,
  splitNetBalance,
} from "./bill.controller";

/*  purchases       = each bill's OWN amount (grandTotal - carried balance)
 *  payments        = payments in the month + advance deposits
 *  opening         = PREVIOUS MONTH'S CLOSING BALANCE, derived from every
 *                    transaction dated before the 1st of the selected month
 *                    (never displayed in the Monthly Record table)
 *  remaining       = opening + purchases + arrears added - payments
 *                  = this month's closing balance, which is automatically the
 *                    next month's opening (both months use the same
 *                    boundsFor() cut-off, so nothing is skipped or counted
 *                    twice at the month boundary).
 *  Nothing here writes to bills, payments, advances or arrears. */

const MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;
const DELETED_PREFIX = "monthly-deleted:";
const MAX_MONTHS_BACK = 120;

function httpError(message: string, status = 400): Error {
  return Object.assign(new Error(message), { status });
}
const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

interface MonthInfo {
  key: string;
  year: number;
  month: number;
}

function parseMonth(value: any): MonthInfo {
  const m = MONTH_RE.exec(String(value ?? "").trim());
  if (!m) throw httpError("month must be in YYYY-MM format.");
  return { key: `${m[1]}-${m[2]}`, year: Number(m[1]), month: Number(m[2]) };
}
function readTzOffset(value: any): number {
  if (value === undefined || value === null || value === "") return 0;
  const n = Number(value);
  if (!isFinite(n) || Math.abs(n) > 14 * 60)
    throw httpError("Invalid tzOffset.");
  return n;
}
function currentMonthKey(tz: number): string {
  const local = new Date(Date.now() - tz * 60_000);
  return `${local.getUTCFullYear()}-${String(local.getUTCMonth() + 1).padStart(2, "0")}`;
}
const monthIndex = (m: MonthInfo) => m.year * 12 + (m.month - 1);
const monthKeyFromIndex = (idx: number) =>
  `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, "0")}`;

interface Bounds {
  billStart: Date;
  billEnd: Date;
  payStart: Date;
  payEnd: Date;
}
function boundsFor(m: MonthInfo, tz: number): Bounds {
  const s = Date.UTC(m.year, m.month - 1, 1);
  const e = Date.UTC(m.year, m.month, 1);
  return {
    billStart: new Date(s),
    billEnd: new Date(e),
    payStart: new Date(s + tz * 60_000),
    payEnd: new Date(e + tz * 60_000),
  };
}
function assertNotFuture(m: MonthInfo, tz: number) {
  if (monthIndex(m) > monthIndex(parseMonth(currentMonthKey(tz))))
    throw httpError("That month has not started yet.");
}

/** Creates any missing record so a new month appears automatically. Deleted ones are remembered. */
async function ensureMonthRecords(m: MonthInfo, tz: number): Promise<void> {
  const { billEnd, payEnd } = boundsFor(m, tz);
  const [customers, existing, deleted] = await Promise.all([
    (async () => {
      const [created, billed, paid] = await Promise.all([
        Customer.find({ createdAt: { $lt: payEnd } })
          .select("_id")
          .lean(),
        Bill.distinct("customerId", { date: { $lt: billEnd } }),
        Payment.distinct("customerId", { paymentDate: { $lt: payEnd } }),
      ]);
      const ids = new Set<string>([
        ...created.map((c: any) => String(c._id)),
        ...billed.map(String),
        ...paid.map(String),
      ]);
      return Customer.find({ _id: { $in: [...ids] } })
        .select("_id")
        .lean();
    })(),
    MonthlyRecord.find({ monthKey: m.key }).select("customerId").lean(),
    Counter.find({ _id: { $regex: `^${DELETED_PREFIX}${m.key}:` } })
      .select("_id")
      .lean(),
  ]);
  const have = new Set(existing.map((r: any) => String(r.customerId)));
  const gone = new Set(
    deleted.map((d: any) =>
      String(d._id).slice(`${DELETED_PREFIX}${m.key}:`.length),
    ),
  );
  const missing = customers
    .map((c: any) => String(c._id))
    .filter((id) => !have.has(id) && !gone.has(id));
  if (!missing.length) return;
  try {
    await MonthlyRecord.insertMany(
      missing.map((customerId) => ({ customerId, monthKey: m.key })),
      { ordered: false },
    );
  } catch (err: any) {
    if (err?.code !== 11000 && !err?.writeErrors) throw err;
  }
}

interface Figures {
  openingBalance: number;
  purchases: number;
  arrearsAdded: number;
  paymentsReceived: number;
  remainingBalance: number;
  billCount: number;
  paymentCount: number;
  /** What the customer still OWES at the end of the month (never negative). */
  arrears: number;
  /** What the customer holds IN ADVANCE at the end of the month: unused advance deposits + overpayment credit. */
  advance: number;
  /** Unused advance deposits at the end of the month (part of `advance`). */
  advanceDeposits: number;
  /** Unused advance deposits on the 1st of the month (used by the daily history). */
  advanceOpening: number;
}
const emptyFigures = (): Figures => ({
  openingBalance: 0,
  purchases: 0,
  arrearsAdded: 0,
  paymentsReceived: 0,
  remainingBalance: 0,
  billCount: 0,
  paymentCount: 0,
  arrears: 0,
  advance: 0,
  advanceDeposits: 0,
  advanceOpening: 0,
});

const OWN_AMOUNT_EXPR = {
  $subtract: [
    {
      $add: [
        { $ifNull: ["$grandTotal", 0] },
        { $ifNull: ["$advanceCredit", 0] },
        { $ifNull: ["$advanceUsed", 0] },
      ],
    },
    { $ifNull: ["$previousArrears", 0] },
  ],
};

function replaceStart(node: any, start: Date): any {
  if (node === "__START__") return start;
  if (Array.isArray(node)) return node.map((n) => replaceStart(n, start));
  if (node && typeof node === "object" && !(node instanceof Date)) {
    const o: any = {};
    for (const k of Object.keys(node)) o[k] = replaceStart(node[k], start);
    return o;
  }
  return node;
}

async function computeFigures(
  customerIds: mongoose.Types.ObjectId[],
  b: Bounds,
): Promise<Map<string, Figures>> {
  const match = { customerId: { $in: customerIds } };
  const monthGroup = (dateField: string, amountExpr: any) => ({
    _id: "$customerId",
    opening: {
      $sum: { $cond: [{ $lt: [`$${dateField}`, "__START__"] }, amountExpr, 0] },
    },
    month: {
      $sum: { $cond: [{ $lt: [`$${dateField}`, "__START__"] }, 0, amountExpr] },
    },
    count: { $sum: { $cond: [{ $lt: [`$${dateField}`, "__START__"] }, 0, 1] } },
  });
  const withStart = (stage: any, start: Date) => replaceStart(stage, start);

  const [bills, payments, advances, arrears] = await Promise.all([
    Bill.aggregate([
      { $match: { ...match, date: { $lt: b.billEnd } } },
      {
        $project: {
          customerId: 1,
          date: 1,
          own: OWN_AMOUNT_EXPR,
          used: { $ifNull: ["$advanceUsed", 0] },
        },
      },
      {
        $group: {
          ...withStart(monthGroup("date", "$own"), b.billStart),
          usedOpening: {
            $sum: { $cond: [{ $lt: ["$date", b.billStart] }, "$used", 0] },
          },
          usedMonth: {
            $sum: { $cond: [{ $lt: ["$date", b.billStart] }, 0, "$used"] },
          },
        },
      },
    ]),
    Payment.aggregate([
      { $match: { ...match, paymentDate: { $lt: b.payEnd } } },
      {
        $group: withStart(
          monthGroup("paymentDate", "$receivedAmount"),
          b.payStart,
        ),
      },
    ]),
    Advance.aggregate([
      { $match: { ...match, date: { $lt: b.payEnd } } },
      { $group: withStart(monthGroup("date", "$amount"), b.payStart) },
    ]),
    Arrears.aggregate([
      { $match: { ...match, date: { $lt: b.payEnd } } },
      { $group: withStart(monthGroup("date", "$amount"), b.payStart) },
    ]),
  ]);

  const out = new Map<string, Figures>();
  const get = (id: any) => {
    const k = String(id);
    if (!out.has(k)) out.set(k, emptyFigures());
    return out.get(k)!;
  };
  const opening = new Map<string, number>();
  const addOpening = (id: any, v: number) =>
    opening.set(String(id), (opening.get(String(id)) || 0) + v);
  // advance deposits received / advance used up on bills, split at the 1st of the month
  const depOpen = new Map<string, number>();
  const depMonth = new Map<string, number>();
  const usedOpen = new Map<string, number>();
  const usedMonth = new Map<string, number>();

  for (const r of bills) {
    const f = get(r._id);
    f.purchases += r.month;
    f.billCount += r.count;
    addOpening(r._id, r.opening);
    usedOpen.set(String(r._id), Number(r.usedOpening) || 0);
    usedMonth.set(String(r._id), Number(r.usedMonth) || 0);
  }
  for (const r of payments) {
    const f = get(r._id);
    f.paymentsReceived += r.month;
    f.paymentCount += r.count;
    addOpening(r._id, -r.opening);
  }
  for (const r of advances) {
    const f = get(r._id);
    f.paymentsReceived += r.month;
    f.paymentCount += r.count;
    addOpening(r._id, -r.opening);
    depOpen.set(String(r._id), Number(r.opening) || 0);
    depMonth.set(String(r._id), Number(r.month) || 0);
  }
  for (const r of arrears) {
    const f = get(r._id);
    f.arrearsAdded += r.month;
    addOpening(r._id, r.opening);
  }

  for (const id of customerIds) {
    const f = get(id);
    f.openingBalance = round2(opening.get(String(id)) || 0);
    f.purchases = round2(f.purchases);
    f.arrearsAdded = round2(f.arrearsAdded);
    f.paymentsReceived = round2(f.paymentsReceived);
    f.remainingBalance = round2(
      f.openingBalance + f.purchases + f.arrearsAdded - f.paymentsReceived,
    );

    /* Arrears and Advance, separately, from the real records.
     *   unused deposits  = advance deposits received - advance already used on bills
     *   open dues        = remaining balance + unused deposits
     *                      (deposits are counted as payments above, so they are added back)
     *   Arrears          = open dues when positive
     *   Advance          = unused deposits + overpayment credit (open dues when negative)
     * Always:  Arrears - Advance = Remaining Balance. */
    const k = String(id);
    const depToEnd = (depOpen.get(k) || 0) + (depMonth.get(k) || 0);
    const usedToEnd = (usedOpen.get(k) || 0) + (usedMonth.get(k) || 0);
    const unusedEnd = Math.max(0, round2(depToEnd - usedToEnd));
    const dues = round2(f.remainingBalance + unusedEnd);
    f.advanceDeposits = unusedEnd;
    f.advanceOpening = Math.max(
      0,
      round2((depOpen.get(k) || 0) - (usedOpen.get(k) || 0)),
    );
    f.arrears = round2(Math.max(dues, 0));
    f.advance = round2(unusedEnd + Math.max(-dues, 0));
  }
  return out;
}

interface Row {
  recordId: string;
  customer: {
    _id: string;
    displayId: string;
    fullName: string;
    city: string;
    phone: string;
  };
  figures: Figures;
}

async function loadRows(m: MonthInfo, tz: number): Promise<Row[]> {
  const records = await MonthlyRecord.find({ monthKey: m.key })
    .populate("customerId", "displayId fullName city phone")
    .lean();
  const live = records.filter((r: any) => r.customerId && r.customerId._id);
  const figures = await computeFigures(
    live.map((r: any) => r.customerId._id),
    boundsFor(m, tz),
  );
  return live
    .map((r: any) => ({
      recordId: String(r._id),
      customer: {
        _id: String(r.customerId._id),
        displayId: r.customerId.displayId,
        fullName: r.customerId.fullName,
        city: r.customerId.city,
        phone: r.customerId.phone,
      },
      figures: figures.get(String(r.customerId._id)) || emptyFigures(),
    }))
    .sort((a, b) => a.customer.fullName.localeCompare(b.customer.fullName));
}

function totalsOf(rows: Row[]) {
  const t = {
    customers: rows.length,
    openingBalance: 0,
    purchases: 0,
    arrearsAdded: 0,
    paymentsReceived: 0,
    remainingBalance: 0,
    arrears: 0,
    advance: 0,
  };
  for (const r of rows) {
    t.openingBalance += r.figures.openingBalance;
    t.purchases += r.figures.purchases;
    t.arrearsAdded += r.figures.arrearsAdded;
    t.paymentsReceived += r.figures.paymentsReceived;
    t.remainingBalance += r.figures.remainingBalance;
    t.arrears += r.figures.arrears;
    t.advance += r.figures.advance;
  }
  return {
    customers: t.customers,
    openingBalance: round2(t.openingBalance),
    purchases: round2(t.purchases),
    arrearsAdded: round2(t.arrearsAdded),
    paymentsReceived: round2(t.paymentsReceived),
    remainingBalance: round2(t.remainingBalance),
    arrears: round2(t.arrears),
    advance: round2(t.advance),
  };
}

interface Detail {
  purchases: {
    billId: string;
    displayId: string;
    biltiNumber: string;
    date: string;
    billAmount: number;
    billTotal: number;
  }[];
  payments: {
    id: string;
    kind: "payment" | "advance_deposit";
    date: string;
    billRef: string | null;
    method: string;
    amount: number;
    remarks: string;
  }[];
  arrears: { id: string; date: string; amount: number; remarks: string }[];
}

async function loadDetails(
  customerIds: mongoose.Types.ObjectId[],
  b: Bounds,
): Promise<Map<string, Detail>> {
  const match = { customerId: { $in: customerIds } };
  const [bills, payments, advances, arrears] = await Promise.all([
    Bill.find({ ...match, date: { $gte: b.billStart, $lt: b.billEnd } })
      .select(
        "displayId biltiNumber date customerId grandTotal previousArrears advanceCredit advanceUsed",
      )
      .sort({ date: 1, createdAt: 1 })
      .lean(),
    Payment.find({ ...match, paymentDate: { $gte: b.payStart, $lt: b.payEnd } })
      .populate("billId", "displayId")
      .sort({ paymentDate: 1, _id: 1 })
      .lean(),
    Advance.find({ ...match, date: { $gte: b.payStart, $lt: b.payEnd } })
      .sort({ date: 1 })
      .lean(),
    Arrears.find({ ...match, date: { $gte: b.payStart, $lt: b.payEnd } })
      .sort({ date: 1 })
      .lean(),
  ]);

  const out = new Map<string, Detail>();
  const get = (id: any) => {
    const k = String(id);
    if (!out.has(k)) out.set(k, { purchases: [], payments: [], arrears: [] });
    return out.get(k)!;
  };

  for (const x of bills as any[]) {
    get(x.customerId).purchases.push({
      billId: String(x._id),
      displayId: x.displayId,
      biltiNumber: x.biltiNumber || "",
      date: new Date(x.date).toISOString(),
      billAmount: round2(
        (Number(x.grandTotal) || 0) -
          (Number(x.previousArrears) || 0) +
          (Number(x.advanceCredit) || 0) +
          (Number(x.advanceUsed) || 0),
      ),
      billTotal: round2(Number(x.grandTotal) || 0),
    });
  }
  for (const x of payments as any[]) {
    get(x.customerId).payments.push({
      id: String(x._id),
      kind: "payment",
      date: new Date(x.paymentDate).toISOString(),
      billRef: x.billId?.displayId || null,
      method: x.method || "",
      amount: round2(Number(x.receivedAmount) || 0),
      remarks: x.remarks || "",
    });
  }
  for (const x of advances as any[]) {
    get(x.customerId).payments.push({
      id: String(x._id),
      kind: "advance_deposit",
      date: new Date(x.date).toISOString(),
      billRef: null,
      method: "Advance deposit",
      amount: round2(Number(x.amount) || 0),
      remarks: `Advance ${x.displayId}`,
    });
  }
  for (const x of arrears as any[]) {
    get(x.customerId).arrears.push({
      id: String(x._id),
      date: new Date(x.date).toISOString(),
      amount: round2(Number(x.amount) || 0),
      remarks: x.remarks || `Arrears ${x.displayId}`,
    });
  }
  for (const d of out.values())
    d.payments.sort(
      (a, c) => new Date(a.date).getTime() - new Date(c.date).getTime(),
    );
  return out;
}

/* ------------------------------- handlers -------------------------------- */

export const listMonths = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    let tz: number;
    try {
      tz = readTzOffset(req.query.tzOffset);
    } catch (err: any) {
      return fail(res, err.message, err.status || 400);
    }
    const cur = parseMonth(currentMonthKey(tz));
    const [firstBill, firstPayment, firstRecord] = await Promise.all([
      Bill.findOne().sort({ date: 1 }).select("date").lean(),
      Payment.findOne().sort({ paymentDate: 1 }).select("paymentDate").lean(),
      MonthlyRecord.findOne().sort({ monthKey: 1 }).select("monthKey").lean(),
    ]);
    let earliest = monthIndex(cur);
    const consider = (d?: Date | null) => {
      if (!d) return;
      const t = new Date(d);
      if (isNaN(t.getTime())) return;
      earliest = Math.min(earliest, t.getUTCFullYear() * 12 + t.getUTCMonth());
    };
    consider((firstBill as any)?.date);
    consider((firstPayment as any)?.paymentDate);
    if ((firstRecord as any)?.monthKey)
      earliest = Math.min(
        earliest,
        monthIndex(parseMonth((firstRecord as any).monthKey)),
      );
    earliest = Math.max(earliest, monthIndex(cur) - MAX_MONTHS_BACK);
    const months: { key: string }[] = [];
    for (let i = monthIndex(cur); i >= earliest; i--)
      months.push({ key: monthKeyFromIndex(i) });
    return ok(res, { currentMonth: cur.key, months }, "Months fetched.");
  },
);

export const listMonthlyRecords = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    let m: MonthInfo, tz: number;
    try {
      tz = readTzOffset(req.query.tzOffset);
      m = parseMonth(req.query.month ?? currentMonthKey(tz));
      assertNotFuture(m, tz);
    } catch (err: any) {
      return fail(res, err.message, err.status || 400);
    }
    await ensureMonthRecords(m, tz);
    const rows = await loadRows(m, tz);
    return ok(
      res,
      { month: m.key, rows, totals: totalsOf(rows) },
      "Monthly records fetched.",
    );
  },
);

export const getMonthlyRecord = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id))
      return fail(res, "Invalid record id.", 400);
    let tz: number;
    try {
      tz = readTzOffset(req.query.tzOffset);
    } catch (err: any) {
      return fail(res, err.message, err.status || 400);
    }
    const record: any = await MonthlyRecord.findById(id)
      .populate("customerId", "displayId fullName city phone")
      .lean();
    if (!record || !record.customerId)
      return fail(res, "Monthly record not found.", 404);
    const m = parseMonth(record.monthKey);
    const b = boundsFor(m, tz);
    const customerId = record.customerId._id as mongoose.Types.ObjectId;
    const [figures, details] = await Promise.all([
      computeFigures([customerId], b),
      loadDetails([customerId], b),
    ]);
    const f = figures.get(String(customerId)) || emptyFigures();
    const d = details.get(String(customerId)) || {
      purchases: [],
      payments: [],
      arrears: [],
    };
    return ok(
      res,
      {
        recordId: String(record._id),
        month: m.key,
        customer: {
          _id: String(customerId),
          displayId: record.customerId.displayId,
          fullName: record.customerId.fullName,
          city: record.customerId.city,
          phone: record.customerId.phone,
        },
        summary: f,
        purchases: d.purchases,
        payments: d.payments,
        arrears: d.arrears,
      },
      "Monthly record fetched.",
    );
  },
);

/**
 * GET /monthly-records/daily?customerId=…&month=YYYY-MM&tzOffset=…
 *
 * Day-by-day history of one customer for one calendar month (every day of the
 * month, 28-31 according to the real calendar). Everything is read from the
 * existing bills, payments, advance deposits and arrears entries - nothing is
 * created or changed.
 *
 *  - Purchase Amount  = what the bill itself charges: goods - discount + delivery
 *                       + rent + extra (the customer's old balance is NOT a purchase).
 *  - Payment Received = payments recorded that day (plus an advance deposit).
 *  - Arrears          = the customer's real outstanding balance at the end of that
 *                       day after the payments received, following the bill chain
 *                       (the newest bill carries the earlier balance). On the day
 *                       of the last bill this is that bill's remaining balance.
 *  - Advance          = unused advance deposits + overpayment credit.
 * See utils/customerTimeline.ts for the rules.
 * Bills are placed on their bill date; payments, deposits and manual arrears on
 * the (client-time-zone) day they were recorded.
 */
export const getDailyHistory = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const customerIdRaw = String(req.query.customerId || "");
    if (!mongoose.Types.ObjectId.isValid(customerIdRaw))
      return fail(res, "A valid customerId is required.", 400);
    let m: MonthInfo, tz: number;
    try {
      tz = readTzOffset(req.query.tzOffset);
      m = parseMonth(req.query.month ?? currentMonthKey(tz));
      assertNotFuture(m, tz);
    } catch (err: any) {
      return fail(res, err.message, err.status || 400);
    }
    const customer: any = await Customer.findById(customerIdRaw)
      .select("displayId fullName city phone")
      .lean();
    if (!customer) return fail(res, "Customer not found.", 404);

    const customerId = new mongoose.Types.ObjectId(customerIdRaw);
    const match = { customerId };

    // The customer's whole history is needed to know the balance on any given day.
    const [bills, payments, advances, arrears, liveNet, liveAdvance] =
      await Promise.all([
        Bill.find(match)
          .select(
            "displayId biltiNumber date createdAt items subtotal discount deliveryCharges rentCharges extraCharges previousArrears advanceCredit advanceUsed grandTotal receivedAmount remainingBalance paymentMethod absorbedIntoBillId",
          )
          .sort({ date: 1, createdAt: 1 })
          .lean(),
        Payment.find(match)
          .populate("billId", "displayId")
          .sort({ paymentDate: 1, _id: 1 })
          .lean(),
        Advance.find(match).sort({ date: 1 }).lean(),
        Arrears.find(match).sort({ date: 1 }).lean(),
        customerOutstanding(customerIdRaw),
        customerAdvanceBalance(customerIdRaw),
      ]);

    const pad = (n: number) => String(n).padStart(2, "0");
    const dayKeyUtc = (d: Date) => new Date(d).toISOString().slice(0, 10);
    const dayKeyLocal = (d: Date) =>
      new Date(new Date(d).getTime() - tz * 60_000).toISOString().slice(0, 10);

    const billRecs: BillRec[] = (bills as any[]).map((x) => ({
      id: String(x._id),
      dayKey: dayKeyUtc(x.date),
      createdAt: x.createdAt || null,
      subtotal: x.subtotal,
      discount: x.discount,
      deliveryCharges: x.deliveryCharges,
      rentCharges: x.rentCharges,
      extraCharges: x.extraCharges,
      previousArrears: x.previousArrears,
      advanceCredit: x.advanceCredit,
      advanceUsed: x.advanceUsed,
      grandTotal: x.grandTotal,
      receivedAmount: x.receivedAmount,
      absorbedIntoBillId: x.absorbedIntoBillId
        ? String(x.absorbedIntoBillId)
        : null,
    }));
    const billById = new Map(billRecs.map((b) => [b.id, b]));
    const timeline = new CustomerTimeline(
      billRecs,
      (payments as any[]).map((x) => ({
        billId: String(x.billId?._id || x.billId),
        amount: Number(x.receivedAmount) || 0,
        dayKey: dayKeyLocal(x.paymentDate),
      })),
      (advances as any[]).map((x) => ({
        amount: Number(x.amount) || 0,
        dayKey: dayKeyLocal(x.date),
      })),
      (arrears as any[]).map((x) => ({
        amount: Number(x.amount) || 0,
        dayKey: dayKeyLocal(x.date),
        createdAt: x.createdAt || null,
      })),
    );

    // One bucket per real calendar day of the month.
    const daysInMonth = new Date(Date.UTC(m.year, m.month, 0)).getUTCDate();
    const todayKey = dayKeyLocal(new Date());
    const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    interface Day {
      date: string;
      day: number;
      weekday: string;
      isFuture: boolean;
      isToday: boolean;
      openingBalance: number;
      purchases: any[];
      payments: any[];
      arrears: any[];
      purchaseTotal: number;
      paymentTotal: number;
      arrearsTotal: number;
      advanceUsedTotal: number;
      advanceDepositTotal: number;
      closingBalance: number;
      closingArrears: number;
      closingAdvance: number;
      hasActivity: boolean;
    }
    const days = new Map<string, Day>();
    for (let d = 1; d <= daysInMonth; d++) {
      const key = `${m.year}-${pad(m.month)}-${pad(d)}`;
      days.set(key, {
        date: key,
        day: d,
        weekday:
          WEEKDAYS[new Date(Date.UTC(m.year, m.month - 1, d)).getUTCDay()],
        isFuture: key > todayKey,
        isToday: key === todayKey,
        openingBalance: 0,
        purchases: [],
        payments: [],
        arrears: [],
        purchaseTotal: 0,
        paymentTotal: 0,
        arrearsTotal: 0,
        advanceUsedTotal: 0,
        advanceDepositTotal: 0,
        closingBalance: 0,
        closingArrears: 0,
        closingAdvance: 0,
        hasActivity: false,
      });
    }

    for (const x of bills as any[]) {
      const rec = billById.get(String(x._id))!;
      const day = days.get(rec.dayKey);
      if (!day) continue;
      const amount = purchaseAmount(rec);
      day.purchases.push({
        billId: rec.id,
        displayId: x.displayId,
        biltiNumber: x.biltiNumber || "",
        amount,
        advanceUsed: round2(Number(x.advanceUsed) || 0),
        billTotal: round2(Number(x.grandTotal) || 0),
        previousBalance: round2(
          (Number(x.previousArrears) || 0) - (Number(x.advanceCredit) || 0),
        ),
        received: round2(Number(x.receivedAmount) || 0),
        items: (x.items || []).map((i: any) => ({
          productName: i.productName || "",
          type: i.type || "",
          qtyPerPacket: i.qtyPerPacket || "",
          packets: Number(i.packets) || 0,
          totalQty: Number(i.totalQty) || 0,
          unitPrice: Number(i.unitPrice) || 0,
          total: round2(Number(i.total) || 0),
        })),
      });
      day.purchaseTotal += amount;
      day.advanceUsedTotal += Number(x.advanceUsed) || 0;
      // received on the bill itself but missing from the payment rows (older records)
      const gap = timeline.shortfall(rec.id);
      if (gap > 0) {
        day.payments.push({
          id: `bill-${rec.id}`,
          kind: "payment",
          billRef: x.displayId,
          method: x.paymentMethod || "",
          amount: gap,
          remarks: "Received with the bill",
        });
        day.paymentTotal += gap;
      }
    }
    for (const x of payments as any[]) {
      const day = days.get(dayKeyLocal(x.paymentDate));
      if (!day) continue;
      const amount = round2(Number(x.receivedAmount) || 0);
      day.payments.push({
        id: String(x._id),
        kind: "payment",
        billRef: x.billId?.displayId || null,
        method: x.method || "",
        amount,
        remarks: x.remarks || "",
      });
      day.paymentTotal += amount;
    }
    for (const x of advances as any[]) {
      const day = days.get(dayKeyLocal(x.date));
      if (!day) continue;
      const amount = round2(Number(x.amount) || 0);
      day.payments.push({
        id: String(x._id),
        kind: "advance_deposit",
        billRef: null,
        method: "Advance deposit",
        amount,
        remarks: `Advance ${x.displayId}`,
      });
      day.paymentTotal += amount;
      day.advanceDepositTotal += amount;
    }
    for (const x of arrears as any[]) {
      const day = days.get(dayKeyLocal(x.date));
      if (!day) continue;
      const amount = round2(Number(x.amount) || 0);
      day.arrears.push({
        id: String(x._id),
        amount,
        remarks: x.remarks || `Arrears ${x.displayId}`,
      });
      day.arrearsTotal += amount;
    }

    // Balance at the end of every day, from the records themselves.
    const dayBefore = new Date(Date.UTC(m.year, m.month - 1, 0))
      .toISOString()
      .slice(0, 10);
    const before = timeline.stateAt(dayBefore);
    let prev = before;
    const list = [...days.values()].map((d) => {
      d.purchaseTotal = round2(d.purchaseTotal);
      d.paymentTotal = round2(d.paymentTotal);
      d.arrearsTotal = round2(d.arrearsTotal);
      d.advanceUsedTotal = round2(d.advanceUsedTotal);
      d.advanceDepositTotal = round2(d.advanceDepositTotal);
      const state = timeline.stateAt(d.date);
      d.openingBalance = prev.remaining;
      d.closingBalance = state.remaining;
      d.closingArrears = state.arrears;
      d.closingAdvance = state.advance;
      d.hasActivity = !!(
        d.purchases.length ||
        d.payments.length ||
        d.arrears.length
      );
      prev = state;
      return d;
    });
    const last = prev;

    const sum = (f: (d: Day) => number) =>
      round2(list.reduce((t, d) => t + f(d), 0));
    const summary = {
      openingBalance: before.remaining,
      purchases: sum((d) => d.purchaseTotal),
      arrearsAdded: sum((d) => d.arrearsTotal),
      paymentsReceived: sum((d) => d.paymentTotal),
      remainingBalance: last.remaining,
      billCount: list.reduce((t, d) => t + d.purchases.length, 0),
      paymentCount: list.reduce((t, d) => t + d.payments.length, 0),
      arrears: last.arrears,
      advance: last.advance,
      advanceDeposits: last.deposits,
      advanceOpening: before.deposits,
    };

    // The customer's newest bill and live balances, so the report can be checked
    // against Billing History and Create Bill.
    const newest: any = (bills as any[])[(bills as any[]).length - 1];
    const live = splitNetBalance(liveNet);
    return ok(
      res,
      {
        month: m.key,
        daysInMonth,
        customer: {
          _id: String(customer._id),
          displayId: customer.displayId,
          fullName: customer.fullName,
          city: customer.city,
          phone: customer.phone,
        },
        summary,
        lastBill: newest
          ? {
              displayId: newest.displayId,
              date: dayKeyUtc(newest.date),
              purchaseAmount: purchaseAmount(billById.get(String(newest._id))!),
              grandTotal: round2(Number(newest.grandTotal) || 0),
              receivedAmount: round2(Number(newest.receivedAmount) || 0),
              remainingBalance: round2(Number(newest.remainingBalance) || 0),
            }
          : null,
        current: {
          arrears: round2(live.previousArrears),
          advance: round2(live.advanceCredit + liveAdvance),
        },
        days: list,
      },
      "Daily history fetched.",
    );
  },
);

export const deleteMonthlyRecord = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id))
      return fail(res, "Invalid record id.", 400);
    const record = await MonthlyRecord.findByIdAndDelete(id);
    if (!record) return fail(res, "Monthly record not found.", 404);
    await Counter.updateOne(
      { _id: `${DELETED_PREFIX}${record.monthKey}:${record.customerId}` },
      { $setOnInsert: { seq: 1 } },
      { upsert: true },
    );
    return ok(
      res,
      { id: String(record._id), monthKey: record.monthKey },
      "Monthly record deleted.",
    );
  },
);

export const exportMonthlyRecords = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    let m: MonthInfo, tz: number;
    try {
      tz = readTzOffset(req.query.tzOffset);
      m = parseMonth(req.query.month ?? currentMonthKey(tz));
      assertNotFuture(m, tz);
    } catch (err: any) {
      return fail(res, err.message, err.status || 400);
    }
    await ensureMonthRecords(m, tz);
    const rows = await loadRows(m, tz);
    const details = await loadDetails(
      rows.map((r) => new mongoose.Types.ObjectId(r.customer._id)),
      boundsFor(m, tz),
    );

    const serialUtc = (iso: string) =>
      Math.floor(new Date(iso).getTime() / 86_400_000) + 25569;
    const serialLocal = (iso: string) =>
      Math.floor((new Date(iso).getTime() - tz * 60_000) / 86_400_000) + 25569;
    const totals = totalsOf(rows);

    const summary: XlsxSheet = {
      name: "Summary",
      columns: [
        { header: "Customer", width: 28 },
        { header: "City", width: 16 },
        { header: "Phone", width: 16 },
        { header: "Total Purchases", width: 17, type: "number" },
        { header: "Arrears Added", width: 15, type: "number" },
        { header: "Total Payments Received", width: 22, type: "number" },
        { header: "Arrears (Due)", width: 16, type: "number" },
        { header: "Advance (Credit)", width: 17, type: "number" },
        { header: "Remaining Balance", width: 18, type: "number" },
      ],
      rows: rows.map((r) => [
        r.customer.fullName,
        r.customer.city,
        r.customer.phone,
        r.figures.purchases,
        r.figures.arrearsAdded,
        r.figures.paymentsReceived,
        r.figures.arrears,
        r.figures.advance,
        r.figures.remainingBalance,
      ]),
      totalsRow: [
        "TOTAL",
        "",
        "",
        totals.purchases,
        totals.arrearsAdded,
        totals.paymentsReceived,
        totals.arrears,
        totals.advance,
        totals.remainingBalance,
      ],
    };

    const purchaseRows: (string | number | null)[][] = [];
    const paymentRows: (string | number | null)[][] = [];
    const arrearsRows: (string | number | null)[][] = [];
    let pTotal = 0,
      rTotal = 0,
      aTotal = 0;
    for (const r of rows) {
      const d = details.get(r.customer._id);
      if (!d) continue;
      for (const p of d.purchases) {
        purchaseRows.push([
          r.customer.fullName,
          serialUtc(p.date),
          p.displayId,
          p.biltiNumber,
          p.billAmount,
          p.billTotal,
        ]);
        pTotal += p.billAmount;
      }
      for (const p of d.payments) {
        paymentRows.push([
          r.customer.fullName,
          serialLocal(p.date),
          p.kind === "advance_deposit" ? "Advance deposit" : "Payment",
          p.billRef || "",
          p.method,
          p.amount,
          p.remarks,
        ]);
        rTotal += p.amount;
      }
      for (const a of d.arrears) {
        arrearsRows.push([
          r.customer.fullName,
          serialLocal(a.date),
          a.amount,
          a.remarks,
        ]);
        aTotal += a.amount;
      }
    }

    const sheets: XlsxSheet[] = [
      summary,
      {
        name: "Purchases",
        columns: [
          { header: "Customer", width: 28 },
          { header: "Purchase Date", width: 15, type: "date" },
          { header: "Bill No.", width: 14 },
          { header: "Bilti No.", width: 14 },
          { header: "Bill Amount", width: 15, type: "number" },
          {
            header: "Bill Total (incl. previous balance)",
            width: 30,
            type: "number",
          },
        ],
        rows: purchaseRows,
        totalsRow: ["TOTAL", "", "", "", round2(pTotal), ""],
      },
      {
        name: "Payments Received",
        columns: [
          { header: "Customer", width: 28 },
          { header: "Payment Date", width: 15, type: "date" },
          { header: "Type", width: 16 },
          { header: "Bill No.", width: 14 },
          { header: "Method", width: 16 },
          { header: "Amount Received", width: 17, type: "number" },
          { header: "Remarks", width: 32 },
        ],
        rows: paymentRows,
        totalsRow: ["TOTAL", "", "", "", "", round2(rTotal), ""],
      },
    ];
    if (arrearsRows.length) {
      sheets.push({
        name: "Arrears Added",
        columns: [
          { header: "Customer", width: 28 },
          { header: "Date", width: 15, type: "date" },
          { header: "Amount", width: 15, type: "number" },
          { header: "Remarks", width: 32 },
        ],
        rows: arrearsRows,
        totalsRow: ["TOTAL", "", round2(aTotal), ""],
      });
    }

    const file = buildXlsx(sheets);
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="Monthly_Customer_Report_${m.key}.xlsx"`,
    );
    res.setHeader("Content-Length", String(file.length));
    res.setHeader("Access-Control-Expose-Headers", "Content-Disposition");
    return res.status(200).send(file);
  },
);
