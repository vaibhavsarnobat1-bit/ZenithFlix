const { PrismaClient } = require('@prisma/client');

const prisma = globalThis.__zenithPrisma || new PrismaClient();
if (process.env.NODE_ENV !== 'production') {
  globalThis.__zenithPrisma = prisma;
}

module.exports = prisma;
