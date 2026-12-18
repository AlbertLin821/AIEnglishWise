import { Body, Controller, ForbiddenException, Module, Post, ServiceUnavailableException, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';
import { AUTHORING_TASK_TYPES, type AuthUser, type TaskType } from '@speakingwise/shared';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { requireBankEditor } from './bank-access.js';
import { draftSystemPrompt, draftToTask, TASK_DRAFT_PROMPT_VERSION } from './task-draft.js';

const draftInput = z.object({
  examId: z.string().uuid(),
  taskType: z.enum(AUTHORING_TASK_TYPES as unknown as [TaskType, ...TaskType[]]),
  level: z.enum(['A1', 'A2', 'B1', 'B2', 'C1', 'C2']),
  keywords: z.string().trim().min(1).max(4000),
}).strict();

@UseGuards(JwtAuthGuard)
@Controller('teaching/task-drafts')
class TaskDraftController {
  constructor(private readonly prisma: PrismaService, private readonly config: ConfigService) {}
  private unavailable(code: string) { return new ServiceUnavailableException({ code, message: 'Question generation is unavailable; try again or enter the question yourself' }); }

  private async complete(system: string, user: string): Promise<{ raw: string; model: string }> {
    const nkust = this.config.get<string>('NKUST_AI_API_KEY')?.trim(), openai = this.config.get<string>('OPENAI_API_KEY')?.trim(), gemini = this.config.get<string>('GEMINI_API_KEY')?.trim();
    if (nkust || openai) {
      const base = (nkust ? this.config.get<string>('NKUST_AI_BASE_URL') || 'https://www.iai.nkust.edu.tw/aihub/v1' : this.config.get<string>('OPENAI_BASE_URL') || 'https://api.openai.com/v1').replace(/\/+$/, '');
      const model = (nkust ? this.config.get<string>('NKUST_AI_MODEL') : this.config.get<string>('OPENAI_MODEL')) || 'gpt-5-mini';
      const response = await fetch(`${base}/chat/completions`, { method: 'POST', headers: { Authorization: `Bearer ${nkust || openai}`, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(90000), body: JSON.stringify({ model, messages: [{ role: 'system', content: system }, { role: 'user', content: user }], response_format: { type: 'json_object' }, max_completion_tokens: 4096 }) }).catch(() => null);
      if (!response?.ok) throw this.unavailable('DRAFT_PROVIDER_ERROR');
      const payload = await response.json() as { choices?: Array<{ message?: { content?: string } }> };
      return { raw: payload.choices?.[0]?.message?.content ?? '', model };
    }
    if (gemini) {
      const model = this.config.get<string>('GEMINI_MODEL') || 'gemini-2.5-flash';
      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, { method: 'POST', headers: { 'x-goog-api-key': gemini, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(90000), body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: user }] }], generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 4096 } }) }).catch(() => null);
      if (!response?.ok) throw this.unavailable('DRAFT_PROVIDER_ERROR');
      const payload = await response.json() as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
      return { raw: payload.candidates?.[0]?.content?.parts?.map(part => part.text ?? '').join('') ?? '', model };
    }
    throw this.unavailable('AI_UNAVAILABLE');
  }

  @Post()
  async create(@CurrentUser() user: AuthUser, @Body(new ZodValidationPipe(draftInput)) body: z.infer<typeof draftInput>) {
    if (!['TEACHER', 'ADMIN'].includes(user.role ?? '')) throw new ForbiddenException('Teacher access required');
    await requireBankEditor(this.prisma, user, body.examId);
    // A model occasionally drops a required field, so one retry is worth it before giving up.
    for (let attempt = 0; attempt < 2; attempt++) {
      const { raw, model } = await this.complete(draftSystemPrompt(body.taskType, body.level), JSON.stringify({ topicOrReferenceText: body.keywords }));
      try {
        const json = JSON.parse(raw.replace(/^```(?:json)?\s*|\s*```$/g, ''));
        return { ...draftToTask(body.taskType, json), model, promptVersion: TASK_DRAFT_PROMPT_VERSION };
      } catch { /* retry once */ }
    }
    throw this.unavailable('DRAFT_INVALID');
  }
}

@Module({ controllers: [TaskDraftController] })
export class TaskDraftModule {}
