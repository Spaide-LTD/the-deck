export const shorthands = undefined;

export async function up(pgm) {
  pgm.createSchema("platform");
}

export async function down(pgm) {
  pgm.dropSchema("platform");
}