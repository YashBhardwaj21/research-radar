import { PrismaClient } from '@prisma/client';
import { Pool } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { embeddingProfile, TEST_EMBEDDING_PROFILE_ID } from '../src/core/embeddingProfile';

const dbUrl = process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/research_radar';

// Refuse to seed dummy vectors into non-test databases
const isTestEnv = process.env.NODE_ENV === 'test' || /test/i.test(dbUrl);
if (!isTestEnv) {
  throw new Error(
    'Refusing to run prisma/seed-test.ts against a non-test database. Set NODE_ENV=test or use a test database.'
  );
}

const pool = new Pool({ connectionString: dbUrl });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

async function main() {
  console.log('Seeding test database...');

  const arxiv = await prisma.source.upsert({
    where: { name: 'arxiv' },
    update: {},
    create: { name: 'arxiv' },
  });

  await prisma.source.upsert({
    where: { name: 'pubmed' },
    update: {},
    create: { name: 'pubmed' },
  });

  const author = await prisma.author.upsert({
    where: { name: 'Test Author' },
    update: {},
    create: { name: 'Test Author' },
  });

  const paper = await prisma.paper.upsert({
    where: { url: 'https://arxiv.org/abs/0000.00000' },
    update: {},
    create: {
      title: 'Test Quantum Paper',
      abstract: 'This is a seeded test paper.',
      url: 'https://arxiv.org/abs/0000.00000',
      sourceId: arxiv.id,
      embeddingStatus: 'GENERATED',
      embeddingModel: 'mock-test',
      embeddingProfileId: TEST_EMBEDDING_PROFILE_ID,
      authors: {
        create: [{ authorId: author.id }],
      },
    },
  });

  // Deterministic 1024-d mock vector tagged exclusively with TEST_EMBEDDING_PROFILE_ID
  const vectorStr = `[${Array(embeddingProfile.dimensions).fill(0.1).join(',')}]`;
  await prisma.$executeRawUnsafe(
    `UPDATE "Paper" SET "embedding" = $1::vector, "embeddingModel" = $2, "embeddingProfileId" = $3, "embeddingStatus" = 'GENERATED' WHERE "id" = $4`,
    vectorStr,
    'mock-test',
    TEST_EMBEDDING_PROFILE_ID,
    paper.id
  );

  console.log('Test database seeded successfully.');
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    throw e;
  });
