try {
  // Load .env in local development; production Docker images inject env vars directly.
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  require('dotenv/config');
} catch {
  // dotenv is intentionally omitted from production images.
}
import { PrismaClient } from '@prisma/client';
import {
  importCareerData,
  readCareerDataset,
} from '../scripts/import-career-data';
import { seedReferenceData } from './seed-reference';
import { seedDemoData, assertDemoEnvironment, demoPassword } from './seed-demo';

export async function seedDatabase(
  db: PrismaClient,
  options: {
    demo?: boolean;
    initialOnly?: boolean;
    environment?: string;
    password?: string;
  } = {},
) {
  if (options.demo) {
    assertDemoEnvironment(options.environment ?? process.env.NODE_ENV);
    demoPassword(options.password);
  }
  // Validate the checked-in corpus before writing any initial data.
  readCareerDataset();
  const reference = await seedReferenceData(db, options.initialOnly);
  const careers = await importCareerData(db, options.initialOnly);
  const demo = options.demo ? await seedDemoData(db, options) : undefined;
  return { reference, careers, ...(demo ? { demo } : {}) };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  if (
    args.length > 1 ||
    args.some((arg) => arg !== '--demo' && arg !== '--init')
  ) {
    console.error('Usage: seed.ts [--demo | --init]');
    process.exitCode = 1;
  } else {
    const db = new PrismaClient();
    seedDatabase(db, {
      demo: args.includes('--demo'),
      initialOnly: args.includes('--init'),
      password: process.env.SEED_DEMO_PASSWORD,
    })
      .then((result) => console.log(JSON.stringify(result, null, 2)))
      .catch(() => {
        console.error(
          'Seed failed. Check configuration/data and rerun; existing records are not reset.',
        );
        process.exitCode = 1;
      })
      .finally(() => db.$disconnect());
  }
}
