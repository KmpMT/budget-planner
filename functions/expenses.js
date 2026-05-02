const { ObjectId } = require("mongodb");
const connectDB = require("./db");
const { respond, handleOptions } = require("./helpers");

const VALID_CATEGORIES = [
  "Food", "Transport", "Housing", "Entertainment",
  "Health", "Shopping", "Education", "Other",
];

exports.handler = async (event) => {
  if (event.httpMethod === "OPTIONS") return handleOptions();

  try {
    const expensesCol = await connectDB("expenses");
    const budgetsCol = await connectDB("budgets");

    // ── GET /expenses ─────────────────────────────────────────────────────────
    if (event.httpMethod === "GET") {
      const {
        budgetId,
        category,
        dateFrom,
        dateTo,
        sortField = "date",
        sortOrder = "desc",
        skip = "0",
        take = "50",
      } = event.queryStringParameters || {};

      const query = {};
      if (budgetId) {
        if (!ObjectId.isValid(budgetId))
          return respond(400, { error: "Invalid budgetId." });
        query.budgetId = new ObjectId(budgetId);
      }
      if (category) query.category = category;
      if (dateFrom || dateTo) {
        query.date = {};
        if (dateFrom) query.date.$gte = new Date(dateFrom);
        if (dateTo) query.date.$lte = new Date(dateTo);
      }

      const sort = { [sortField]: sortOrder === "asc" ? 1 : -1 };
      const skipVal = Math.max(0, parseInt(skip) || 0);
      const takeVal = Math.min(200, parseInt(take) || 50);

      const [items, total] = await Promise.all([
        expensesCol.find(query).sort(sort).skip(skipVal).limit(takeVal).toArray(),
        expensesCol.countDocuments(query),
      ]);

      return respond(200, { expenses: items, total, skip: skipVal, take: takeVal });
    }

    // ── POST /expenses ────────────────────────────────────────────────────────
    if (event.httpMethod === "POST") {
      const body = JSON.parse(event.body || "{}");
      const { budgetId, title, amount, category = "Other", date, note } = body;

      if (!budgetId || !ObjectId.isValid(budgetId))
        return respond(400, { error: "A valid budgetId is required." });
      if (!title || title.trim() === "")
        return respond(400, { error: "Expense title is required." });
      if (amount === undefined || isNaN(Number(amount)) || Number(amount) <= 0)
        return respond(400, { error: "amount must be a positive number." });
      if (!VALID_CATEGORIES.includes(category))
        return respond(400, { error: `category must be one of: ${VALID_CATEGORIES.join(", ")}.` });

      // Validate parent budget exists
      const budgetOid = new ObjectId(budgetId);
      const budget = await budgetsCol.findOne({ _id: budgetOid });
      if (!budget) return respond(404, { error: "Parent budget not found." });

      const now = new Date();
      const expense = {
        budgetId: budgetOid,
        title: title.trim(),
        amount: Number(amount),
        category,
        date: date ? new Date(date) : now,
        note: note?.trim() || "",
        createdAt: now,
        updatedAt: now,
      };

      const result = await expensesCol.insertOne(expense);
      return respond(201, { ...expense, _id: result.insertedId });
    }

    return respond(405, { error: "Method not allowed." });
  } catch (err) {
    console.error(err);
    return respond(500, { error: err.message });
  }
};
