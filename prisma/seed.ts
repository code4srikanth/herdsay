// `npx prisma db seed` — same idempotent seed the server runs on start.
import { PrismaClient } from "@prisma/client";
import { seedAll } from "../src/lib/seed";

const prisma = new PrismaClient();
seedAll(prisma)
  .then(() => console.log("Seed complete"))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
