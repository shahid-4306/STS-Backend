// import { Response } from "express";
// import Customer from "../models/Customer";
// import Product from "../models/Product";
// import Bill from "../models/Bill";
// import { asyncHandler } from "../utils/asyncHandler";
// import { ok } from "../utils/apiResponse";
// import { AuthRequest } from "../types";

// export const getDashboardSummary = asyncHandler(
//   async (req: AuthRequest, res: Response) => {
//     const [totalCustomers, totalProducts, totalBills, allBills] =
//       await Promise.all([
//         Customer.countDocuments(),
//         Product.countDocuments(),
//         Bill.countDocuments(),
//         Bill.find().select(
//           "grandTotal remainingBalance date absorbedIntoBillId",
//         ),
//       ]);

//     const totalSales = allBills.reduce(
//       (s, b) => s + Number(b.grandTotal || 0),
//       0,
//     );
//     // Bills carried forward into a newer bill are already counted in that bill.
//     const totalOutstanding = allBills
//       .filter((b) => !b.absorbedIntoBillId)
//       .reduce((s, b) => s + Number(b.remainingBalance || 0), 0);

//     const now = new Date();
//     const todayStr = now.toDateString();
//     const todaySales = allBills
//       .filter((b) => new Date(b.date).toDateString() === todayStr)
//       .reduce((s, b) => s + Number(b.grandTotal || 0), 0);

//     const month = now.getMonth();
//     const year = now.getFullYear();
//     const monthlySales = allBills
//       .filter((b) => {
//         const d = new Date(b.date);
//         return d.getMonth() === month && d.getFullYear() === year;
//       })
//       .reduce((s, b) => s + Number(b.grandTotal || 0), 0);

//     const recentBills = await Bill.find()
//       .populate("customerId", "fullName")
//       .sort({ date: -1 })
//       .limit(6);
//     const recentCustomers = await Customer.find()
//       .sort({ createdAt: -1 })
//       .limit(6);

//     return ok(
//       res,
//       {
//         totalCustomers,
//         totalProducts,
//         totalBills,
//         totalSales,
//         totalOutstanding,
//         todaySales,
//         monthlySales,
//         recentBills,
//         recentCustomers,
//       },
//       "Dashboard summary fetched.",
//     );
//   },
// );

import { Response } from "express";
import Customer from "../models/Customer";
import Product from "../models/Product";
import Bill from "../models/Bill";
import { asyncHandler } from "../utils/asyncHandler";
import { ok } from "../utils/apiResponse";
import { AuthRequest } from "../types";

/**
 * Dashboard figures are now computed by MongoDB in ONE aggregation instead of
 * downloading every bill and adding them up in Node. "Today" and "this month"
 * use the server's local calendar, exactly as the previous implementation did.
 */
export const getDashboardSummary = asyncHandler(
  async (req: AuthRequest, res: Response) => {
    const now = new Date();
    const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const dayEnd = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + 1,
    );
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 1);

    const grand = { $ifNull: ["$grandTotal", 0] };
    const inRange = (from: Date, to: Date) => ({
      $and: [{ $gte: ["$date", from] }, { $lt: ["$date", to] }],
    });

    const [
      totalCustomers,
      totalProducts,
      totals,
      recentBills,
      recentCustomers,
    ] = await Promise.all([
      Customer.countDocuments(),
      Product.countDocuments(),
      Bill.aggregate([
        {
          $group: {
            _id: null,
            totalBills: { $sum: 1 },
            totalSales: { $sum: grand },
            // Bills carried forward into a newer bill are already counted in that bill.
            totalOutstanding: {
              $sum: {
                $cond: [
                  { $eq: [{ $ifNull: ["$absorbedIntoBillId", null] }, null] },
                  { $ifNull: ["$remainingBalance", 0] },
                  0,
                ],
              },
            },
            todaySales: {
              $sum: { $cond: [inRange(dayStart, dayEnd), grand, 0] },
            },
            monthlySales: {
              $sum: { $cond: [inRange(monthStart, monthEnd), grand, 0] },
            },
          },
        },
      ]),
      Bill.find()
        .select(
          "displayId customerId date grandTotal receivedAmount remainingBalance",
        )
        .populate("customerId", "fullName")
        .sort({ date: -1 })
        .limit(6)
        .lean(),
      Customer.find().sort({ createdAt: -1 }).limit(6).lean(),
    ]);

    const t = totals[0] || {
      totalBills: 0,
      totalSales: 0,
      totalOutstanding: 0,
      todaySales: 0,
      monthlySales: 0,
    };

    return ok(
      res,
      {
        totalCustomers,
        totalProducts,
        totalBills: t.totalBills,
        totalSales: t.totalSales,
        totalOutstanding: t.totalOutstanding,
        todaySales: t.todaySales,
        monthlySales: t.monthlySales,
        recentBills,
        recentCustomers,
      },
      "Dashboard summary fetched.",
    );
  },
);
