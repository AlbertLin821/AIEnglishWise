import { createRequire } from 'node:module';
const require = createRequire(new URL('../apps/api/package.json', import.meta.url));
const { PrismaClient } = require('@prisma/client');
const [email, role] = process.argv.slice(2);
if (!email || !['STUDENT', 'TEACHER', 'ADMIN'].includes(role)) throw new Error('Usage: DATABASE_URL=... node scripts/set-account-role.mjs registered-email STUDENT|TEACHER|ADMIN');
if (!process.env.DATABASE_URL) throw new Error('Set DATABASE_URL explicitly to select the intended database');
const db = new PrismaClient();
try {
  const user = await db.user.findUnique({ where: { email: email.trim().toLowerCase() }, select: { id: true } });
  if (!user) throw new Error('Register the speaking account before assigning its role');
  const saved = await db.user.update({ where: { id: user.id }, data: { role }, select: { email: true, role: true } });
  console.log(saved);
} finally { await db.$disconnect(); }
