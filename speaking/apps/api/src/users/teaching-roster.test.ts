import { describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '@speakingwise/shared';
import { TeachingService } from './teaching.module.js';

describe('class membership boundaries', () => {
  const actor = { id: 'teacher', role: 'ADMIN' } as AuthUser;
  function setup() {
    const classroom = { id: 'alpha', teacherId: 'teacher', members: [{ userId: 'one', removedAt: null }] };
    const classMember = { updateMany: vi.fn(), upsert: vi.fn() };
    const speakingClass = {
      findFirst: vi.fn().mockResolvedValue(classroom),
      update: vi.fn().mockResolvedValue(classroom),
    };
    const service = new TeachingService({
      speakingClass,
      $transaction: (fn: (tx: unknown) => unknown) => fn({ speakingClass, classMember }),
    } as never);
    return { service, classMember, speakingClass };
  }
  it('leaves enrollment alone on class settings changes', async () => {
    const { service, classMember, speakingClass } = setup();
    await service.saveClass(actor, { name: 'New name' }, 'alpha');
    expect(speakingClass.update).toHaveBeenCalledOnce();
    expect(classMember.updateMany).not.toHaveBeenCalled();
    expect(classMember.upsert).not.toHaveBeenCalled();
  });
  it('keeps explicit legacy roster replacement separate from an omitted roster', async () => {
    const { service, classMember } = setup();
    await service.saveClass(actor, { name: 'New name', emails: [] }, 'alpha');
    expect(classMember.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { classId: 'alpha', removedAt: null, userId: { notIn: [] } } }),
    );
  });
});
