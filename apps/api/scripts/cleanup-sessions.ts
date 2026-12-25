import { closePool } from "../src/database/pool.js";
import { cleanupExpiredSessions } from "../src/auth/session.js";

try {
  const removed = await cleanupExpiredSessions();
  console.log(`Removed ${removed} expired sessions past 90-day retention.`);
} finally {
  await closePool();
}
