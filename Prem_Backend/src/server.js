import "dotenv/config";

const { default: app } = await import("./app.js");
const { getDatabase } = await import("./database/database.js");

const PORT = process.env.PORT || 5100;

try {
  getDatabase();

  app.listen(PORT, () => {
    console.log(`TaskForge backend running on http://localhost:${PORT}`);
    console.log("SQLite database connected");
    console.log("API routes available at /api");
  });
} catch (error) {
  console.error("Failed to initialize TaskForge:", error);
  process.exit(1);
}
