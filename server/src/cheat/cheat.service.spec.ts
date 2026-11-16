import { CheatService } from './cheat.service';

describe('input method observations', () => {
  function setup() {
    const rows: any[] = [];
    const db: any = {
      cheatLog: {
        findFirst: jest.fn(async () => null),
        count: jest.fn(async ({ where }) => rows.filter(row => row.resolution === 'warning' && (!where.eventType || row.eventType === where.eventType)).length),
        create: jest.fn(async ({ data }) => { const row = { id: rows.length + 1, ...data }; rows.push(row); return row; }),
      },
      examSession: { update: jest.fn() },
    };
    return { db, service: new CheatService(db) };
  }
  it('never pauses repeated IME attempts or uses them against other warning thresholds', async () => {
    const { db, service } = setup();
    for (let index = 0; index < 8; index++) {
      expect(await service.logCheatEvent(1, 'chinese_input', { action: 'repeat_attempt' })).toMatchObject({ action: 'warn', observationOnly: true });
    }
    expect(db.examSession.update).not.toHaveBeenCalled();
    expect(await service.logCheatEvent(1, 'grammar_extension')).toMatchObject({ action: 'warn', warningNumber: 1 });
    expect(await service.logCheatEvent(1, 'grammar_extension')).toMatchObject({ action: 'warn', warningNumber: 2 });
    expect(await service.logCheatEvent(1, 'grammar_extension')).toMatchObject({ action: 'paused' });
    expect(db.examSession.update).toHaveBeenCalledTimes(1);
  });
});
