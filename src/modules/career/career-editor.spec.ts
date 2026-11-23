import 'reflect-metadata';
import { CareerService } from './career.service';
import { CareerRepository } from './career.repository';

describe('career publishing rules', () => {
  const input = {
    title: 'Nghề nội bộ',
    description: 'Mô tả',
    sourceKind: 'internal' as const,
    sourceVersion: 'Biên tập nội bộ',
    skills: [],
    tasks: [],
    riasec: { R: 1, I: 7, A: 2, S: 1, E: 2, C: 3 },
  };
  const service = new CareerService({} as CareerRepository);
  it('rejects flat interest vectors before publication', async () => {
    await expect(
      service.updateCareer(
        '15-1252.00',
        {
          ...input,
          revision: 1,
          active: true,
          riasec: { R: 1, I: 1, A: 1, S: 1, E: 1, C: 1 },
        },
        1,
      ),
    ).rejects.toThrow('RIASEC');
  });
  it('rejects external sources without a URL', async () => {
    await expect(
      service.createCareer({ ...input, sourceKind: 'external' }, 1),
    ).rejects.toThrow('nguồn HTTPS');
  });
  it('rejects duplicate skill requirements', async () => {
    const skill = { skillId: 'programming', importance: 3, level: 2 };
    await expect(
      service.createCareer({ ...input, skills: [skill, skill] }, 1),
    ).rejects.toThrow('bị trùng');
  });
});
