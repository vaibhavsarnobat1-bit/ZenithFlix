require('dotenv').config();
const bcrypt = require('bcryptjs');
const prisma = require('../lib/prisma');

async function main() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const username = process.env.ADMIN_USERNAME?.trim() || 'superadmin';
  const password = process.env.ADMIN_PASSWORD;

  if (!email || !password) {
    console.error('Error: Set ADMIN_EMAIL and ADMIN_PASSWORD environment variables before running seed-admin.js');
    process.exit(1);
  }
  if (password.length < 8) {
    console.error('Error: ADMIN_PASSWORD must be at least 8 characters.');
    process.exit(1);
  }

  const hashedPassword = await bcrypt.hash(password, 10);
  const existing = await prisma.user.findUnique({ where: { email } });

  if (existing) {
    await prisma.user.update({
      where: { id: existing.id },
      data: { role: 'SUPER_ADMIN', status: 'ACTIVE', password: hashedPassword },
    });
    console.log(`[seed-admin] Updated existing user ${email} to SUPER_ADMIN.`);
  } else {
    await prisma.user.create({
      data: {
        email,
        username,
        password: hashedPassword,
        role: 'SUPER_ADMIN',
        status: 'ACTIVE',
      },
    });
    console.log(`[seed-admin] Created SUPER_ADMIN account for ${email}.`);
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
