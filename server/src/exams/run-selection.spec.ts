import { parseRunSelection, selectWritingRuns } from './run-selection';
describe('writing result run selection', () => {
  it('rejects unknown scopes and invalid attempt numbers', () => {
    expect(parseRunSelection()).toEqual({ history:'current' });
    for (const value of ['0','-1','1.5','1001','x']) expect(()=>parseRunSelection('all',value)).toThrow();
    expect(()=>parseRunSelection('other')).toThrow();
  });
  it('selects latest within each authorized student, paper and class without merging classes', async () => {
    const where={classId:{in:[3,4]}};
    const db:any={examSession:{findMany:jest.fn().mockResolvedValue([
      {id:20,studentId:1,examId:2,classId:3,attemptNo:2},
      {id:19,studentId:1,examId:2,classId:4,attemptNo:1},
      {id:18,studentId:1,examId:2,classId:3,attemptNo:1},
      {id:17,studentId:2,examId:2,classId:3,attemptNo:1},
    ])}};
    expect(await selectWritingRuns(db,where,{history:'current'})).toEqual({AND:[where,{id:{in:[20,19,17]}}]});
    expect(db.examSession.findMany).toHaveBeenCalledWith(expect.objectContaining({where}));
    expect(await selectWritingRuns(db,where,{history:'all',attemptNo:1})).toEqual({AND:[where,{attemptNo:1}]});
    expect(await selectWritingRuns(db,where,{history:'all'})).toBe(where);
  });
});
