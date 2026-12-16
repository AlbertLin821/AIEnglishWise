import 'dotenv/config';
import { PrismaService } from '../src/prisma/prisma.service';
import * as bcrypt from 'bcryptjs';
import { studentPassword } from '../src/auth/student-password';

async function main() {
  const prisma = new PrismaService();
  try {
    const count = await prisma.student.count({ where: { passwordHash: null, deletedAt: null } });
    if (!process.argv.includes('--apply')) {
      console.log(`Students without an initialized password: ${count}. Use --apply with STUDENT_ACCOUNT and STUDENT_INITIAL_PASSWORD for one account.`);
      return;
    }
    const studentId = process.env.STUDENT_ACCOUNT?.trim();
    if (!studentId) throw new Error('Missing student account');
    const passwordHash = await bcrypt.hash(studentPassword(process.env.STUDENT_INITIAL_PASSWORD), 12);
    const student = await prisma.student.findFirstOrThrow({
      where: { studentId, passwordHash: null, deletedAt: null }, select: { id: true },
    });
    const result = await prisma.student.updateMany({
      where: { id: student.id, passwordHash: null, deletedAt: null },
      data: { passwordHash, accountKey: studentId, authVersion: { increment: 1 } },
    });
    console.log(`Initialized ${result.count} accounts. Existing passwords were not changed.`);
  } finally { await prisma.onModuleDestroy(); }
}

main().catch(() => { console.error('Student password initialization failed.'); process.exitCode = 1; });
