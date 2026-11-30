
import Mobile from "../models/mobile.model.js";
import AppError from "../utils/error.utils.js";
import { getPagination } from "../utils/query.utils.js";

// Get all mobiles: In Stock first, then Sold
export const getAllMobiles = async (req, res, next) => {
  try {
    const { page, limit, skip } = getPagination(req.query);

    const filter = {};

    if (req.query.search?.trim()) {
      const keyword = req.query.search.trim();

      filter.$or = [
        { brand: { $regex: keyword, $options: "i" } },
        { model: { $regex: keyword, $options: "i" } },
        { imei: { $regex: keyword, $options: "i" } },
        { imei2: { $regex: keyword, $options: "i" } },
      ];
    }

    if (req.query.status) {
      if (!["IN_STOCK", "SOLD"].includes(req.query.status)) {
        return next(new AppError("Invalid status", 400));
      }

      filter.status = req.query.status;
    }

    const [mobiles, total, stockCount, soldCount] = await Promise.all([
      Mobile.find(filter)
        .sort({ status: 1, createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),

      Mobile.countDocuments(filter),

      Mobile.countDocuments({ status: "IN_STOCK" }),

      Mobile.countDocuments({ status: "SOLD" }),
    ]);

    res.status(200).json({
      success: true,
      total,
      page,
      limit,
      pages: Math.ceil(total / limit),
      summary: {
        stockCount,
        soldCount,
      },
      mobiles,
    });
  } catch (error) {
    next(error);
  }
};

// Get individual mobile details
export const getSingleMobile = async (req, res, next) => {
  try {
    const mobile = await Mobile.findById(req.params.id)
      .populate("purchase", "invoiceNumber purchaseDate totalAmount status")
      .populate({
        path: "sale",
        select: "invoiceNumber saleDate items returnedItems totalAmount refundedAmount status",
      })
      .lean();

    if (!mobile) {
      return next(new AppError("Mobile not found", 404));
    }

    let saleItem = null;
    let profit = null;
    let isReturned = false;

    if (mobile.sale) {
      saleItem = mobile.sale.items?.find((item) => {
        const itemMobileId =
          item.mobile?._id?.toString() || item.mobile?.toString();

        return (
          itemMobileId === mobile._id.toString() ||
          item.imei === mobile.imei
        );
      });

      isReturned = mobile.sale.returnedItems?.some(
        (item) => item.imei === mobile.imei
      ) || false;

      if (saleItem && !isReturned) {
        const revenue = Number(
          saleItem.netAmount ?? saleItem.sellingPrice ?? 0
        );

        const cost = Number(
          saleItem.purchasePrice ?? mobile.purchasePrice ?? 0
        );

        profit = revenue - cost;
      }
    }

    res.status(200).json({
      success: true,
      mobile,
      saleDetails: saleItem
        ? {
          invoiceNumber: mobile.sale.invoiceNumber,
          saleDate: mobile.sale.saleDate,
          sellingPrice: saleItem.sellingPrice,
          discountAllocated: saleItem.discountAllocated || 0,
          netAmount: saleItem.netAmount,
          purchasePrice: saleItem.purchasePrice,
          profit,
          isReturned,
          totalAmount: mobile.sale.totalAmount,
          refundedAmount: mobile.sale.refundedAmount || 0,
        }
        : null,
    });
  } catch (error) {
    next(error);
  }
};


// Update phone details
export const updateMobile = async (req, res, next) => {
  try {
    const allowedFields = [
      "brand",
      "model",
      "color",
      "ram",
      "storage",
      "sellingPrice",
      "warrantyMonths",
      "notes",
    ];

    const updates = {};

    for (const field of allowedFields) {
      if (req.body[field] !== undefined) {
        updates[field] = req.body[field];
      }
    }

    if (updates.sellingPrice !== undefined) {
      if (
        !Number.isFinite(Number(updates.sellingPrice)) ||
        Number(updates.sellingPrice) < 0
      ) {
        return next(new AppError("Invalid selling price", 400));
      }
      updates.sellingPrice = Number(updates.sellingPrice);
    }

    const mobile = await Mobile.findByIdAndUpdate(
      req.params.id,
      { $set: updates },
      { new: true, runValidators: true }
    );

    if (!mobile) {
      return next(new AppError("Mobile not found", 404));
    }

    res.status(200).json({
      success: true,
      message: "Mobile updated successfully",
      mobile,
    });
  } catch (error) {
    next(error);
  }
};

// Delete phone (only unsold phones)
export const deleteMobile = async (req, res, next) => {
  try {
    const mobile = await Mobile.findById(req.params.id);

    if (!mobile) {
      return next(new AppError("Mobile not found", 404));
    }

    if (mobile.status !== "IN_STOCK" || mobile.sale) {
      return next(
        new AppError("Cannot delete a sold mobile", 400)
      );
    }

    await mobile.deleteOne();

    res.status(200).json({
      success: true,
      message: "Mobile deleted successfully",
    });
  } catch (error) {
    next(error);
  }
};
