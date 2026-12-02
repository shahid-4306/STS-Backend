// import { Response } from "express";
// import Customer from "../models/Customer";
// import Bill from "../models/Bill";
// import { asyncHandler } from "../utils/asyncHandler";
// import { ok, created, fail } from "../utils/apiResponse";
// import { AuthRequest } from "../types";

// async function outstandingFor(customerId: string): Promise<number> {
//   // Bills carried forward into a newer bill are already inside that bill's balance.
//   const bills = await Bill.find({
//     customerId,
//     absorbedIntoBillId: null,
//   }).select("remainingBalance");
//   return bills.reduce((s, b) => s + Number(b.remainingBalance || 0), 0);
// }

// export const listCustomers = asyncHandler(
//   async (req: AuthRequest, res: Response) => {
//     const { q } = req.query;
//     const filter: any = {};
//     if (q) {
//       const regex = new RegExp(String(q), "i");
//       filter.$or = [{ fullName: regex }, { city: regex }, { phone: regex }];
//     }
//     const customers = await Customer.find(filter)
//       .sort({ createdAt: -1 })
//       .lean();
//     const withOutstanding = await Promise.all(
//       customers.map(async (c: any) => ({
//         ...c,
//         outstanding: await outstandingFor(c._id),
//       })),
//     );
//     return ok(res, withOutstanding, "Customers fetched.");
//   },
// );

// export const getCustomer = asyncHandler(
//   async (req: AuthRequest, res: Response) => {
//     const customer = await Customer.findById(req.params.id).lean();
//     if (!customer) return fail(res, "Customer not found.", 404);
//     const outstanding = await outstandingFor(req.params.id);
//     return ok(res, { ...customer, outstanding }, "Customer fetched.");
//   },
// );

// export const createCustomer = asyncHandler(
//   async (req: AuthRequest, res: Response) => {
//     const { fullName, city, phone } = req.body;
//     if (!fullName || !city || !phone) {
//       return fail(res, "fullName, city and phone are required.", 400);
//     }
//     const customer = await Customer.create({ fullName, city, phone });
//     return created(res, customer, "Customer added.");
//   },
// );

// export const updateCustomer = asyncHandler(
//   async (req: AuthRequest, res: Response) => {
//     const { fullName, city, phone } = req.body;
//     const customer = await Customer.findById(req.params.id);
//     if (!customer) return fail(res, "Customer not found.", 404);

//     if (fullName !== undefined) customer.fullName = fullName;
//     if (city !== undefined) customer.city = city;
//     if (phone !== undefined) customer.phone = phone;
//     await customer.save();
//     return ok(res, customer, "Customer updated.");
//   },
// );

// export const deleteCustomer = asyncHandler(
//   async (req: AuthRequest, res: Response) => {
//     const customer = await Customer.findByIdAndDelete(req.params.id);
//     if (!customer) return fail(res, "Customer not found.", 404);
//     return ok(res, null, "Customer deleted.");
//   },
// );

import { Response } from "express";
import mongoose from "mongoose";
import Customer from "../models/Customer";
import Bill from "../models/Bill";
import { asyncHandler } from "../utils/asyncHandler";
import { ok, created, fail } from "../utils/apiResponse";
import { AuthRequest } from "../types";

/** Escapes user input so it is matched literally (no regex injection / crashes on "(" or "+"). */
function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Outstanding balance per customer, computed with ONE aggregation instead of
 * one query per customer (the old code ran N+1 queries, which made every
 * customer dropdown slow once the customer list grew).
 * Bills carried forward into a newer bill are already inside that bill's
 * balance, so they are skipped (same rule as before).
 */
async function outstandingByCustomer(
  customerId?: string,
): Promise<Map<string, number>> {
  const match: any = { absorbedIntoBillId: null };
  if (customerId) match.customerId = new mongoose.Types.ObjectId(customerId);
  const rows = await Bill.aggregate([
    { $match: match },
    {
      $group: {
        _id: "$customerId",
        outstanding: { $sum: { $ifNull: ["$remainingBalance", 0] } },
      },
    },
  ]);
  const map = new Map<string, number>();
  for (const r of rows) map.set(String(r._id), Number(r.outstanding) || 0);
  return map;
}

export const listCustomers = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const filter: any = {};
    if (q) {
      // Every word must match somewhere (name, city, phone or customer id), so
      // "ali lahore" finds "Ali Traders — Lahore".
      const terms = q.split(/\s+/).filter(Boolean).slice(0, 6);
      filter.$and = terms.map((t) => {
        const regex = new RegExp(escapeRegex(t), "i");
        return {
          $or: [
            { fullName: regex },
            { city: regex },
            { phone: regex },
            { displayId: regex },
          ],
        };
      });
    }
    const [customers, outstanding] = await Promise.all([
      Customer.find(filter).sort({ createdAt: -1 }).lean(),
      outstandingByCustomer(),
    ]);
    const withOutstanding = customers.map((c: any) => ({
      ...c,
      outstanding: outstanding.get(String(c._id)) || 0,
    }));
    return ok(res, withOutstanding, "Customers fetched.");
  },
);

export const getCustomer = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const customer = await Customer.findById(req.params.id).lean();
    if (!customer) return fail(res, "Customer not found.", 404);
    const outstanding =
      (await outstandingByCustomer(req.params.id)).get(String(req.params.id)) ||
      0;
    return ok(res, { ...customer, outstanding }, "Customer fetched.");
  },
);

export const createCustomer = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const { fullName, city, phone } = req.body;
    if (!fullName || !city || !phone) {
      return fail(res, "fullName, city and phone are required.", 400);
    }
    const customer = await Customer.create({ fullName, city, phone });
    return created(res, customer, "Customer added.");
  },
);

export const updateCustomer = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const { fullName, city, phone } = req.body;
    const customer = await Customer.findById(req.params.id);
    if (!customer) return fail(res, "Customer not found.", 404);

    if (fullName !== undefined) customer.fullName = fullName;
    if (city !== undefined) customer.city = city;
    if (phone !== undefined) customer.phone = phone;
    await customer.save();
    return ok(res, customer, "Customer updated.");
  },
);

export const deleteCustomer = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const customer = await Customer.findByIdAndDelete(req.params.id);
    if (!customer) return fail(res, "Customer not found.", 404);
    return ok(res, null, "Customer deleted.");
  },
);
