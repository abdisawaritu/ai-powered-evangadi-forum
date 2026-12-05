import jwt from "jsonwebtoken";
import { UnauthenticatedError } from "../utils/errors/index.js";
import { safeExecute } from "../../db/config.js";

const JWT_SECRET = process.env.JWT_SECRET;

if (!JWT_SECRET) {
  throw new Error("JWT_SECRET environment variable is required");
}

export const authenticateUser = async (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return next(new UnauthenticatedError("Authentication invalid"));
  }

  const token = authHeader.split(" ")[1];

  try {
    const payload = jwt.verify(token, JWT_SECRET);

    if (payload.accountStatus === "banned") {
      return next(new UnauthenticatedError("Your account has been banned"));
    }

    req.user = {
      id: payload.id,
      firstName: payload.firstName,
      lastName: payload.lastName,
      email: payload.email,
      role: payload.role || "user",
      accountStatus: payload.accountStatus || "active",
    };

    next();
  } catch (error) {
    if (error instanceof UnauthenticatedError) return next(error);
    if (
      error?.name === "JsonWebTokenError" ||
      error?.name === "TokenExpiredError"
    ) {
      return next(new UnauthenticatedError("Authentication invalid"));
    }
    return next(error);
  }
};

export const authorizeAdmin = async (req, res, next) => {
  try {
    const rows = await safeExecute(
      "SELECT role, account_status FROM users WHERE user_id = ? LIMIT 1",
      [req.user.id],
    );
    const [currentUser] = rows;
    if (
      !currentUser ||
      currentUser.role !== "admin" ||
      currentUser.account_status !== "active"
    ) {
      return res.status(403).json({ msg: "Administrator access required" });
    }
    req.user.role = currentUser.role;
    next();
  } catch (error) {
    next(error);
  }
};

export const authorizeModeratorOrAdmin = async (req, res, next) => {
  try {
    const rows = await safeExecute(
      "SELECT role, account_status FROM users WHERE user_id = ? LIMIT 1",
      [req.user.id],
    );
    const [currentUser] = rows;
    if (
      !currentUser ||
      !["moderator", "admin"].includes(currentUser.role) ||
      currentUser.account_status !== "active"
    ) {
      return res
        .status(403)
        .json({ msg: "Moderator or admin access required" });
    }
    req.user.role = currentUser.role;
    next();
  } catch (error) {
    next(error);
  }
};
