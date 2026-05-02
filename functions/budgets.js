const connectDB = require("./db");
const { respond, handleOptions } = require("./helpers");
const { verifyToken } = require("./auth");
const { ObjectId } = require("mongodb");

exports.handler = async (event) => {
  if (event.httpMethod === "OPTIONS") return handleOptions();

  try {
    const collection = await connectDB("budgets");

    // ── GET — returns only the logged-in user's budgets ───────────────────────
    if (event.httpMethod === "GET") {
      let userId = null;
      try { userId = verifyToken(event).userId; } catch (_) { /* public read still scoped below */ }
      if (!userId) return respond(401, { error: "Unauthorized: No token provided." });

      const { search, currency, sortField="createdAt", sortOrder="desc", skip="0", take="20" } = event.queryStringParameters || {};
      const query = { userId };
      if (search)   query.name     = { $regex: search, $options: "i" };
      if (currency) query.currency = currency;

      const sort = { [sortField]: sortOrder === "asc" ? 1 : -1 };
      const skipVal = Math.max(0, parseInt(skip) || 0);
      const takeVal = Math.min(100, parseInt(take) || 20);

      const [budgets, total] = await Promise.all([
        collection.find(query).sort(sort).skip(skipVal).limit(takeVal).toArray(),
        collection.countDocuments(query),
      ]);
      return respond(200, { budgets, total, skip: skipVal, take: takeVal });
    }

    // ── POST — stamp userId from token ────────────────────────────────────────
    if (event.httpMethod === "POST") {
      let decoded;
      try { decoded = verifyToken(event); } catch (e) { return respond(e.statusCode, { error: e.message }); }

      const body = JSON.parse(event.body || "{}");
      const { name, description, totalAmount, currency="PLN" } = body;
      if (!name || name.trim() === "") return respond(400, { error: "Budget name is required." });
      if (totalAmount === undefined || isNaN(Number(totalAmount)) || Number(totalAmount) < 0)
        return respond(400, { error: "totalAmount must be a non-negative number." });

      const now = new Date();
      const budget = {
        userId: decoded.userId,          // ← link to owner
        name: name.trim(),
        description: description?.trim() || "",
        totalAmount: Number(totalAmount),
        currency,
        createdAt: now,
        updatedAt: now,
      };
      const result = await collection.insertOne(budget);
      return respond(201, { ...budget, _id: result.insertedId });
    }

    return respond(405, { error: "Method not allowed." });
  } catch (err) {
    console.error(err);
    return respond(500, { error: err.message });
  }
};
