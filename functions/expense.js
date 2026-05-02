const { ObjectId } = require("mongodb");
const connectDB = require("./db");
const { respond, handleOptions } = require("./helpers");

const VALID_CATEGORIES = [
  "Food", "Transport", "Housing", "Entertainment",
  "Health", "Shopping", "Education", "Other",
];

exports.handler = async (event) => {
  if (event.httpMethod === "OPTIONS") return handleOptions();

  const { id } = event.queryStringParameters || {};
  if (!id || !ObjectId.isValid(id))
    return respond(400, { error: "A valid expense id is required." });

  const oid = new ObjectId(id);

  try {
    const collection = await connectDB("expenses");

    // ── GET /expense?id=xxx ───────────────────────────────────────────────────
    if (event.httpMethod === "GET") {
      const expense = await collection.findOne({ _id: oid });
      if (!expense) return respond(404, { error: "Expense not found." });
      return respond(200, expense);
    }

    // ── PUT /expense?id=xxx ───────────────────────────────────────────────────
    if (event.httpMethod === "PUT") {
      const body = JSON.parse(event.body || "{}");
      const { title, amount, category, date, note } = body;

      const updates = { updatedAt: new Date() };
      if (title !== undefined) {
        if (title.trim() === "") return respond(400, { error: "Title cannot be empty." });
        updates.title = title.trim();
      }
      if (amount !== undefined) {
        if (isNaN(Number(amount)) || Number(amount) <= 0)
          return respond(400, { error: "amount must be a positive number." });
        updates.amount = Number(amount);
      }
      if (category !== undefined) {
        if (!VALID_CATEGORIES.includes(category))
          return respond(400, { error: `category must be one of: ${VALID_CATEGORIES.join(", ")}.` });
        updates.category = category;
      }
      if (date !== undefined) updates.date = new Date(date);
      if (note !== undefined) updates.note = note.trim();

      const result = await collection.findOneAndUpdate(
        { _id: oid },
        { $set: updates },
        { returnDocument: "after" }
      );
      if (!result) return respond(404, { error: "Expense not found." });
      return respond(200, result);
    }

    // ── DELETE /expense?id=xxx ────────────────────────────────────────────────
    if (event.httpMethod === "DELETE") {
      const result = await collection.deleteOne({ _id: oid });
      if (result.deletedCount === 0) return respond(404, { error: "Expense not found." });
      return respond(200, { message: "Expense deleted." });
    }

    return respond(405, { error: "Method not allowed." });
  } catch (err) {
    console.error(err);
    return respond(500, { error: err.message });
  }
};
