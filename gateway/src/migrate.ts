import { loadConfig } from "./config.ts";
import { createDb, migrate } from "./db.ts";

const db = createDb(loadConfig().databaseUrl);
await migrate(db);
await db.end();
console.log("schema applied");
