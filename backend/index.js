import express from "express";
import { db } from "./db/config.js";
import { mainRouter } from "./src/api/routes.js";
import { errorHandler } from "./src/middleware/error-handler.js";
import cors from "cors";
import { parseTrustProxy } from "./src/utils/trust-proxy.js";
import path from "path";

const app = express();
const port = process.env.PORT || 3777;

// Off unless TRUST_PROXY says the app sits behind a proxy (see trust-proxy.js);
// the public auth rate limits count requests per `req.ip`.
const trustProxy = parseTrustProxy(process.env.TRUST_PROXY);
if (trustProxy !== false) app.set("trust proxy", trustProxy);

// Middleware
// Retry-After is not readable by the browser unless exposed; the frontend uses it
// to tell people how long to wait after a rate-limit (429) answer.
app.use(cors({ exposedHeaders: ["Retry-After"] }));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Health check
app.get("/health", (req, res) => {
  res.json({ status: "ok", timestamp: new Date() });
});

app.use("/api", mainRouter);

app.use(errorHandler);

// Serve uploaded avatar files
app.use(
  "/uploads/avatars",
  express.static(path.join(process.cwd(), "uploads", "avatars")),
);
app.use("/uploads", express.static(path.resolve(process.cwd(), "uploads")));

// Start server
const startServer = async () => {
  try {
    // Test database connection
    const connection = await db.getConnection();

    console.log("Database connection established successfully.");
    connection.release();

    app.listen(port, (err) => {
      if (err) {
        console.error("Failed to start the server:", err.message);
        process.exit(1);
      }
      console.log(`Server running on port http://localhost:${port}`);
    });
  } catch (error) {
    console.error(
      "Failed to connect to the database. Server not started.",
      error.message,
    );
    process.exit(1);
  }
};

startServer();
