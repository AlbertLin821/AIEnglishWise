import { StudentsService } from './students.service';
import { StudentsController } from './students.controller';

describe('staff student directory', () => {
  function setup() {
    const student = { findMany: jest.fn().mockResolvedValue([]), count: jest.fn().mockResolvedValue(42) };
    const service = new StudentsService({ student } as never, {} as never, {} as never);
    return { student, controller: new StudentsController(service) };
  }

  it('uses the same teaching scope for hits, counts and membership labels', async () => {
    const { student, controller } = setup();
    const result = await controller.directory({ user: { role: 'teacher', id: 12 } }, '  Ming  ', '2');
    const active = { removedAt: null, class: { deletedAt: null, teachers: { some: { teacherId: 12 } } } };
    const filter = { contains: 'Ming', mode: 'insensitive' };
    const where = {
      deletedAt: null,
      classes: { some: active },
      OR: [{ name: filter }, { studentId: filter }, { schoolName: filter }],
    };
    expect(result).toEqual({ items: [], total: 42 });
    expect(student.count).toHaveBeenCalledWith({ where });
    const query = student.findMany.mock.calls[0][0];
    expect(query).toMatchObject({ where, skip: 20, take: 20, select: { classes: { where: active } } });
    expect(Object.keys(query.select).sort()).toEqual(['classes', 'id', 'name', 'schoolName', 'studentId']);
  });

  it('includes students without active memberships for administrators only', async () => {
    const { student, controller } = setup();
    await controller.directory({ user: { role: 'admin', id: 11 } });
    expect(student.count).toHaveBeenCalledWith({ where: { deletedAt: null } });
    expect(student.findMany.mock.calls[0][0].select.classes.where).toEqual({
      removedAt: null,
      class: { deletedAt: null },
    });
  });

  it('rejects invalid page and search input before querying', () => {
    const { student, controller } = setup();
    const actor = { user: { role: 'admin', id: 1 } };
    for (const page of ['0', '-1', '0.5', '100001', 'bad'])
      expect(() => controller.directory(actor, '', page)).toThrow();
    expect(() => controller.directory(actor, 'a'.repeat(255))).toThrow();
    expect(student.findMany).not.toHaveBeenCalled();
  });
});
