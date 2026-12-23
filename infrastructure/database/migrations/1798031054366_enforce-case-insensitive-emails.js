export const shorthands = undefined;

export const up = (pgm) => {
  pgm.createIndex(
    { schema: "platform", name: "users" },
    "LOWER(email)",
    {
      name: "users_email_lower_unique",
      unique: true,
    }
  );
};

export const down = (pgm) => {
  pgm.dropIndex(
    { schema: "platform", name: "users" },
    "LOWER(email)",
    {
      name: "users_email_lower_unique",
    }
  );
};