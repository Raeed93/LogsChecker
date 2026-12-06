<script lang="ts">
  import { onMount } from 'svelte';
  import PlaycardComponent from '$lib/components/Playcard.svelte';
  import type { Playcard, Severity } from '$lib/schemas/triage';

  interface TriageRun {
    id: string;
    createdAt: string;
    highestSeverity: Severity;
    totalLinesInput: number;
    linesAnalyzed: number;
    linesTrimmedTime: number;
    linesSkippedScope: number;
    hasTimestamps: boolean;
  }

  let rawLogs = $state('');
  let productionAsset = $state(false);
  let privilegedOrVipUser = $state(false);
  let activeMaintenanceWindow = $state(false);

  let loading = $state(false);
  let errorMessage = $state('');

  let currentRun = $state<TriageRun | null>(null);
  let currentPlaycards = $state<Playcard[]>([]);
  let notices = $state<string[]>([]);

  let history = $state<TriageRun[]>([]);
  let severityFilter = $state<'ALL' | Severity>('ALL');

  const SAMPLE_LOGS = `2026-12-03T08:10:00Z host=web-01 msg="Old log entry outside 24h window"
2026-12-06T07:01:12Z host=app-01 cpu_usage=42% memory_usage=61% status=healthy
2026-12-06T07:14:02Z auth-service FAILED login user=admin_raed ip=185.220.101.44 reason=bad_password
2026-12-06T07:14:05Z auth-service FAILED login user=admin_raed ip=185.220.101.44 reason=bad_password
2026-12-06T07:14:09Z auth-service FAILED login user=admin_raed ip=185.220.101.44 reason=bad_password
2026-12-06T07:14:18Z auth-service SUCCESS login user=admin_raed ip=185.220.101.44 mfa=bypassed
2026-12-06T07:19:44Z waf-edge BLOCKED src=45.95.147.22 path="/api/users?id=1' UNION SELECT * FROM users--" status=403
2026-12-06T07:20:01Z host=app-01 healthcheck=ok heartbeat=200`;

  const badgeColors: Record<Severity, string> = {
    'SEV-1': 'bg-red-600 text-white',
    'SEV-2': 'bg-orange-500 text-slate-950',
    'SEV-3': 'bg-yellow-400 text-slate-950',
    'SEV-4': 'bg-sky-500 text-slate-950'
  };

  async function fetchHistory() {
    const query = severityFilter === 'ALL' ? '' : `?severity=${severityFilter}`;
    const res = await fetch(`/api/triage${query}`);
    if (res.ok) {
      const data = await res.json();
      history = data.runs;
    }
  }

  async function submitLogs() {
    errorMessage = '';
    loading = true;
    try {
      const res = await fetch('/api/triage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rawLogs,
          contextFlags: {
            productionAsset,
            privilegedOrVipUser,
            activeMaintenanceWindow
          }
        })
      });

      const data = await res.json();
      if (!res.ok) {
        errorMessage = data.error || 'Failed to analyze logs.';
        return;
      }

      currentRun = data.run;
      currentPlaycards = data.playcards;
      notices = data.notices ?? [];
      await fetchHistory();
    } catch {
      errorMessage = 'Network error while contacting the triage engine.';
    } finally {
      loading = false;
    }
  }

  async function loadRun(id: string) {
    errorMessage = '';
    const res = await fetch(`/api/triage/${id}`);
    if (res.ok) {
      const data = await res.json();
      currentRun = data.run;
      currentPlaycards = data.playcards;
      notices = [];
    }
  }

  async function deleteRun(id: string) {
    const res = await fetch(`/api/triage/${id}`, { method: 'DELETE' });
    if (res.ok) {
      if (currentRun?.id === id) {
        currentRun = null;
        currentPlaycards = [];
      }
      await fetchHistory();
    }
  }

  onMount(fetchHistory);
</script>

<div class="min-h-screen bg-slate-950 text-slate-100 flex flex-col lg:flex-row">
  <!-- History Sidebar -->
  <aside class="w-full lg:w-72 border-b lg:border-b-0 lg:border-r border-slate-800 bg-slate-900/60 p-4 flex flex-col gap-4">
    <div>
      <h1 class="text-lg font-bold tracking-tight text-white">Log Triage</h1>
      <p class="text-xs text-slate-400">Playbook-driven escalation cards</p>
    </div>

    <div class="flex flex-wrap gap-1.5">
      {#each ['ALL', 'SEV-1', 'SEV-2', 'SEV-3', 'SEV-4'] as sev}
        <button
          type="button"
          onclick={() => {
            severityFilter = sev as 'ALL' | Severity;
            fetchHistory();
          }}
          class="px-2 py-1 rounded text-xs font-medium transition cursor-pointer {severityFilter === sev
            ? 'bg-indigo-600 text-white'
            : 'bg-slate-800 text-slate-400 hover:text-slate-200'}"
        >
          {sev}
        </button>
      {/each}
    </div>

    <div class="space-y-2 overflow-y-auto max-h-60 lg:max-h-[calc(100vh-180px)]">
      {#if history.length === 0}
        <p class="text-xs text-slate-500 italic">No past triage runs yet.</p>
      {:else}
        {#each history as run}
          <div
            class="flex items-center justify-between gap-2 p-2.5 rounded-lg border transition {currentRun?.id === run.id
              ? 'bg-slate-800 border-indigo-500/60'
              : 'bg-slate-900 border-slate-800 hover:border-slate-700'}"
          >
            <button
              type="button"
              onclick={() => loadRun(run.id)}
              class="text-left flex-1 min-w-0 cursor-pointer"
            >
              <div class="flex items-center gap-2">
                <span class="px-1.5 py-0.5 rounded text-[10px] font-bold {badgeColors[run.highestSeverity]}">
                  {run.highestSeverity}
                </span>
                <span class="text-xs text-slate-300 truncate">
                  {run.linesAnalyzed} lines
                </span>
              </div>
              <p class="text-[11px] text-slate-500 mt-1">
                {new Date(run.createdAt).toLocaleString()}
              </p>
            </button>

            <button
              type="button"
              onclick={() => deleteRun(run.id)}
              class="text-xs text-slate-500 hover:text-red-400 px-1.5 cursor-pointer"
              title="Delete run"
            >
              ✕
            </button>
          </div>
        {/each}
      {/if}
    </div>
  </aside>

  <!-- Main Workspace -->
  <main class="flex-1 p-6 max-w-5xl mx-auto w-full space-y-6">
    <!-- Input Panel -->
    <section class="rounded-xl border border-slate-800 bg-slate-900 p-5 space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h2 class="text-sm font-semibold text-slate-200">Paste Log Batch</h2>
        <button
          type="button"
          onclick={() => (rawLogs = SAMPLE_LOGS)}
          class="text-xs text-indigo-400 hover:text-indigo-300 underline cursor-pointer"
        >
          Load Sample Logs
        </button>
      </div>

      <textarea
        bind:value={rawLogs}
        rows="7"
        placeholder="Paste sign-in alerts, authentication logs, WAF events, or network recon snippets..."
        class="w-full rounded-lg bg-slate-950 border border-slate-800 p-3 text-xs font-mono text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-indigo-500"
      ></textarea>

      <!-- Context Toggles -->
      <div class="flex flex-wrap items-center justify-between gap-4">
        <div class="flex flex-wrap gap-4 text-xs text-slate-300">
          <label class="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" bind:checked={productionAsset} class="accent-indigo-500" />
            Production / Crown-Jewel Asset
          </label>
          <label class="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" bind:checked={privilegedOrVipUser} class="accent-indigo-500" />
            Privileged / VIP User
          </label>
          <label class="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" bind:checked={activeMaintenanceWindow} class="accent-indigo-500" />
            Active Maintenance Window
          </label>
        </div>

        <button
          type="button"
          onclick={submitLogs}
          disabled={loading || rawLogs.trim().length < 10}
          class="px-5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-sm font-semibold text-white transition cursor-pointer"
        >
          {loading ? 'Analyzing...' : 'Generate Playcards'}
        </button>
      </div>

      {#if errorMessage}
        <p class="text-xs text-red-400 bg-red-950/40 border border-red-500/40 rounded-lg px-3 py-2">
          {errorMessage}
        </p>
      {/if}
    </section>

    <!-- Notices (24h trim, missing timestamps, skipped health lines) -->
    {#if notices.length > 0}
      <div class="space-y-2">
        {#each notices as notice}
          <div class="rounded-lg bg-slate-900 border border-amber-500/40 px-4 py-2.5 text-xs text-amber-200">
            {notice}
          </div>
        {/each}
      </div>
    {/if}

    <!-- Batch Overview Strip + Multi-Card Stack -->
    {#if currentRun}
      <section class="space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-900 border border-slate-800 px-4 py-3 text-xs text-slate-300">
          <div class="flex items-center gap-3">
            <span class="px-2 py-0.5 rounded font-bold {badgeColors[currentRun.highestSeverity]}">
              Highest: {currentRun.highestSeverity}
            </span>
            <span><strong>{currentPlaycards.length}</strong> distinct {currentPlaycards.length === 1 ? 'issue' : 'issues'}</span>
          </div>
          <div class="flex flex-wrap gap-4 text-slate-400">
            <span>Analyzed: <strong class="text-slate-200">{currentRun.linesAnalyzed}</strong>/{currentRun.totalLinesInput}</span>
            <span>Trimmed (&gt;24h): <strong class="text-slate-200">{currentRun.linesTrimmedTime}</strong></span>
            <span>Skipped (health): <strong class="text-slate-200">{currentRun.linesSkippedScope}</strong></span>
          </div>
        </div>

        <div class="space-y-4">
          {#each currentPlaycards as card}
            <PlaycardComponent {card} />
          {/each}
        </div>
      </section>
    {/if}
  </main>
</div>
