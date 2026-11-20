import { AppService } from './app.service';
describe('dashboard class isolation',()=>{
  it('scopes every statistic and review log to session class, and does not invent health logs',async()=>{
    const db:any={teacherClass:{findMany:jest.fn().mockResolvedValue([{classId:3}])},examSession:{findMany:jest.fn().mockResolvedValue([]),count:jest.fn().mockResolvedValue(0)},cheatLog:{count:jest.fn().mockResolvedValue(0)}};
    const result=await new AppService(db).getDashboardStats({id:7,role:'teacher'});
    expect(result.recentLogs).toEqual([]);
    for(const [query] of [...db.examSession.findMany.mock.calls,...db.examSession.count.mock.calls])expect(query.where).toEqual(expect.objectContaining({OR:expect.arrayContaining([{classId:{in:[3]}}])}));
    expect(db.cheatLog.count).toHaveBeenCalledWith(expect.objectContaining({where:expect.objectContaining({session:expect.objectContaining({OR:expect.any(Array)})})}));
  });
});
