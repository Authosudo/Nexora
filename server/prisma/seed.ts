import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  console.log('NEXORA AI multi-tenant schema ready. Each Admin creates their own isolated Workspace on sign-up.');
  await prisma.$connect();
  const count = await prisma.workspace.count();
  console.log(`Existing workspaces: ${count}`);
}

main()
  .catch((err) => {
    console.error('Seed error:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
