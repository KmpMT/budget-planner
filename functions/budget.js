const { ObjectId } = require("mongodb");
const connectDB = require("./db");
const { respond, handleOptions } = require("./helpers");
const { verifyToken } = require("./auth");

exports.handler = async (event) => {
  if (event.httpMethod === "OPTIONS") return handleOptions();

  const { id } = event.queryStringParameters || {};
  if (!id || !ObjectId.isValid(id)) return respond(400, { error: "A valid budget id is required." });
  const oid = new ObjectId(id);

  // All operations on a single budget require auth
  let decoded;
  try { decoded = verifyToken(event); } catch (e) { return respond(e.statusCode, { error: e.message }); }
  const userId = decoded.userId;

  try {
    const budgets  = await connectDB("budgets");
    const expenses = await connectDB("expenses");

    // ── GET ───────────────────────────────────────────────────────────────────
    if (event.httpMethod === "GET") {
      const budget = await budgets.findOne({ _id: oid, userId });
      if (!budget) return respond(404, { error: "Budget not found." });

      const stats = await expenses.aggregate([
        { $match: { budgetId: oid } },
        { $group: { _id: null, spent: { $sum: "$amount" }, count: { $sum: 1 } } },
      ]).toArray();
      const { spent=0, count=0 } = stats[0] || {};
      return respond(200, { ...budget, spent, remaining: budget.totalAmount - spent, expenseCount: count });
    }

    // ── PUT ───────────────────────────────────────────────────────────────────
    if (event.httpMethod === "PUT") {
      const body = JSON.parse(event.body || "{}");
      const { name, description, totalAmount, currency } = body;
      const updates = { updatedAt: new Date() };
      if (name !== undefined) { if (!name.trim()) return respond(400,{error:"Name cannot be empty."}); updates.name=name.trim(); }
      if (description !== undefined) updates.description = description.trim();
      if (totalAmount !== undefined) { if (isNaN(Number(totalAmount))||Number(totalAmount)<0) return respond(400,{error:"totalAmount must be non-negative."}); updates.totalAmount=Number(totalAmount); }
      if (currency !== undefined) updates.currency = currency;

      const result = await budgets.findOneAndUpdate(
        { _id: oid, userId },          // ← only update if owner matches
        { $set: updates },
        { returnDocument: "after" }
      );
      if (!result) return respond(404, { error: "Budget not found." });
      return respond(200, result);
    }

    // ── DELETE ────────────────────────────────────────────────────────────────
    if (event.httpMethod === "DELETE") {
      const result = await budgets.deleteOne({ _id: oid, userId }); // ← only delete if owner
      if (result.deletedCount === 0) return respond(404, { error: "Budget not found." });
      const { deletedCount: expensesDeleted } = await expenses.deleteMany({ budgetId: oid });
      return respond(200, { message: "Budget deleted.", expensesDeleted });
    }

    return respond(405, { error: "Method not allowed." });
  } catch (err) {
    console.error(err);
    return respond(500, { error: err.message });
  }
};
