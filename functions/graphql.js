const { graphql, buildSchema } = require("graphql");
const connectDB = require("./db");
const { ObjectId } = require("mongodb");
const { verifyToken } = require("./auth");

const HEADERS = {
  "Content-Type": "application/json",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

const schema = buildSchema(`
  type Budget {
    _id: ID
    name: String
    description: String
    totalAmount: Float
    currency: String
    spent: Float
    remaining: Float
    expenseCount: Int
    createdAt: String
    updatedAt: String
  }
  type Expense {
    _id: ID
    budgetId: ID
    title: String
    amount: Float
    category: String
    date: String
    note: String
    createdAt: String
    updatedAt: String
  }
  type BudgetList { budgets: [Budget], total: Int }
  type ExpenseList { expenses: [Expense], total: Int }

  type Query {
    budgets(search: String, sortField: String, sortOrder: String, skip: Int, take: Int): BudgetList
    budget(id: ID!): Budget
    expenses(budgetId: ID, category: String, dateFrom: String, dateTo: String, sortField: String, sortOrder: String, skip: Int, take: Int): ExpenseList
    expense(id: ID!): Expense
  }
  type Mutation {
    createBudget(name: String!, description: String, totalAmount: Float!, currency: String): Budget
    updateBudget(id: ID!, name: String, description: String, totalAmount: Float, currency: String): Budget
    deleteBudget(id: ID!): Boolean
    createExpense(budgetId: ID!, title: String!, amount: Float!, category: String, date: String, note: String): Expense
    updateExpense(id: ID!, title: String, amount: Float, category: String, date: String, note: String): Expense
    deleteExpense(id: ID!): Boolean
  }
`);

const VALID_CATEGORIES = ["Food","Transport","Housing","Entertainment","Health","Shopping","Education","Other"];

function serialize(doc) {
  if (!doc) return null;
  const out = { ...doc };
  if (out._id)       out._id       = out._id.toString();
  if (out.budgetId)  out.budgetId  = out.budgetId.toString();
  if (out.createdAt) out.createdAt = out.createdAt instanceof Date ? out.createdAt.toISOString() : String(out.createdAt);
  if (out.updatedAt) out.updatedAt = out.updatedAt instanceof Date ? out.updatedAt.toISOString() : String(out.updatedAt);
  if (out.date)      out.date      = out.date instanceof Date      ? out.date.toISOString()      : String(out.date);
  return out;
}

function buildRoot(event) {
  // Decode token once; mutations call requireAuth(), queries also call it
  let _decoded = null;
  function requireAuth() {
    if (!_decoded) {
      try { _decoded = verifyToken(event); }
      catch (e) { throw new Error(e.message); }
    }
    return _decoded;
  }

  return {
    // ── Queries — scoped to userId ──────────────────────────────────────────
    budgets: async ({ search, sortField="createdAt", sortOrder="desc", skip=0, take=10 }) => {
      const { userId } = requireAuth();
      const col = await connectDB("budgets");
      const query = { userId };
      if (search) query.name = { $regex: search, $options: "i" };
      const sort = { [sortField]: sortOrder==="asc"?1:-1 };
      const [budgets, total] = await Promise.all([
        col.find(query).sort(sort).skip(skip).limit(take).toArray(),
        col.countDocuments(query),
      ]);
      return { budgets: budgets.map(serialize), total };
    },

    budget: async ({ id }) => {
      const { userId } = requireAuth();
      const budgets  = await connectDB("budgets");
      const expenses = await connectDB("expenses");
      const oid = new ObjectId(id);
      const budget = await budgets.findOne({ _id: oid, userId }); // ← scoped
      if (!budget) throw new Error("Budget not found.");
      const stats = await expenses.aggregate([
        { $match: { budgetId: oid } },
        { $group: { _id: null, spent: { $sum: "$amount" }, count: { $sum: 1 } } },
      ]).toArray();
      const { spent=0, count=0 } = stats[0] || {};
      return serialize({ ...budget, spent, remaining: budget.totalAmount - spent, expenseCount: count });
    },

    expenses: async ({ budgetId, category, dateFrom, dateTo, sortField="date", sortOrder="desc", skip=0, take=50 }) => {
      const { userId } = requireAuth();
      const col      = await connectDB("expenses");
      const budgetsC = await connectDB("budgets");
      const query = {};

      if (budgetId) {
        const oid = new ObjectId(budgetId);
        // Verify the budget belongs to the user
        const budget = await budgetsC.findOne({ _id: oid, userId });
        if (!budget) throw new Error("Budget not found.");
        query.budgetId = oid;
      } else {
        // Limit expenses to only budgets owned by this user
        const userBudgets = await budgetsC.find({ userId }, { projection: { _id: 1 } }).toArray();
        query.budgetId = { $in: userBudgets.map(b => b._id) };
      }

      if (category) query.category = category;
      if (dateFrom||dateTo) { query.date={}; if(dateFrom) query.date.$gte=new Date(dateFrom); if(dateTo) query.date.$lte=new Date(dateTo); }
      const sort = { [sortField]: sortOrder==="asc"?1:-1 };
      const [items, total] = await Promise.all([
        col.find(query).sort(sort).skip(skip).limit(take).toArray(),
        col.countDocuments(query),
      ]);
      return { expenses: items.map(serialize), total };
    },

    expense: async ({ id }) => {
      const { userId } = requireAuth();
      const col      = await connectDB("expenses");
      const budgetsC = await connectDB("budgets");
      const exp = await col.findOne({ _id: new ObjectId(id) });
      if (!exp) throw new Error("Expense not found.");
      // Verify parent budget belongs to user
      const budget = await budgetsC.findOne({ _id: exp.budgetId, userId });
      if (!budget) throw new Error("Expense not found.");
      return serialize(exp);
    },

    // ── Mutations ────────────────────────────────────────────────────────────
    createBudget: async ({ name, description="", totalAmount, currency="PLN" }) => {
      const { userId } = requireAuth();
      if (!name||!name.trim()) throw new Error("Budget name is required.");
      const col = await connectDB("budgets");
      const now = new Date();
      const doc = { userId, name: name.trim(), description, totalAmount, currency, createdAt: now, updatedAt: now };
      const result = await col.insertOne(doc);
      return serialize({ ...doc, _id: result.insertedId });
    },

    updateBudget: async ({ id, name, description, totalAmount, currency }) => {
      const { userId } = requireAuth();
      const col = await connectDB("budgets");
      const updates = { updatedAt: new Date() };
      if (name!==undefined)        updates.name        = name.trim();
      if (description!==undefined) updates.description = description;
      if (totalAmount!==undefined) updates.totalAmount = totalAmount;
      if (currency!==undefined)    updates.currency    = currency;
      const result = await col.findOneAndUpdate(
        { _id: new ObjectId(id), userId },   // ← ownership check
        { $set: updates },
        { returnDocument: "after" }
      );
      if (!result) throw new Error("Budget not found.");
      return serialize(result);
    },

    deleteBudget: async ({ id }) => {
      const { userId } = requireAuth();
      const budgets  = await connectDB("budgets");
      const expenses = await connectDB("expenses");
      const oid = new ObjectId(id);
      const result = await budgets.deleteOne({ _id: oid, userId }); // ← ownership check
      if (result.deletedCount===0) throw new Error("Budget not found.");
      await expenses.deleteMany({ budgetId: oid });
      return true;
    },

    createExpense: async ({ budgetId, title, amount, category="Other", date, note="" }) => {
      const { userId } = requireAuth();
      if (!title||!title.trim()) throw new Error("Expense title is required.");
      if (amount<=0) throw new Error("amount must be positive.");
      if (!VALID_CATEGORIES.includes(category)) throw new Error("Invalid category.");
      const budgets  = await connectDB("budgets");
      const expenses = await connectDB("expenses");
      const budgetOid = new ObjectId(budgetId);
      // Verify the budget belongs to the user
      const budget = await budgets.findOne({ _id: budgetOid, userId });
      if (!budget) throw new Error("Parent budget not found.");
      const now = new Date();
      const doc = { budgetId: budgetOid, title: title.trim(), amount, category, date: date?new Date(date):now, note, createdAt: now, updatedAt: now };
      const result = await expenses.insertOne(doc);
      return serialize({ ...doc, _id: result.insertedId });
    },

    updateExpense: async ({ id, title, amount, category, date, note }) => {
      const { userId } = requireAuth();
      const col      = await connectDB("expenses");
      const budgetsC = await connectDB("budgets");
      const exp = await col.findOne({ _id: new ObjectId(id) });
      if (!exp) throw new Error("Expense not found.");
      const budget = await budgetsC.findOne({ _id: exp.budgetId, userId });
      if (!budget) throw new Error("Expense not found.");
      const updates = { updatedAt: new Date() };
      if (title!==undefined)    updates.title    = title.trim();
      if (amount!==undefined)   updates.amount   = amount;
      if (category!==undefined) updates.category = category;
      if (date!==undefined)     updates.date     = new Date(date);
      if (note!==undefined)     updates.note     = note;
      const result = await col.findOneAndUpdate({ _id: new ObjectId(id) }, { $set: updates }, { returnDocument: "after" });
      return serialize(result);
    },

    deleteExpense: async ({ id }) => {
      const { userId } = requireAuth();
      const col      = await connectDB("expenses");
      const budgetsC = await connectDB("budgets");
      const exp = await col.findOne({ _id: new ObjectId(id) });
      if (!exp) throw new Error("Expense not found.");
      const budget = await budgetsC.findOne({ _id: exp.budgetId, userId });
      if (!budget) throw new Error("Expense not found.");
      await col.deleteOne({ _id: new ObjectId(id) });
      return true;
    },
  };
}

exports.handler = async (event) => {
  if (event.httpMethod === "OPTIONS") return { statusCode: 204, headers: HEADERS, body: "" };
  if (event.httpMethod !== "POST") return { statusCode: 405, headers: HEADERS, body: JSON.stringify({ error: "Use POST." }) };

  let query, variables, operationName;
  try {
    const body = JSON.parse(event.body || "{}");
    query=body.query; variables=body.variables||{}; operationName=body.operationName;
  } catch {
    return { statusCode: 400, headers: HEADERS, body: JSON.stringify({ error: "Invalid JSON." }) };
  }
  if (!query) return { statusCode: 400, headers: HEADERS, body: JSON.stringify({ error: "No query provided." }) };

  try {
    const result = await graphql({ schema, source: query, rootValue: buildRoot(event), variableValues: variables, operationName });
    return { statusCode: 200, headers: HEADERS, body: JSON.stringify(result) };
  } catch (err) {
    return { statusCode: 500, headers: HEADERS, body: JSON.stringify({ errors: [{ message: err.message }] }) };
  }
};
