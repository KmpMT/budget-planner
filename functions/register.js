const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const connectDB = require("./db");
const { respond, handleOptions } = require("./helpers");

exports.handler = async (event) => {
  if (event.httpMethod === "OPTIONS") return handleOptions();
  if (event.httpMethod !== "POST") return respond(405, { error: "Method not allowed." });

  let username, password;
  try {
    ({ username, password } = JSON.parse(event.body || "{}"));
  } catch {
    return respond(400, { error: "Invalid JSON body." });
  }

  if (!username || username.trim().length < 3)
    return respond(400, { error: "Username must be at least 3 characters." });
  if (!password || password.length < 6)
    return respond(400, { error: "Password must be at least 6 characters." });

  try {
    const col = await connectDB("users");

    // Check if username already taken
    const existing = await col.findOne({ username: username.trim().toLowerCase() });
    if (existing) return respond(409, { error: "Username already taken." });

    // Hash password with bcrypt (salt rounds = 10)
    const passwordHash = await bcrypt.hash(password, 10);

    const now = new Date();
    const user = {
      username: username.trim().toLowerCase(),
      passwordHash,
      createdAt: now,
    };

    const result = await col.insertOne(user);

    // Issue JWT immediately after registration
    const token = jwt.sign(
      { userId: result.insertedId.toString(), username: user.username },
      process.env.JWT_SECRET,
      { expiresIn: "1h" }
    );

    return respond(201, { token, username: user.username });
  } catch (err) {
    console.error(err);
    return respond(500, { error: err.message });
  }
};
