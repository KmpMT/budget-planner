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

  if (!username || !password)
    return respond(400, { error: "Username and password are required." });

  try {
    const col = await connectDB("users");
    const user = await col.findOne({ username: username.trim().toLowerCase() });

    // Use constant-time comparison to prevent timing attacks
    const validPassword = user
      ? await bcrypt.compare(password, user.passwordHash)
      : await bcrypt.compare(password, "$2b$10$invalidhashfortimingprotection00");

    if (!user || !validPassword) {
      return respond(401, { error: "Invalid username or password." });
    }

    const token = jwt.sign(
      { userId: user._id.toString(), username: user.username },
      process.env.JWT_SECRET,
      { expiresIn: "1h" }
    );

    return respond(200, { token, username: user.username });
  } catch (err) {
    console.error(err);
    return respond(500, { error: err.message });
  }
};
