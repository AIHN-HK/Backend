import { writeFileSync } from 'node:fs';
import { readCareerDataset } from './import-career-data';
import {
  codes,
  defaultWeights,
  rankCareers,
  rankHollandCareers,
  ScoringCareer,
  Vector,
  algorithmVersion,
} from '../src/modules/career/domain/scoring';

// Synthetic input probes using real sourced occupation vectors. These are not expert labels.
const dataset = readCareerDataset();
const careers = dataset.careers as ScoringCareer[];
const rows = codes.map((code, index) => {
  const riasec = Object.fromEntries(
    codes.map((c) => [c, c === code ? 100 : 20]),
  ) as Vector;
  const profile = {
    skills: dataset.skills.map((s, i) => ({ skillId: s.id, level: i % 6 })),
    interests: { ...riasec },
  };
  const hybrid = rankCareers(riasec, profile, careers);
  const holland = rankHollandCareers(riasec, profile, careers);
  const withoutProfile = rankHollandCareers(
    riasec,
    { interests: null, skills: [] },
    careers,
  );
  const neighbor = codes[(index + 1) % codes.length];
  const changed = { ...riasec, [neighbor]: riasec[neighbor] + 10 };
  const sensitivity = rankHollandCareers(changed, profile, careers);
  const overlap = (a: typeof hybrid, b: typeof hybrid) =>
    a
      .slice(0, 10)
      .filter((x) => b.slice(0, 10).some((y) => y.careerId === x.careerId))
      .length / 10;
  return {
    probe: `synthetic-${code}`,
    hybridTop10: hybrid.slice(0, 10).map((r) => r.careerId),
    riasecOnlyTop10: holland.map((r) => r.careerId),
    overlapWithLegacyHybrid: overlap(holland, hybrid),
    overlapWithoutProfile: overlap(holland, withoutProfile),
    overlapAfterTenPointPerturbation: overlap(holland, sensitivity),
  };
});
const report = {
  algorithmVersion,
  legacyWeights: defaultWeights,
  dataset: dataset.version,
  careers: careers.length,
  method:
    'Synthetic sensitivity/ablation only; no accuracy, Precision@K or nDCG without expert relevance labels.',
  rows,
};
const output = JSON.stringify(report, null, 2) + '\n';
if (process.argv.includes('--write'))
  writeFileSync('data/ranking-evaluation.json', output);
console.log(output);
