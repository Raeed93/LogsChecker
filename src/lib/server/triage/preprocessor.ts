export interface PreprocessResult {
  cleanedLines: string[];
  stats: {
    totalLinesInput: number;
    linesAnalyzed: number;
    linesTrimmedTime: number;
    linesSkippedScope: number;
    hasTimestamps: boolean;
    windowStart: Date | null;
    windowEnd: Date | null;
  };
  notices: string[];
}

const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

// Patterns for out-of-scope infrastructure health telemetry
const OUT_OF_SCOPE_PATTERNS: RegExp[] = [
  /\b(cpu[\s_-]?usage|cpu[\s_-]?load|load\s+average)\b/i,
  /\b(mem(ory)?[\s_-]?usage|ram[\s_-]?usage|free\s+memory|swap\s+usage|oom_score)\b/i,
  /\b(disk[\s_-]?usage|disk[\s_-]?space|inode|iowait|smartd)\b/i,
  /\b(healthcheck|health_check|heartbeat|keepalive|liveness|readiness)\s*(ok|passed|200|healthy)?\b/i,
  /\b(systemd\[\d+\]:\s*(started|finished|starting)\s+.*(cron|timer|cleanup|logrotate))\b/i
];

// Never drop a line if it contains clear security indicators, even if it mentions a health word
const SECURITY_OVERRIDE_PATTERN =
  /\b(fail(ed)?|invalid|denied|unauthorized|blocked|malware|ransomware|sql|xss|sudo|admin|root|brute|attack|exfil|phish|beacon|scan|drop|reject|502|503|403|401)\b/i;

function extractTimestamp(line: string): Date | null {
  // 1. ISO-8601 (e.g., 2026-12-05T14:22:10Z or 2026-12-05 14:22:10)
  const isoMatch = line.match(
    /\b(\d{4}-\d{2}-\d{2}[T\s]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?)\b/
  );
  if (isoMatch) {
    const parsed = new Date(isoMatch[1]);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }

  // 2. Common Web Log format (e.g., 05/Dec/2026:14:22:10 +0000)
  const clfMatch = line.match(
    /\b(\d{2}\/[A-Za-z]{3}\/\d{4}:\d{2}:\d{2}:\d{2}(?:\s+[+-]\d{4})?)\b/
  );
  if (clfMatch) {
    const normalized = clfMatch[1].replace(':', ' ');
    const parsed = new Date(normalized);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }

  // 3. Syslog format without year (e.g., Dec  5 14:22:10) -> assume current year
  const syslogMatch = line.match(
    /\b([A-Z][a-z]{2}\s+\d{1,2}\s+\d{2}:\d{2}:\d{2})\b/
  );
  if (syslogMatch) {
    const currentYear = new Date().getUTCFullYear();
    const parsed = new Date(`${syslogMatch[1]} ${currentYear} UTC`);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }

  return null;
}

function isOutOfScopeHealthLine(line: string): boolean {
  if (SECURITY_OVERRIDE_PATTERN.test(line)) return false;
  return OUT_OF_SCOPE_PATTERNS.some((pattern) => pattern.test(line));
}

export function preprocessLogs(rawLogs: string): PreprocessResult {
  const nonEmptyLines = rawLogs
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  const totalLinesInput = nonEmptyLines.length;
  const notices: string[] = [];

  // Step 1: Parse timestamps and find the latest anchor
  const parsedEntries = nonEmptyLines.map((line) => ({
    line,
    timestamp: extractTimestamp(line)
  }));

  const timestamps = parsedEntries
    .map((e) => e.timestamp)
    .filter((t): t is Date => t !== null);

  const hasTimestamps = timestamps.length > 0;
  let windowEnd: Date | null = null;
  let windowStart: Date | null = null;
  let linesTrimmedTime = 0;

  let timeFilteredEntries = parsedEntries;

  if (hasTimestamps) {
    const latestMs = Math.max(...timestamps.map((t) => t.getTime()));
    const cutoffMs = latestMs - TWENTY_FOUR_HOURS_MS;

    windowEnd = new Date(latestMs);
    windowStart = new Date(cutoffMs);

    timeFilteredEntries = parsedEntries.filter((entry) => {
      // Keep untimestamped continuation lines (e.g., stack traces) inside the batch
      if (!entry.timestamp) return true;
      if (entry.timestamp.getTime() < cutoffMs) {
        linesTrimmedTime++;
        return false;
      }
      return true;
    });

    if (linesTrimmedTime > 0) {
      notices.push(
        `Anchored to the latest 24 hours in the batch (${windowStart.toISOString()} to ${windowEnd.toISOString()}). Excluded ${linesTrimmedTime} older log ${linesTrimmedTime === 1 ? 'entry' : 'entries'}.`
      );
    }
  } else {
    notices.push(
      'No timestamps were detected in this log batch. Proceeding with full analysis—verify event timing manually before escalating.'
    );
  }

  // Step 2: Strip out-of-scope CPU/memory/health lines
  let linesSkippedScope = 0;
  const cleanedLines: string[] = [];

  for (const entry of timeFilteredEntries) {
    if (isOutOfScopeHealthLine(entry.line)) {
      linesSkippedScope++;
    } else {
      cleanedLines.push(entry.line);
    }
  }

  if (linesSkippedScope > 0) {
    notices.push(
      `Skipped ${linesSkippedScope} out-of-scope system health ${linesSkippedScope === 1 ? 'line' : 'lines'} (CPU, memory, disk, or routine heartbeats).`
    );
  }

  return {
    cleanedLines,
    stats: {
      totalLinesInput,
      linesAnalyzed: cleanedLines.length,
      linesTrimmedTime,
      linesSkippedScope,
      hasTimestamps,
      windowStart,
      windowEnd
    },
    notices
  };
}
