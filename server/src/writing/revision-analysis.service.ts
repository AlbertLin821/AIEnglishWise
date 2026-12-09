import { reserveCredit, spendCredit } from '../teachers/ai-credits';
import { BadRequestException, ConflictException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import type { TeacherActor } from '../auth/access';
import { ensureSessionAccess } from '../auth/session-access';
import { alignParagraphs, paragraphs, RevisionAnalysisProvider, REVISION_ANALYSIS_PROMPT } from './revision-analysis.provider';
import type { WritingRevisionAnalysis } from '@prisma/client';
export type AnalysisRequest = {requestId:string;fromKey:string;toKey:string;locale:'en'|'zh-TW'};
@Injectable()
export class RevisionAnalysisService {
  constructor(private readonly db:PrismaService,private readonly provider:RevisionAnalysisProvider){}
  private visible(row:WritingRevisionAnalysis) {
    const result=row.result as {vectors?:unknown;[key:string]:unknown}|null;
    const { vectors:_vectors,...visible }=result??{};
    const {inputHash:_hash,leaseUntil:_lease,...rest}=row;
    return {...rest,result:result?visible:null};
  }
  private async text(sessionId:number,questionId:number,key:string){
    const where={sessionId,questionId};
    if(key==='current'){const row=await this.db.answer.findUnique({where:{sessionId_questionId:where},select:{content:true}});if(row)return row.content??'';}
    const match=/^(snapshot|revision|score):([1-9][0-9]*)$/.exec(key);
    if(match){const id=Number(match[2]);
      if(match[1]==='snapshot'){const row=await this.db.writingSnapshot.findFirst({where:{...where,id,serverRecorded:true},select:{content:true}});if(row)return row.content??'';}
      if(match[1]==='revision'){const row=await this.db.aiRevisionAttempt.findFirst({where:{...where,id},select:{inputContent:true}});if(row)return row.inputContent;}
      if(match[1]==='score'){const row=await this.db.aiUsageLog.findFirst({where:{...where,id,featureType:'ai_score'},select:{inputContent:true}});if(row?.inputContent!==null&&row?.inputContent!==undefined)return row.inputContent;}
    }
    throw new NotFoundException('請選擇此題由伺服器保存的稿件版次');
  }
  async list(actor:TeacherActor,sessionId:number,questionId:number){
    await ensureSessionAccess(this.db,actor,sessionId);
    return (await this.db.writingRevisionAnalysis.findMany({where:{sessionId,questionId},orderBy:{createdAt:'desc'},take:50})).map(row=>this.visible(row));
  }
  async analyze(actor:TeacherActor,sessionId:number,questionId:number,body:AnalysisRequest){
    await ensureSessionAccess(this.db,actor,sessionId);
    const old=await this.db.writingRevisionAnalysis.findUnique({where:{id:body.requestId}});
    if(old&&(old.sessionId!==sessionId||old.questionId!==questionId||old.requestedBy!==actor.id||old.fromKey!==body.fromKey||old.toKey!==body.toKey||old.locale!==body.locale))throw new ConflictException('分析請求識別碼已用於其他內容');
    if(old?.status==='complete')return this.visible(old);
    const from=old?.fromContent??await this.text(sessionId,questionId,body.fromKey),to=old?.toContent??await this.text(sessionId,questionId,body.toKey);
    if(from.length+to.length>60000)throw new BadRequestException('兩稿合計上限為 60,000 字元，請縮小分析範圍');
    const before=paragraphs(from),after=paragraphs(to);
    if(before.length>30||after.length>30||!before.length&&!after.length)throw new BadRequestException('每稿最多分析 30 段，且至少一稿須有內容');
    const hash=createHash('sha256').update(JSON.stringify([from,to,body.locale])).digest('hex');
    const hold = await this.db.$transaction(async tx=>{
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${body.requestId}))`;
      const existing=await tx.writingRevisionAnalysis.findUnique({where:{id:body.requestId}});
      if(existing&&(existing.sessionId!==sessionId||existing.questionId!==questionId||existing.requestedBy!==actor.id||existing.fromKey!==body.fromKey||existing.toKey!==body.toKey||existing.locale!==body.locale))throw new ConflictException('分析請求識別碼已用於其他內容');
      if(existing?.leaseUntil&&existing.leaseUntil>new Date())throw new ConflictException('此分析請求處理中，請稍後查詢原請求');
      if(existing?.status==='complete')return null;
      const active=await tx.writingRevisionAnalysis.count({where:{requestedBy:actor.id,status:'pending',leaseUntil:{gt:new Date()},id:{not:body.requestId}}});
      if(active>=2)throw new BadRequestException('已有兩筆分析處理中，請稍後再試');
      const data={status:'pending',errorCode:null,leaseUntil:new Date(Date.now()+300000)};
      if(existing)await tx.writingRevisionAnalysis.update({where:{id:existing.id},data});
      else await tx.writingRevisionAnalysis.create({data:{id:body.requestId,sessionId,questionId,requestedBy:actor.id,fromKey:body.fromKey,toKey:body.toKey,locale:body.locale,inputHash:hash,fromContent:from,toContent:to,promptVersion:REVISION_ANALYSIS_PROMPT,...data}});
      return reserveCredit(tx,actor.id);
    });
    const cached=await this.db.writingRevisionAnalysis.findUniqueOrThrow({where:{id:body.requestId}});if(cached.status==='complete')return this.visible(cached);
    try{
      const embedding=await this.provider.embeddings([...before,...after]),alignment=alignParagraphs(before,after,embedding.vectors),analysis=await this.provider.classify(before,after,alignment,body.locale);
      const row=await this.db.$transaction(async tx=>{
        await spendCredit(tx,actor.id,hold);
        return tx.writingRevisionAnalysis.update({where:{id:body.requestId},data:{status:'complete',model:analysis.model,embeddingModel:embedding.model,leaseUntil:null,errorCode:null,result:{version:'writing-semantic-v1',alignmentMethod:'greedy_one_to_one_cosine_v1',alignment,changes:analysis.changes,confidenceCalibration:'not_calibrated',researchValidation:'not_validated',similarityThresholds:null,inputHash:hash,vectors:embedding.vectors}}});
      });
      return this.visible(row);
    }catch{
      if(hold)await this.db.teacherCreditHold.deleteMany({where:{id:hold}});
      const committed=await this.db.writingRevisionAnalysis.findUnique({where:{id:body.requestId}});if(committed?.status==='complete')return this.visible(committed);
      await this.db.writingRevisionAnalysis.updateMany({where:{id:body.requestId,status:'pending'},data:{status:'failed',leaseUntil:null,errorCode:'ANALYSIS_UNAVAILABLE'}});
      throw new ServiceUnavailableException('修改分析暫時無法取得，已保留原稿與請求，可重試同一請求');
    }
  }
}
