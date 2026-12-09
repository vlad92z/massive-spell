import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import type { BalanceMatch, RunePowerReport } from '../../../types/balance';
import { BALANCE_SEATS, balanceFingerprint, summarizeBalance } from '../../../utils/balanceMetrics';
import { loadBalanceMatches, loadRunePowerReports, localBalanceAvailable } from '../../../utils/localBalance';
import { QUICK_PLAY_MATCH_RULES } from '../../../utils/quickPlay';
import { DEFAULT_MATCH_RULES } from '../../../utils/sharedCombat';
import { BALANCE_CATALOG_VERSION, STARTER_DISCIPLINES } from '../../../utils/sharedCombatCatalog';
import { TURN_SEARCH_POLICY_VERSION } from '../../../utils/sharedCombatTurnSearch';

const disciplineNames = new Map(STARTER_DISCIPLINES.map(({ id, name }) => [id, name]));
const disciplineColors: Record<string, string> = {
  fire: '#ff9c83', frost: '#a9dfff', wind: '#e2e8e6',
  void: '#d1b3ff', life: '#a4e5a5', lightning: '#ffe179',
};

function DisciplineName({ id }: { id: string }) {
  return <span style={{ color: disciplineColors[id] ?? '#b5d3bd' }}>{disciplineNames.get(id) ?? id}</span>;
}

const selectStyle = 'mt-2 block w-full rounded-sm border border-[#507265] bg-[#152b26] px-3 py-2 text-[#fff8d8]';
const cellStyle = 'whitespace-nowrap px-3 py-2 text-right';
const tableScrollStyle = 'max-h-[70vh] overflow-auto';
const headerStyle = 'sticky top-0 z-10 bg-[#152b26] text-[#f2c14e] shadow-[0_1px_0_#507265]';
const tableStyle = 'w-full text-left text-[11px] leading-relaxed text-[#e0e8d9]';
const format = (value: number | null) => value === null ? '—' : value.toFixed(1);
const formatPowerLevel = new Intl.NumberFormat('en', { signDisplay: 'exceptZero', minimumFractionDigits: 1, maximumFractionDigits: 1 });
type BalanceResults = ReturnType<typeof summarizeBalance>['disciplines'];
const legacyPolicy = 'greedy-v1';
const rulesVersion = balanceFingerprint(QUICK_PLAY_MATCH_RULES);

function ResultsTable({ title, rows }: { title: string; rows: BalanceResults }) {
  return (
    <section className="pixel-game-panel p-4">
      <h2 className="pixel-section-title mb-3 text-base">{title}</h2>
      <div className={tableScrollStyle}>
        <table className={tableStyle} aria-label={title}>
          <thead className={headerStyle}>
            <tr>
              <th scope="col" className="px-3 py-2">Discipline</th>
              {['Played', 'Wins', 'Losses', 'Draws', 'Win rate', 'Avg. turns to win', 'Median turns to win', 'Avg. attack HP damage', 'Avg. Shield absorbed'].map((label) =>
                <th scope="col" className={cellStyle} key={label}>{label}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.disciplines.join('+')} className="border-b border-[#507265]/30">
                <th scope="row" className="whitespace-nowrap px-3 py-2 font-normal">
                  {row.disciplines.map((id, index) => (
                    <span key={id}>{index > 0 && ' · '}<DisciplineName id={id} /></span>
                  ))}
                </th>
                <td className={cellStyle}>{row.matches}</td>
                <td className={cellStyle}>{row.wins}</td>
                <td className={cellStyle}>{row.losses}</td>
                <td className={cellStyle}>{row.draws}</td>
                <td className={cellStyle}>{format(row.winRate * 100)}%</td>
                <td className={cellStyle}>{format(row.averageTurns)}</td>
                <td className={cellStyle}>{format(row.medianTurns)}</td>
                <td className={cellStyle}>{format(row.attackHealthDamage / row.matches)}</td>
                <td className={cellStyle}>{format(row.shieldAbsorbed / row.matches)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function RunePowerTable({ report }: { report: RunePowerReport }) {
  return (
    <section className="pixel-game-panel p-4">
      <h2 className="pixel-section-title mb-3 text-base">Rune power levels</h2>
      <p className="mb-3 text-[11px] leading-relaxed text-[#b5d3bd]">
        Win-rate gain over replacing the rune with a plain {report.referencePower}-Power rune in the same slot,
        in percentage points over {report.matchesPerRune.toLocaleString()} matched games per rune. Higher is stronger.
      </p>
      <div className={tableScrollStyle}>
      <table className={tableStyle} aria-label="Rune power levels">
        <thead className={headerStyle}>
          <tr>
            <th scope="col" className="px-3 py-2">Rune</th>
            <th scope="col" className={cellStyle}>Power level (pp)</th>
          </tr>
        </thead>
        <tbody>
          {report.runes.map((rune) => (
            <tr key={rune.definitionId} className="border-b border-[#507265]/30">
              <th scope="row" className="px-3 py-2 font-normal">
                {rune.name} <span className="text-[#b5d3bd]">· </span><DisciplineName id={rune.disciplineId} />
              </th>
              <td className={cellStyle}>{formatPowerLevel.format(rune.winRateDelta * 100)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </section>
  );
}

export function ArenaBalance() {
  const [matches, setMatches] = useState<BalanceMatch[] | null>(null);
  const [runePowerReports, setRunePowerReports] = useState<RunePowerReport[]>([]);
  const [runePowerError, setRunePowerError] = useState(false);
  const [error, setError] = useState(false);
  const [source, setSource] = useState<BalanceMatch['source']>('playtest');
  const [catalog, setCatalog] = useState(BALANCE_CATALOG_VERSION);
  const [policy, setPolicy] = useState(TURN_SEARCH_POLICY_VERSION);
  const [seats, setSeats] = useState<'player' | 'opponent' | 'both'>('player');
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    if (!localBalanceAvailable()) return;
    const controller = new AbortController();
    void loadBalanceMatches(controller.signal).then((records) => {
      if (controller.signal.aborted) return;
      setMatches(records);
      setError(false);
    }).catch(() => {
      if (!controller.signal.aborted) setError(true);
    });
    void loadRunePowerReports(controller.signal).then((reports) => {
      if (controller.signal.aborted) return;
      setRunePowerReports(reports);
      setRunePowerError(false);
    }).catch(() => {
      if (!controller.signal.aborted) setRunePowerError(true);
    });
    return () => controller.abort();
  }, [refresh]);

  if (!localBalanceAvailable()) return <Navigate to="/arena" replace />;

  const sourceMatches = matches?.filter((match) => match.source === source
    && (source === 'adventure' || (
      match.rules.firstTurnFocus === DEFAULT_MATCH_RULES.firstTurnFocus
      && match.rules.skipOpeningAttack === DEFAULT_MATCH_RULES.skipOpeningAttack
    ))) ?? [];
  const catalogs = [...new Set(sourceMatches.map((match) => match.catalogVersion))];
  const selectedCatalog = catalogs.includes(catalog) ? catalog : catalogs.at(-1) ?? catalog;
  const catalogMatches = sourceMatches.filter((match) => match.catalogVersion === selectedCatalog);
  const policies = [...new Set(catalogMatches.map((match) => match.policyVersion ?? legacyPolicy))];
  const selectedPolicy = policies.includes(policy) ? policy : policies.at(-1) ?? policy;
  const selected = source === 'playtest'
    ? catalogMatches.filter((match) => (match.policyVersion ?? legacyPolicy) === selectedPolicy)
    : catalogMatches;
  const runePower = source === 'playtest' && runePowerReports.find((report) =>
    report.catalogVersion === selectedCatalog && report.policyVersion === selectedPolicy && report.rulesVersion === rulesVersion);
  const summary = summarizeBalance(selected, source === 'playtest' || seats === 'both' ? BALANCE_SEATS : [seats]);
  const firstSeatWins = selected.filter((match) => match.result.winner === match.rules.firstSeat).length;
  const timeouts = selected.filter((match) => match.result.reason === 'timeout').length;
  const incomplete = selected.filter((match) => !match.completeAttackData).length;
  const hasRuneShieldData = summary.runes.some((rune) => rune.shieldAbsorbed > 0 || rune.shieldBroken > 0);

  return (
    <main className="pixel-screen min-h-screen px-6 py-8 font-pixel md:px-10">
      <div className="mx-auto max-w-7xl space-y-6">
        <header className="pixel-game-panel flex flex-wrap items-center justify-between gap-5 p-5">
          <h1 className="pixel-section-title text-2xl">Balance</h1>
          <Link to="/arena" className="pixel-game-button px-4 py-3 text-xs">Back to Arena</Link>
        </header>
        <section className="pixel-game-panel flex flex-wrap items-end gap-4 p-4 text-xs text-[#e0e8d9]" aria-label="Balance filters">
          <label>Source
            <select className={selectStyle} value={source} onChange={(event) => setSource(event.target.value === 'adventure' ? 'adventure' : 'playtest')}>
              <option value="playtest">Controlled playtests</option>
              <option value="adventure">Adventure</option>
            </select>
          </label>
          <label>Catalogue
            <select className={selectStyle} value={selectedCatalog} onChange={(event) => setCatalog(event.target.value)}>
              {(catalogs.length ? catalogs : [catalog]).map((version) => (
                <option key={version} value={version}>{version === BALANCE_CATALOG_VERSION ? `Current (${version})` : version}</option>
              ))}
            </select>
          </label>
          {source === 'playtest' && (
            <label>AI policy
              <select className={selectStyle} value={selectedPolicy} onChange={(event) => setPolicy(event.target.value)}>
                {(policies.length ? policies : [policy]).map((version) => (
                  <option key={version} value={version}>
                    {version === TURN_SEARCH_POLICY_VERSION ? 'Turn search (v1)' : version === legacyPolicy ? 'Greedy (v1)' : version}
                  </option>
                ))}
              </select>
            </label>
          )}
          {source === 'adventure' && (
            <label>Side
              <select className={selectStyle} value={seats} onChange={(event) => {
                const value = event.target.value;
                setSeats(value === 'player' || value === 'opponent' ? value : 'both');
              }}>
                <option value="player">Player</option>
                <option value="opponent">Opponent</option>
                <option value="both">Both sides</option>
              </select>
            </label>
          )}
          <button type="button" className="pixel-game-button px-4 py-3" onClick={() => setRefresh((count) => count + 1)}>Refresh</button>
        </section>
        {source === 'playtest' && runePowerError && (
          <p role="alert" className="text-xs text-[#ffb6a9]">Could not load rune power levels. Refresh to try again.</p>
        )}
        {runePower && <RunePowerTable report={runePower} />}
        {error ? (
          <p role="alert" className="text-xs text-[#ffb6a9]">Could not load local balance records. Refresh to try again.</p>
        ) : !matches ? (
          <p role="status" className="text-xs text-[#e0e8d9]">Loading matches…</p>
        ) : !selected.length ? (
          <p role="status" className="text-xs text-[#e0e8d9]">
            {source === 'adventure' ? 'Finish an Adventure match on localhost to collect results.' : 'Run npm run balance:playtest to collect results.'}
          </p>
        ) : (
          <>
            <p className="text-xs leading-relaxed text-[#e0e8d9]">
              {selected.length} matches · {format(firstSeatWins * 100 / selected.length)}% first-seat wins · {timeouts} timeouts
            </p>
            {!runePower && !runePowerError && source === 'playtest' && selectedCatalog === BALANCE_CATALOG_VERSION
              && selectedPolicy === TURN_SEARCH_POLICY_VERSION && (
                <p className="text-xs text-[#e0e8d9]">Run <code>npm run balance:rune-power</code> to generate rune power levels.</p>
            )}
            <ResultsTable title="Three-Discipline combinations" rows={summary.combinations} />
            <ResultsTable title="Disciplines" rows={summary.disciplines} />
            <details className="pixel-game-panel p-4" open={!runePower}>
              <summary className="pixel-section-title cursor-pointer text-base">Rune statistics</summary>
              <p className="my-3 text-[11px] leading-relaxed text-[#b5d3bd]">
                Attack Power counts each rune’s contribution before Shield. Other rune values are totals.
                {incomplete > 0 && ` Average attack Power excludes ${incomplete} matches with partial attack data.`}
              </p>
              <div className={tableScrollStyle}>
                <table className={tableStyle} aria-label="Rune statistics">
                  <thead className={headerStyle}>
                    <tr>
                      <th scope="col" className="px-3 py-2">Rune</th>
                      {['Plays', 'Avg. attack Power per play', 'Friendly destroyed', 'Enemy destroyed', 'Times destroyed', 'Consumed',
                        ...(hasRuneShieldData ? ['Shield absorbed', 'From self-damage', 'Shield breaks'] : [])].map((label) =>
                        <th scope="col" className={cellStyle} key={label}>{label}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {summary.runes.map((rune) => (
                      <tr key={rune.definitionId} className="border-b border-[#507265]/30">
                        <th scope="row" className="whitespace-nowrap px-3 py-2 font-normal">
                          {rune.name} <span className="text-[#b5d3bd]">· </span><DisciplineName id={rune.disciplineId} />
                        </th>
                        <td className={cellStyle}>{rune.plays}</td>
                        <td className={cellStyle}>{format(rune.attackSamples ? rune.attackPower / rune.attackSamples : null)}</td>
                        <td className={cellStyle}>{rune.friendlyDestroyed}</td>
                        <td className={cellStyle}>{rune.enemyDestroyed}</td>
                        <td className={cellStyle}>{rune.destroyed}</td>
                        <td className={cellStyle}>{rune.consumed}</td>
                        {hasRuneShieldData && <>
                          <td className={cellStyle}>{rune.shieldAbsorbed}</td>
                          <td className={cellStyle}>{rune.selfDamageAbsorbed}</td>
                          <td className={cellStyle}>{rune.shieldBroken}</td>
                        </>}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          </>
        )}
      </div>
    </main>
  );
}
