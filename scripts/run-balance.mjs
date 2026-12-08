import { createServer } from 'vite';

const server = await createServer({
  server: { middlewareMode: true, ws: false },
  appType: 'custom',
});

try {
  const { runBalancePlaytest, summarizeBalancePlaytest } = await server.ssrLoadModule('/src/utils/balancePlaytest.ts');
  const { appendBalanceMatches, balanceLogPath } = await server.ssrLoadModule('/scripts/balanceStore.ts');
  const matches = runBalancePlaytest();
  const added = await appendBalanceMatches(server.config.root, matches);
  console.log(`Recorded ${added} of ${matches.length} simulated matches in ${balanceLogPath}.`);
  console.log(JSON.stringify(summarizeBalancePlaytest(matches), null, 2));
} finally {
  await server.close();
}
