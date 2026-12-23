import { query } from "../database/query.js";
import { hashPassword } from "./password.js";

export interface CreateAccountInput {
  email: string;
  fullName: string;
  password: string;
}

export interface InternalAccount {
  id: string;
  email: string;
  fullName: string;
  status: string;
  createdAt: Date;
}

export async function createAccount(
  input: CreateAccountInput
): Promise<InternalAccount> {
  const email = input.email.trim().toLowerCase();
  const fullName = input.fullName.trim();

  if (!email || !email.includes("@")) {
    throw new Error("A valid email address is required.");
  }

  if (!fullName || fullName.length > 150) {
    throw new Error("A valid full name is required.");
  }

  const passwordHash = await hashPassword(input.password);

  const result = await query<{
    id: string;
    email: string;
    full_name: string;
    status: string;
    created_at: Date;
  }>(
    `INSERT INTO platform.users (
       email,
       full_name,
       password_hash
     )
     VALUES ($1, $2, $3)
     RETURNING id, email, full_name, status, created_at`,
    [email, fullName, passwordHash]
  );

  const account = result.rows[0];

  if (!account) {
    throw new Error("Account creation failed.");
  }

  return {
    id: account.id,
    email: account.email,
    fullName: account.full_name,
    status: account.status,
    createdAt: account.created_at,
  };
}