const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');
const prisma = new PrismaClient();

async function main() {
  const hash = await bcrypt.hash('vaibhav2004', 12);
  const updated = await prisma.user.update({
    where: { email: 'admin@zenithflix.com' },
    data: { email: 'vaibhavsarnobat1@gmail.com', password: hash },
  });
  console.log('✅ Updated admin:', updated.email, '| role:', updated.role);
  await prisma.$disconnect();
}

main().catch(async (e) => {
  console.error('❌ Error:', e.message);
  await prisma.$disconnect();
  process.exit(1);
});
