import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import {
  CareerProfileInput,
  CreateGoalInput,
  CreateCareerInput,
} from './career.dto';

describe('admin career content validation', () => {
  const input = {
    title: 'Lập trình viên',
    description: 'Phát triển phần mềm',
    riasec: { R: 0, I: 7, A: 2, S: 1, E: 2, C: 3 },
    sourceKind: 'internal',
    sourceVersion: 'Biên tập nội bộ',
    tasks: [],
    skills: [],
  };
  it('accepts a complete internal draft', () => {
    expect(validateSync(plainToInstance(CreateCareerInput, input))).toEqual([]);
  });
  it.each([
    { title: ' ' },
    { riasec: null },
    { riasec: { ...input.riasec, I: 8 } },
    { riasec: { ...input.riasec, R: undefined } },
    { sourceKind: 'fake' },
    { tasks: [''] },
    { sourceUrl: 'javascript:alert(1)' },
  ])('rejects invalid content %j', (change) => {
    expect(
      validateSync(plainToInstance(CreateCareerInput, { ...input, ...change }))
        .length,
    ).toBeGreaterThan(0);
  });
});

describe('career identifiers at write boundaries', () => {
  const id = '39e618bc-40d7-4bdd-a420-9a5270b20562';
  it.each(['15-1252.00', id])(
    'accepts existing and locally created career %s',
    (careerId) => {
      expect(
        validateSync(plainToInstance(CreateGoalInput, { careerId })),
      ).toEqual([]);
      expect(
        validateSync(
          plainToInstance(CareerProfileInput, {
            revision: 0,
            skills: [],
            targetCareerId: careerId,
          }),
        ),
      ).toEqual([]);
    },
  );
  it.each(['', '../secret', 'x'.repeat(81)])(
    'rejects unsafe identifier %s',
    (careerId) => {
      expect(
        validateSync(plainToInstance(CreateGoalInput, { careerId })).length,
      ).toBeGreaterThan(0);
    },
  );
});
