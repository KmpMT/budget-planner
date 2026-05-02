const { ObjectId } = require("mongodb");
const connectDB = require("./db");
const { respond, handleOptions } = require("./helpers");

async function parseId(id) {
  if (!id || !ObjectId.isValid(id)) return null;
  return new ObjectId(id);
}

exports.handler = async (event) => {
  if (event.httpMethod === "OPTIONS") return handleOptions();

  const { id } = event.queryStringParameters || {};
  const oid = await parseId(id);
  if (!oid) return respond(400, { error: "A valid budget id is required." });

  try {
    const budgets = await connectDB("budgets");
    const expenses = await connectDB("expenses");

    // ── GET /budget?id=xxx ────────────────────────────────────────────────────
    if (event.httpMethod === "GET") {
      const budget = await budgets.findOne({ _id: oid });
      if (!budget) return respond(404, { error: "Budget not found." });

      // Aggregate spending stats from child expenses
      const stats = await expenses
        .aggregate([
          { $match: { budgetId: oid } },
          {
            $group: {
              _id: null,
              spent: { $sum: "$amount" },
              count: { $sum: 1 },
            },
          },
        ])
        .toArray();

      const { spent = 0, count = 0 } = stats[0] || {};
      return respond(200, {
        ...budget,
        spent,
        remaining: budget.totalAmount - spent,
        expenseCount: count,
      });
    }

    // ── PUT /budget?id=xxx ────────────────────────────────────────────────────
    if (event.httpMethod === "PUT") {
      const body = JSON.parse(event.body || "{}");
      const { name, description, totalAmount, currency } = body;

      const updates = { updatedAt: new Date() };
      if (name !== undefined) {
        if (name.trim() === "") return respond(400, { error: "Name cannot be empty." });
        updates.name = name.trim();
      }
      if (description !== undefined) updates.description = description.trim();
      if (totalAmount !== undefined) {
        if (isNaN(Number(totalAmount)) || Number(totalAmount) < 0)
          return respond(400, { error: "totalAmount must be a non-negative number." });
        updates.totalAmount = Number(totalAmount);
      }
      if (currency !== undefined) updates.currency = currency;

      const result = await budgets.findOneAndUpdate(
        { _id: oid },
        { $set: updates },
        { returnDocument: "after" }
      );
      if (!result) return respond(404, { error: "Budget not found." });
      return respond(200, result);
    }

    // ── DELETE /budget?id=xxx ─────────────────────────────────────────────────
    if (event.httpMethod === "DELETE") {
      const result = await budgets.deleteOne({ _id: oid });
      if (result.deletedCount === 0) return respond(404, { error: "Budget not found." });

      // Cascade: remove all expenses belonging to this budget
      const { deletedCount: expensesDeleted } = await expenses.deleteMany({ budgetId: oid });
      return respond(200, { message: "Budget deleted.", expensesDeleted });
    }

    return respond(405, { error: "Method not allowed." });
  } catch (err) {
    console.error(err);
    return respond(500, { error: err.message });
  }
};
