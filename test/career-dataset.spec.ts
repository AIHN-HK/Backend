import {
  readCareerDataset,
  importCareerData,
} from '../scripts/import-career-data';
it('does not overwrite an existing edited occupation during seed import', async () => {
  const existing = { id: '15-1252.00', revision: 2, title: 'Nghề đã biên tập' };
  const writes: unknown[] = [];
  const tx = {
    $executeRaw: async () => 0,
    skill: { upsert: async () => ({}) },
    career: {
      findUnique: async () => existing,
      upsert: async (input: unknown) => {
        writes.push(input);
      },
    },
  };
  await importCareerData({
    $transaction: async (work: (value: unknown) => unknown) => work(tx),
  } as never);
  expect(writes).toEqual([]);
});
it('loads the pinned, checksum-verified sourced catalog with valid six-dimensional profiles', () => {
  const data = readCareerDataset();
  expect(data.careers).toHaveLength(923);
  expect(data.skills).toHaveLength(35);
  expect(data.careers.find((c) => c.id === '15-1252.00')?.title).toBe(
    'Software Developers',
  );
});
