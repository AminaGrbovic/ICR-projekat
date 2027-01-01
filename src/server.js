import app from "./app.js";
import database from "./config/database.js";
import adminBootstrap from "./services/adminBootstrap.js";
import examinationService from "./services/examinationService.js";
import usernameService from "./services/usernameService.js";
import notificationService from "./services/notificationService.js";
import SecurityAudit from "./models/SecurityAudit.js";
import RevokedToken from "./models/RevokedToken.js";

const port = process.env.PORT || 3000;

async function start() {
  try {
    await database.connect();
    await usernameService.reportCrossRoleDuplicates();
    await examinationService.ensureIndexes();
    await adminBootstrap.ensureInitialAdmin();
    try {
      await SecurityAudit.createCollection();
      await SecurityAudit.syncIndexes();
      await RevokedToken.createCollection();
      await RevokedToken.syncIndexes();
    } catch (error) {
      console.error("Failed to initialize security audit indexes:", error.message);
    }
    try {
      await notificationService.ensureIndexes();
    } catch (error) {
      console.error("Failed to initialize notification indexes; the notification feature will be unavailable:", error.message);
    }
    console.log("Connected to MongoDB");
    app.listen(port, () => {
      console.log(`Server is listening on http://localhost:${port}`);
    });
  } catch (error) {
    console.error("Failed to initialize the database and application:", error.message);
    try {
      await database.mongoose.disconnect();
    } catch (disconnectError) {
      console.error("Failed to close the MongoDB connection:", disconnectError.message);
    }
    process.exitCode = 1;
  }
}

start();
