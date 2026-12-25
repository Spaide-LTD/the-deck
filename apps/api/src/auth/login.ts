
import { query } from "../database/query.js";
import {
  verifyPassword,
  needsRehash,
  hashPassword,
} from "./password.js";
import { createSession, type AuthSession } from "./session.js";

export interface LoginResult {
  token: string;
  session: AuthSession;
  user: {
    id: string;
    email: string;
    fullName: string;
  };
}

export async function login(
  email: string,
  password: string
): Promise<LoginResult | null> {
  const normalizedEmail = email.trim().toLowerCase();

  const result = await query<{
    id: string;
    email: string;
    full_name: string;
    password_hash: string;
    status: string;
  }>(
    `SELECT id, email, full_name, password_hash, status
     FROM platform.users
     WHERE LOWER(email) = $1
     LIMIT 1`,
    [normalizedEmail]
  );

  const user = result.rows[0];

  if (!user || user.status !== "active") {
    return null;
  }

  const passwordIsValid = await verifyPassword(
    password,
    user.password_hash
  );

  if (!passwordIsValid) {
    return null;
  }

  if (needsRehash(user.password_hash)) {
    const upgradedHash = await hashPassword(password);

    await query(
      `UPDATE platform.users
       SET password_hash = $1
       WHERE id = $2
         AND password_hash = $3`,
      [upgradedHash, user.id, user.password_hash]
    );
  }

  const { token, session } = await createSession(user.id);

  await query(
    `UPDATE platform.users
     SET last_login_at = CURRENT_TIMESTAMP
     WHERE id = $1`,
    [user.id]
  );

  return {
    token,
    session,
    user: {
      id: user.id,
      email: user.email,
      fullName: user.full_name,
    },
  };
}
