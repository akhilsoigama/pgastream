import { runAllSeeds } from '../src/database/seeds/index.js';

async function main() {
  try {
    await runAllSeeds();
    process.exit(0);
  } catch (error) {
    console.error('❌ Seeding failed:', error);
    process.exit(1);
  }
}

main();
