import { GoogleGenAI } from '@google/genai';
import type { FileAnalyzer } from '../../application/ports.ts';
import { CURRICULUM_GRADE_LABELS } from '../../domain/curriculum.ts';
import { GeminiUpstreamError } from '../../domain/errors.ts';

const MAX_CONTENT_CHARS = 4_000;

const ANALYSIS_INSTRUCTION = [
  'إنت بتساعد مدرّسة ابتدائي تفهم ملف رفعه طالب (صورة واجب، صفحة من كتاب، ورقة امتحان، أو PDF، سواء بالعربي أو بالإنجليزي).',
  'اكتب بالترتيب:',
  '1) نوع الملف والمادة اللي باينة (عربي أو إنجليزي).',
  '2) النص أو الأسئلة الموجودة فيه بالظبط زي ما هي (لو طويل لخّصه في نقاط). لو فيه أسئلة أو نصوص بالإنجليزي انقلها بالإنجليزي زي ما هي من غير ما تترجمها.',
  '3) أي رسومات أو أشكال مهمة للفهم في جملة واحدة.',
  'ما تحلّش الأسئلة. لو المحتوى غير لائق للأطفال اكتب «محتوى غير مناسب» بس.',
  'اكتب نص عادي من غير markdown.',
].join('\n');

/** Driven adapter: reads an uploaded image/PDF/text with Gemini and returns its content as text. */
export function createFileAnalyzer(config: { readonly apiKey: string; readonly model: string }): FileAnalyzer {
  const ai = new GoogleGenAI({ apiKey: config.apiKey });

  return {
    async analyze(file, grade) {
      const gradeLine = grade ? `الطالب في ${CURRICULUM_GRADE_LABELS[grade]}.` : '';
      try {
        const response = await ai.models.generateContent({
          model: config.model,
          contents: [
            {
              role: 'user',
              parts: [
                { inlineData: { mimeType: file.mimeType, data: Buffer.from(file.bytes).toString('base64') } },
                { text: `${gradeLine}\nاسم الملف: ${file.fileName}` },
              ],
            },
          ],
          config: { systemInstruction: ANALYSIS_INSTRUCTION },
        });
        const text = response.text?.trim();
        if (!text) {
          throw new GeminiUpstreamError('The file could not be read.');
        }
        return text.length > MAX_CONTENT_CHARS ? `${text.slice(0, MAX_CONTENT_CHARS)}…` : text;
      } catch (error) {
        if (error instanceof GeminiUpstreamError) {
          throw error;
        }
        const message = error instanceof Error ? error.message : 'File analysis failed.';
        throw new GeminiUpstreamError(`File analysis error: ${message}`);
      }
    },
  };
}
