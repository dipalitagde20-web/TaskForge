
import dotenv from "dotenv";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";

import apiRouter from "./routes/api.js";

dotenv.config();

const app = express();

// Application configuration
app.disable("x-powered-by");

const allowedOrigins = (
  process.env.FRONTEND_URL || "http://localhost:5173"
)
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

// Security middleware
app.use(helmet());

app.use(
  cors({
    origin(origin, callback) {
      // Allow requests without an Origin header (curl, server-to-server).
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }

      const error = new Error("Origin not allowed by CORS");
      error.status = 403;
      return callback(error);
    },
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  })
);

// Request parsing
app.use(express.json({ limit: "1mb" }));

app.use(
  express.urlencoded({
    extended: false,
    limit: "1mb",
  })
);

// Request logging
if (process.env.NODE_ENV !== "test") {
  app.use(morgan("dev"));
}

// Root endpoint
app.get("/", (req, res) => {
  res.status(200).json({
    success: true,
    message: "TaskForge API is running",
    data: {
      application: "TaskForge",
      service: "Backend",
      version: "1.0.0",
      health: "/api/health",
    },
  });
});

// API routes
app.use("/api", apiRouter);

// Unknown routes
app.use((req, res) => {
  res.status(404).json({
    success: false,
    error: {
      message: "API endpoint not found",
      path: req.originalUrl,
    },
  });
});

// Central error handler
app.use((error, req, res, next) => {
  if (res.headersSent) {
    return next(error);
  }

  const status = Number.isInteger(error.status)
    ? error.status
    : 500;

  if (status >= 500) {
    console.error("TaskForge API error:", error);
  }

  res.status(status).json({
    success: false,
    error: {
      message:
        status >= 500
          ? "Internal server error"
          : error.message,
    },
  });
});

export default app;
