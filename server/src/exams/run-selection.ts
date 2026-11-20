import { BadRequestException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service';
export type RunSelection={history:'current'|'all';attemptNo?:number};
export function parseRunSelection(history?:string,attemptNo?:string):RunSelection{
  if(history!==undefined&&!['current','all'].includes(history))throw new BadRequestException('Invalid history scope');
  const number=attemptNo?Number(attemptNo):undefined;
  if(number!==undefined&&(!Number.isInteger(number)||number<1||number>1000))throw new BadRequestException('Invalid attempt number');
  return {history:(history??'current') as 'current'|'all',...(number?{attemptNo:number}:{})};
}
export async function selectWritingRuns(db:PrismaService,where:Prisma.ExamSessionWhereInput,selection?:RunSelection):Promise<Prisma.ExamSessionWhereInput>{
  if(!selection||selection.history==='all'&&!selection.attemptNo)return where;
  if(selection.attemptNo)return {AND:[where,{attemptNo:selection.attemptNo}]};
  const rows=await db.examSession.findMany({where,select:{id:true,studentId:true,examId:true,classId:true,attemptNo:true},orderBy:[{attemptNo:'desc'},{id:'desc'}],take:20001});
  if(rows.length>20000)throw new BadRequestException('Too many runs; narrow the class, assessment or date filter');
  const latest=new Map<string,number>();for(const row of rows){const key=`${row.studentId}:${row.examId}:${row.classId??'legacy'}`;if(!latest.has(key))latest.set(key,row.id);}
  return {AND:[where,{id:{in:[...latest.values()]}}]};
}
