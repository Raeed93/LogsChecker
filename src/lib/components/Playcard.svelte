<script lang="ts">
  import type { Playcard } from '$lib/schemas/triage';

  let { card }: { card: Playcard } = $props();

  let copied = $state(false);
  let showEvidence = $state(false);

  const colorStyles: Record<
    Playcard['color'],
    { border: string; headerBg: string; badge: string; accent: string }
  > = {
    red: {
      border: 'border-red-500/60',
      headerBg: 'bg-red-950/60',
      badge: 'bg-red-600 text-white',
      accent: 'text-red-400'
    },
    orange: {
      border: 'border-orange-500/60',
      headerBg: 'bg-orange-950/60',
      badge: 'bg-orange-500 text-slate-950',
      accent: 'text-orange-400'
    },
    yellow: {
      border: 'border-yellow-500/60',
      headerBg: 'bg-yellow-950/50',
      badge: 'bg-yellow-400 text-slate-950',
      accent: 'text-yellow-300'
    },
    blue: {
      border: 'border-sky-500/50',
      headerBg: 'bg-sky-950/50',
      badge: 'bg-sky-500 text-slate-950',
      accent: 'text-sky-400'
    }
  };

  const style = $derived(colorStyles[card.color] ?? colorStyles.blue);

  async function copyEscalationNote() {
    const entities = [
      card.affectedEntities.users.length
        ? `Users: ${card.affectedEntities.users.join(', ')}`
        : null,
      card.affectedEntities.ips.length
        ? `IPs: ${card.affectedEntities.ips.join(', ')}`
        : null,
      card.affectedEntities.hosts.length
        ? `Hosts: ${card.affectedEntities.hosts.join(', ')}`
        : null
    ]
      .filter(Boolean)
      .join(' | ');

    const note = [
      `[${card.severity}] ${card.title}`,
      `Escalation Target: ${card.escalationTarget}`,
      '',
      `Short Read: ${card.shortRead}`,
      entities ? `Affected Entities: ${entities}` : '',
      '',
      'Warning Signs:',
      ...card.warningSigns.map((w) => `- ${w}`),
      '',
      'Recommended Next Steps:',
      ...card.nextSteps.map((s, i) => `${i + 1}. ${s}`),
      '',
      'Evidence Excerpts:',
      ...card.evidenceExcerpts.map((e) => `> ${e}`)
    ]
      .filter((line) => line !== undefined)
      .join('\n');

    await navigator.clipboard.writeText(note);
    copied = true;
    setTimeout(() => (copied = false), 2000);
  }
</script>

<article class="rounded-xl border {style.border} bg-slate-900 shadow-lg overflow-hidden">
  <!-- 1. Severity Rating Header -->
  <div class="flex flex-wrap items-center justify-between gap-3 px-5 py-4 {style.headerBg} border-b border-slate-800">
    <div class="flex items-center gap-3">
      <span class="px-2.5 py-1 rounded-md text-xs font-bold tracking-wider uppercase {style.badge}">
        {card.severity}
      </span>
      <h3 class="text-base font-semibold text-slate-100">{card.title}</h3>
    </div>

    <div class="flex items-center gap-2">
      {#each card.modifiersApplied as mod}
        <span class="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-xs text-slate-300">
          +1 {mod.replaceAll('_', ' ')}
        </span>
      {/each}
      <button
        type="button"
        onclick={copyEscalationNote}
        class="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition cursor-pointer"
      >
        {copied ? 'Copied!' : 'Copy Escalation Note'}
      </button>
    </div>
  </div>

  <div class="p-5 space-y-5">
    <!-- 2. Short Read -->
    <section>
      <h4 class="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
        Short Read
      </h4>
      <p class="text-sm text-slate-200 leading-relaxed">{card.shortRead}</p>
    </section>

    {#if card.missingContextNote}
      <div class="rounded-lg bg-amber-950/50 border border-amber-500/40 px-4 py-2.5 text-xs text-amber-200">
        <strong class="font-semibold">Missing Context:</strong> {card.missingContextNote}
      </div>
    {/if}

    <!-- 3. Plain-Language Warning Signs -->
    <section>
      <h4 class="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
        Plain-Language Warning Signs
      </h4>
      <ul class="space-y-1.5 text-sm text-slate-300 list-disc list-inside">
        {#each card.warningSigns as sign}
          <li>{sign}</li>
        {/each}
      </ul>
    </section>

    <!-- 4. What To Do Next -->
    <section>
      <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
        <h4 class="text-xs font-semibold uppercase tracking-wider text-slate-400">
          What To Do Next
        </h4>
        <span class="text-xs {style.accent} font-medium">
          Target: {card.escalationTarget}
        </span>
      </div>
      <ol class="space-y-1.5 text-sm text-slate-200 list-decimal list-inside">
        {#each card.nextSteps as step}
          <li>{step}</li>
        {/each}
      </ol>
    </section>

    <!-- Evidence & Entities Drawer -->
    <div class="pt-3 border-t border-slate-800">
      <button
        type="button"
        onclick={() => (showEvidence = !showEvidence)}
        class="text-xs font-medium text-slate-400 hover:text-slate-200 transition cursor-pointer"
      >
        {showEvidence ? 'Hide' : 'Show'} Evidence Excerpts ({card.evidenceExcerpts.length}) & Affected Entities
      </button>

      {#if showEvidence}
        <div class="mt-3 space-y-3">
          <div class="flex flex-wrap gap-2 text-xs">
            {#each card.affectedEntities.users as user}
              <span class="px-2 py-0.5 rounded bg-slate-800 text-slate-300">User: {user}</span>
            {/each}
            {#each card.affectedEntities.ips as ip}
              <span class="px-2 py-0.5 rounded bg-slate-800 text-slate-300">IP: {ip}</span>
            {/each}
            {#each card.affectedEntities.hosts as host}
              <span class="px-2 py-0.5 rounded bg-slate-800 text-slate-300">Host: {host}</span>
            {/each}
          </div>

          <pre class="p-3 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-300 overflow-x-auto whitespace-pre-wrap">{card.evidenceExcerpts.join('\n')}</pre>
        </div>
      {/if}
    </div>
  </div>
</article>
