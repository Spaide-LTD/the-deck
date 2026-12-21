export const shorthands = undefined;

export async function up(pgm) {
  pgm.createExtension("pgcrypto", { ifNotExists: true });
}

export async function down(pgm) {
  pgm.dropExtension("pgcrypto", { ifExists: true });
}