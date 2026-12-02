import { useEffect, useMemo, useState } from 'react';
import {
  Play,
  CheckCircle2,
  XCircle,
  Clock,
  ShieldCheck,
  FileCode2,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { apiRequest } from '../services/api.ts';
import type { QaCategory, QaTestCaseDefinition, QaTestRunResult } from '../types/index.ts';

interface QaTestingLabViewProps {
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}

const ALL_CATEGORIES: QaCategory[] = [
  'functional',
  'negative',
  'security',
  'performance',
  'ai',
  'voice',
  'usability',
];

export function QaTestingLabView({ onNotify }: QaTestingLabViewProps) {
  const [testCases, setTestCases] = useState<QaTestCaseDefinition[]>([]);
  const [runs, setRuns] = useState<QaTestRunResult[]>([]);
  const [filterCat, setFilterCat] = useState<QaCategory | 'all'>('all');
  const [running, setRunning] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [showScripts, setShowScripts] = useState(false);

  const loadCatalog = async () => {
    try {
      const res = await apiRequest<{ testCases: QaTestCaseDefinition[]; runs: QaTestRunResult[] }>('/api/qa/catalog');
      setTestCases(res.testCases);
      setRuns(res.runs);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to load QA catalog.');
    }
  };

  useEffect(() => {
    loadCatalog();
  }, []);

  const handleRunSuite = async (category: QaCategory | 'all') => {
    setRunning(true);
    try {
      const res = await apiRequest<{ results: QaTestRunResult[] }>('/api/qa/run-suite', {
        method: 'POST',
        body: JSON.stringify({ category }),
      });
      const passed = res.results.filter((r) => r.status === 'passed').length;
      const failed = res.results.filter((r) => r.status === 'failed').length;
      const planned = res.results.filter((r) => r.status === 'planned').length;
      onNotify(
        failed > 0 ? 'error' : 'success',
        `Suite finished: ${passed} passed, ${failed} failed, ${planned} planned (Playwright/Lighthouse E2E).`
      );
      loadCatalog();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Test execution failed.');
    } finally {
      setRunning(false);
    }
  };

  const latestRunMap = new Map<string, QaTestRunResult>();
  for (const r of runs) {
    if (!latestRunMap.has(r.testCaseId)) {
      latestRunMap.set(r.testCaseId, r);
    }
  }

  const visibleCases = testCases.filter((tc) => filterCat === 'all' || tc.category === filterCat);
  const totalCount = testCases.length;
  const passedCount = testCases.filter((tc) => latestRunMap.get(tc.id)?.status === 'passed').length;
  const failedCount = testCases.filter((tc) => latestRunMap.get(tc.id)?.status === 'failed').length;
  const plannedCount = testCases.filter((tc) => !tc.automatable).length;
  const notRunCount = totalCount - passedCount - failedCount - plannedCount;

  const chartData = useMemo(
    () =>
      ALL_CATEGORIES.map((cat) => {
        const catCases = testCases.filter((c) => c.category === cat);
        const catPassed = catCases.filter((c) => latestRunMap.get(c.id)?.status === 'passed').length;
        return {
          category: cat.toUpperCase(),
          total: catCases.length,
          passed: catPassed,
        };
      }),
    [testCases, runs]
  );

  const categories: Array<{ id: QaCategory | 'all'; label: string }> = [
    { id: 'all', label: 'All Categories' },
    { id: 'functional', label: 'Functional' },
    { id: 'negative', label: 'Negative' },
    { id: 'security', label: 'Security' },
    { id: 'performance', label: 'Performance' },
    { id: 'ai', label: 'AI Tests' },
    { id: 'voice', label: 'Voice Tests' },
    { id: 'usability', label: 'Usability (Playwright/Lighthouse)' },
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-zinc-900 dark:text-zinc-100">
            Next-Gen Security, AI & QA Verification Lab
          </h1>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            Live executable API, Security, AI Grounding, Voice Intent, Negative & Performance test runner. Tests only show Passed after real server execution; Playwright/Lighthouse specs remain Planned until executed externally.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={running}
            onClick={() => handleRunSuite(filterCat)}
            data-testid="qa-run-suite-btn"
            className="px-4 py-2.5 bg-orange-600 hover:bg-orange-700 disabled:opacity-60 text-white text-xs font-semibold rounded-lg flex items-center gap-2 whitespace-nowrap"
          >
            <Play className="w-3.5 h-3.5" />
            {running ? 'Executing Live Assertions...' : `Run ${filterCat === 'all' ? 'All Executable Suites' : `${filterCat} Suite`}`}
          </button>
          <button
            type="button"
            onClick={() => setShowScripts((v) => !v)}
            className="px-3.5 py-2.5 border border-zinc-200 dark:border-zinc-800 rounded-lg text-xs font-medium flex items-center gap-1.5"
          >
            <FileCode2 className="w-3.5 h-3.5" />
            {showScripts ? 'Hide Test Scripts' : 'View Playwright & Node Test Code'}
          </button>
        </div>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 tabular-nums">
        <div className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
          <p className="text-xs text-zinc-500">Total Test Cases</p>
          <p className="text-2xl font-bold mt-1">{totalCount}</p>
        </div>
        <div className="p-4 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-white dark:bg-zinc-900">
          <p className="text-xs text-emerald-600 font-medium">Executed · Passed</p>
          <p className="text-2xl font-bold text-emerald-600 mt-1" data-testid="qa-passed-count">{passedCount}</p>
        </div>
        <div className="p-4 rounded-xl border border-red-200 dark:border-red-900 bg-white dark:bg-zinc-900">
          <p className="text-xs text-red-600 font-medium">Executed · Failed</p>
          <p className="text-2xl font-bold text-red-600 mt-1">{failedCount}</p>
        </div>
        <div className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
          <p className="text-xs text-zinc-500">Not Yet Run</p>
          <p className="text-2xl font-bold mt-1">{notRunCount}</p>
        </div>
        <div className="p-4 rounded-xl border border-amber-200 dark:border-amber-900 bg-white dark:bg-zinc-900">
          <p className="text-xs text-amber-600 font-medium">Planned (Browser/LH)</p>
          <p className="text-2xl font-bold text-amber-600 mt-1">{plannedCount}</p>
        </div>
      </div>

      {/* Recharts Category Coverage Visualization */}
      <div className="p-5 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 space-y-3">
        <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
          Category Execution Coverage (Total vs Executed Passed)
        </h2>
        <div className="h-52 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
              <XAxis dataKey="category" tick={{ fontSize: 11 }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
              <Tooltip />
              <Bar dataKey="total" name="Total Cases" fill="#D4D4D8" radius={[4, 4, 0, 0]} />
              <Bar dataKey="passed" name="Executed Passed" fill="#16A34A" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {showScripts && (
        <div className="grid md:grid-cols-2 gap-4 text-xs">
          <div className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-950 text-zinc-200 font-mono overflow-x-auto space-y-2">
            <p className="text-orange-400 font-semibold">tests/api.test.ts (Run via: npm test)</p>
            <pre className="text-[11px] leading-relaxed">{`test('Food Passport generates deterministic SHA-256 hash', async () => {
  const r1 = await fetch('http://127.0.0.1:3000/api/passports/item_biryani_chicken');
  const d1 = await r1.json();
  assert.equal(r1.status, 200);
  assert.match(d1.passport.sha256Hash, /^[a-f0-9]{64}$/);
});`}</pre>
          </div>
          <div className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-950 text-zinc-200 font-mono overflow-x-auto space-y-2">
            <p className="text-orange-400 font-semibold">tests/playwright.spec.ts (Run via: npx playwright test)</p>
            <pre className="text-[11px] leading-relaxed">{`test('Responsive storefront search & 3D preview flow', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(baseUrl);
  await page.getByTestId('search-input').fill('Dosa');
  await page.getByTestId('veg-filter-btn').click();
  await page.getByTestId('add-to-cart-item_masala_dosa').click();
});`}</pre>
          </div>
        </div>
      )}

      {/* Category Filter Tabs */}
      <div className="flex flex-wrap gap-2">
        {categories.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => setFilterCat(cat.id)}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
              filterCat === cat.id
                ? 'bg-[#141416] dark:bg-orange-600 text-white border-[#141416] dark:border-orange-600'
                : 'bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800'
            }`}
          >
            {cat.label}
          </button>
        ))}
      </div>

      {/* Test Cases Matrix */}
      <div className="border border-zinc-200 dark:border-zinc-800 rounded-2xl bg-white dark:bg-zinc-900 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-zinc-500">
                <th className="py-3 px-4">Test ID</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4">Test Scenario</th>
                <th className="py-3 px-4">Mode</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Time</th>
                <th className="py-3 px-4">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {visibleCases.map((tc) => {
                const run = latestRunMap.get(tc.id);
                const status = run?.status ?? (tc.automatable ? 'not_run' : 'planned');
                const mode = run?.executionMode ?? tc.defaultMode;
                const isExp = expandedId === tc.id;
                return (
                  <tr key={tc.id} className="hover:bg-zinc-50/70 dark:hover:bg-zinc-800/30">
                    <td className="py-3 px-4 font-mono font-semibold whitespace-nowrap">{tc.id}</td>
                    <td className="py-3 px-4 capitalize text-zinc-600 dark:text-zinc-400">{tc.category}</td>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-zinc-900 dark:text-zinc-100">{tc.title}</p>
                      {isExp && (
                        <div className="mt-2 p-3 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 space-y-1.5 text-[11px] text-zinc-600 dark:text-zinc-400">
                          <p><strong>Preconditions:</strong> {tc.preconditions}</p>
                          <p><strong>Steps:</strong> {tc.steps.join(' → ')}</p>
                          <p><strong>Test Data:</strong> <code className="font-mono">{tc.testData}</code></p>
                          <p><strong>Expected:</strong> {tc.expectedResult}</p>
                          <p><strong>Actual Result:</strong> {run?.actualResult || 'Not yet executed in this session'}</p>
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 capitalize text-zinc-500">{mode}</td>
                    <td className="py-3 px-4 whitespace-nowrap font-semibold">
                      {status === 'passed' && (
                        <span className="text-emerald-600 flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Passed
                        </span>
                      )}
                      {status === 'failed' && (
                        <span className="text-red-600 flex items-center gap-1">
                          <XCircle className="w-3.5 h-3.5" /> Failed
                        </span>
                      )}
                      {status === 'planned' && (
                        <span className="text-amber-600 flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5" /> Planned
                        </span>
                      )}
                      {status === 'not_run' && <span className="text-zinc-400">Not Run</span>}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-zinc-500">
                      {run ? `${run.durationMs}ms` : '—'}
                    </td>
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => setExpandedId(isExp ? null : tc.id)}
                        className="text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 flex items-center gap-1"
                      >
                        {isExp ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                        Inspect
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Recent Execution History */}
      {runs.length > 0 && (
        <div className="p-5 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 space-y-3">
          <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-orange-600" />
            Recent Execution History ({runs.length} recorded runs)
          </h2>
          <div className="max-h-56 overflow-y-auto divide-y divide-zinc-100 dark:divide-zinc-800 text-xs">
            {runs.slice(0, 20).map((r) => (
              <div key={r.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-mono font-semibold">{r.testCaseId}</span>
                  <span className="text-zinc-500">· {r.actualResult}</span>
                </div>
                <span className="font-mono text-[11px] text-zinc-400 tabular-nums">
                  {r.status.toUpperCase()} · {r.durationMs}ms · {new Date(r.createdAt).toLocaleTimeString()}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
