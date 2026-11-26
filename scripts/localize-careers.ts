import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';

const VIETNAMESE_CHAR_RE =
  /[àáảãạăắằẳẵặâấầẩẫậđèéẻẽẹêếềểễệìíỉĩịòóỏõọôốồổỗộơớờởỡợùúủũụưứừửữựỳýỷỹỵ]/i;

function loadAiEnv(): { baseUrl: string; model: string; apiKey: string } {
  const envPath = resolve(__dirname, '../../AI-service/.env');
  const raw = readFileSync(envPath, 'utf8');
  const map = new Map<string, string>();
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    map.set(key, val);
  }
  const baseUrl = (map.get('OPENAI_BASE_URL') || '').replace(/\/+$/, '');
  const model = map.get('OPENAI_MODEL') || '';
  const apiKey = map.get('OPENAI_API_KEY') || '';
  if (!baseUrl || !model || !apiKey) {
    throw new Error('Missing OPENAI_BASE_URL / OPENAI_MODEL / OPENAI_API_KEY in AI-service/.env');
  }
  return { baseUrl, model, apiKey };
}

type CareerRow = { id: string; title: string; description: string };

async function translateBatch(
  ai: { baseUrl: string; model: string; apiKey: string },
  batch: CareerRow[],
): Promise<CareerRow[]> {
  const prompt = [
    'Dịch danh sách nghề nghiệp O*NET sau sang tiếng Việt tự nhiên, chuẩn xác, dễ hiểu cho học sinh THPT Việt Nam.',
    'Yêu cầu:',
    '- Giữ nguyên trường "id".',
    '- "title": tên nghề tiếng Việt ngắn gọn, rõ ràng (viết hoa chữ cái đầu).',
    '- "description": mô tả công việc bằng tiếng Việt súc tích (1-2 câu, giữ đúng nghĩa gốc).',
    '- Chỉ trả về JSON array hợp lệ dạng [{"id":"...","title":"...","description":"..."}], không thêm markdown hay giải thích.',
    '',
    JSON.stringify(batch),
  ].join('\n');

  const res = await fetch(`${ai.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${ai.apiKey}`,
    },
    body: JSON.stringify({
      model: ai.model,
      temperature: 0.2,
      messages: [
        {
          role: 'system',
          content:
            'You are a precise English-to-Vietnamese career taxonomy translator. Output only valid JSON.',
        },
        { role: 'user', content: prompt },
      ],
    }),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`AI API ${res.status}: ${text.slice(0, 200)}`);
  }

  const json = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  let content = json.choices?.[0]?.message?.content?.trim() ?? '';
  if (content.startsWith('```')) {
    content = content.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  }
  const parsed = JSON.parse(content) as unknown;
  if (!Array.isArray(parsed)) {
    throw new Error('AI response is not a JSON array');
  }
  const byId = new Map(batch.map((c) => [c.id, c]));
  const out: CareerRow[] = [];
  for (const item of parsed) {
    if (
      item &&
      typeof item === 'object' &&
      typeof (item as CareerRow).id === 'string' &&
      typeof (item as CareerRow).title === 'string' &&
      typeof (item as CareerRow).description === 'string' &&
      byId.has((item as CareerRow).id)
    ) {
      const title = (item as CareerRow).title.trim();
      const description = (item as CareerRow).description.trim();
      if (title && description) {
        out.push({ id: (item as CareerRow).id, title, description });
      }
    }
  }
  return out;
}

async function main() {
  const ai = loadAiEnv();
  const prisma = new PrismaClient();
  try {
    const all = await prisma.career.findMany({
      select: { id: true, title: true, description: true },
      orderBy: { id: 'asc' },
    });
    const pending = all.filter(
      (c) => !VIETNAMESE_CHAR_RE.test(c.title) || !VIETNAMESE_CHAR_RE.test(c.description),
    );
    console.log(`Total careers: ${all.length}, needing Vietnamese localization: ${pending.length}`);
    if (pending.length === 0) return;

    const batchSize = 20;
    const batches: CareerRow[][] = [];
    for (let i = 0; i < pending.length; i += batchSize) {
      batches.push(pending.slice(i, i + batchSize));
    }

    let updatedCount = 0;
    let failedBatches = 0;
    const concurrency = 4;

    for (let i = 0; i < batches.length; i += concurrency) {
      const slice = batches.slice(i, i + concurrency);
      await Promise.all(
        slice.map(async (batch, offset) => {
          const idx = i + offset + 1;
          try {
            const translated = await translateBatch(ai, batch);
            if (translated.length > 0) {
              await prisma.$transaction(
                translated.map((item) =>
                  prisma.career.update({
                    where: { id: item.id },
                    data: { title: item.title, description: item.description },
                  }),
                ),
              );
              updatedCount += translated.length;
            }
            console.log(`Batch ${idx}/${batches.length}: updated ${translated.length}/${batch.length}`);
          } catch (err) {
            failedBatches++;
            console.error(`Batch ${idx}/${batches.length} failed:`, err instanceof Error ? err.message : err);
          }
        }),
      );
    }

    console.log(`Done. Updated ${updatedCount} careers. Failed batches: ${failedBatches}.`);
  } finally {
    await prisma.$disconnect();
  }
}

void main();
