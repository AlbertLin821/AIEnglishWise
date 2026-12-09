const assert = require('node:assert/strict');
const fs = require('node:fs');
const bcrypt = require('/app/server/node_modules/bcryptjs');

async function main() {
  const platform = process.argv[2];
  assert(['writing', 'speaking'].includes(platform));
  const url = new URL(process.env.DATABASE_URL);
  assert(url.hostname === 'postgres' && url.pathname === '/' + platform);
  const accounts = JSON.parse(fs.readFileSync('/run/outwise-bootstrap.json'))[platform];
  const writing = platform === 'writing';
  const { PrismaClient } = require(writing ? '/app/server/node_modules/@prisma/client' : '/app/speaking/apps/api/node_modules/@prisma/client');
  const db = writing ? new PrismaClient({adapter: new (require('/app/server/node_modules/@prisma/adapter-pg').PrismaPg)({connectionString:url.href})}) : new PrismaClient();
  try {
    const users = writing ? db.teacher : db.user;
    for (const role of ['admin','teacher']) {
      const {email,password} = accounts[role];
      assert.equal(email, role + '@' + platform + '.outwise.local');
      const user = await users.findUnique({where:{email}});
      if (!user) continue; // Bootstrap creates accounts in a fresh database.
      assert.equal(user.role.toLowerCase(), role);
      if (!await bcrypt.compare(password,user.passwordHash))
        await users.update({where:{email},data:{passwordHash:await bcrypt.hash(password,12),authVersion:{increment:1}}});
    }
  } finally { await db.$disconnect(); }
}
main().catch(error => {console.error(error.message);process.exitCode=1;});
