const jwt = require("jsonwebtoken");

/**
 * Verifies the Bearer token from the Authorization header.
 * Returns the decoded payload or throws with a statusCode property.
 */
function verifyToken(event) {
  const authHeader = event.headers.authorization || event.headers.Authorization || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : null;

  if (!token) {
    const err = new Error("Unauthorized: No token provided.");
    err.statusCode = 401;
    throw err;
  }

  try {
    return jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    const err = new Error("Forbidden: Invalid or expired token.");
    err.statusCode = 403;
    throw err;
  }
}

module.exports = { verifyToken };
