import { createServer } from 'vite';

const server = await createServer({
  server: { middlewareMode: true, ws: false },
  appType: 'custom',
});

try {
  const { runBalancePlaytest, runRunePowerPlaytest, summarizeBalancePlaytest } = await server.ssrLoadModule('/src/utils/balancePlaytest.ts');
  const { appendBalanceMatches, balanceLogPath, saveRunePowerReport } = await server.ssrLoadModule('/scripts/balanceStore.ts');
  const { matches, report } = process.argv.includes('--rune-power')
    ? runRunePowerPlaytest()
    : { matches: runBalancePlaytest() };
  const added = await appendBalanceMatches(server.config.root, matches);
  console.log(`Recorded ${added} of ${matches.length} simulated matches in ${balanceLogPath}.`);
  if (report) {
    await saveRunePowerReport(server.config.root, report);
    console.log(`Rated ${report.runes.length} runes using ${report.matchesPerRune} matched scenarios each.`);
  }
  console.log(JSON.stringify(summarizeBalancePlaytest(matches), null, 2));
} finally {
  await server.close();
}
