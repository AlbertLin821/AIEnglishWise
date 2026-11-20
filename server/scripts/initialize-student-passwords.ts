import 'dotenv/config';
import { PrismaService } from '../src/prisma/prisma.service';
import * as bcrypt from 'bcryptjs';
import { DEFAULT_STUDENT_PASSWORD } from '../src/auth/auth.service';

async function main() {
  const prisma = new PrismaService();
  try {
    const count = await prisma.student.count({ where: { passwordHash: null, deletedAt: null } });
    if (!process.argv.includes('--apply')) {
      console.log(`Students without an initialized password: ${count}. Use --apply to initialize only these accounts.`);
      return;
    }
    let initialized = 0;
    while (true) {
      const batch = await prisma.student.findMany({ where: { passwordHash: null, deletedAt: null }, select: { id: true, studentId: true }, take: 25 });
      if (!batch.length) break;
      for (const student of batch) {
        const passwordHash = await bcrypt.hash(DEFAULT_STUDENT_PASSWORD, 12);
        const result = await prisma.student.updateMany({ where: { id: student.id, passwordHash: null, deletedAt: null },
          data: { passwordHash, accountKey: student.studentId, authVersion: { increment: 1 } } });
        initialized += result.count;
      }
    }
    console.log(`Initialized ${initialized} accounts. Existing passwords were not changed.`);
  } finally { await prisma.onModuleDestroy(); }
}

main().catch(() => { console.error('Student password initialization failed.'); process.exitCode = 1; });
