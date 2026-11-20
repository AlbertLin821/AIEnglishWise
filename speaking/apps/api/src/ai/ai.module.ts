import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { createAiGateway, type AiGateway } from '@speakingwise/ai';

@Global()
@Module({
  providers: [
    {
      provide: 'AI_GATEWAY',
      inject: [ConfigService],
      useFactory: (config: ConfigService): AiGateway =>
        createAiGateway({
          nkustApiKey: config.get<string>('NKUST_AI_API_KEY'),
          nkustModel: config.get<string>('NKUST_AI_MODEL'),
          nkustBaseUrl: config.get<string>('NKUST_AI_BASE_URL'),
          nkustTranscriptionModel: config.get<string>('NKUST_TRANSCRIPTION_MODEL'),
          provider: config.get<'auto' | 'gemini' | 'openai'>('AI_PROVIDER', 'auto'),
          geminiApiKey: config.get<string>('GEMINI_API_KEY') || undefined,
          geminiModel: config.get<string>('GEMINI_MODEL', 'gemini-2.5-flash'),
          openaiApiKey: config.get<string>('OPENAI_API_KEY') || undefined,
          openaiModel: config.get<string>('OPENAI_MODEL') || undefined,
          openaiTranscriptionModel: config.get<string>('OPENAI_TRANSCRIPTION_MODEL') || undefined,
          openaiBaseUrl: config.get<string>('OPENAI_BASE_URL') || undefined,
        }),
    },
  ],
  exports: ['AI_GATEWAY'],
})
export class AiModule {}
