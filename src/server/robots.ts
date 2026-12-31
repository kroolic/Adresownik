export interface RobotsRule {
  type: 'allow' | 'disallow';
  pattern: string;
  regex: RegExp;
}

export interface ParsedRobotsPolicy {
  origin: string;
  found: boolean;
  fetchedAt: number;
  rules: RobotsRule[];
  crawlDelayMs: number | null;
  sitemaps: string[];
}

const ROBOTS_CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes
const MAX_ROBOTS_CACHE_ENTRIES = 200;
const MAX_CRAWL_DELAY_MS = 10_000; // Cap maliciously huge Crawl-delay values

const robotsCache = new Map<string, ParsedRobotsPolicy>();

function extractProductToken(userAgent: string): string {
  const cleaned = userAgent.trim().split(/[\s/(;]/)[0] || '';
  return cleaned.toLowerCase();
}

function compileRobotsPattern(pattern: string): RegExp {
  let normalized = pattern.trim();
  const hasEndAnchor = normalized.endsWith('$');
  if (hasEndAnchor) {
    normalized = normalized.slice(0, -1);
  }
  const escaped = normalized.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
  return new RegExp(`^${escaped}${hasEndAnchor ? '$' : ''}`);
}

export function parseRobotsTxt(
  rawText: string,
  origin: string,
  userAgent: string
): ParsedRobotsPolicy {
  const botToken = extractProductToken(userAgent);
  const lines = rawText.split(/\r?\n/);

  interface Group {
    agents: string[];
    rules: Array<{ type: 'allow' | 'disallow'; pattern: string }>;
    crawlDelaySec: number | null;
  }

  const groups: Group[] = [];
  const sitemaps: string[] = [];
  let currentGroup: Group | null = null;
  let seenDirectiveInGroup = false;

  for (const rawLine of lines) {
    const commentIdx = rawLine.indexOf('#');
    const line = (commentIdx === -1 ? rawLine : rawLine.slice(0, commentIdx)).trim();
    if (!line) continue;

    const colonIdx = line.indexOf(':');
    if (colonIdx <= 0) continue;

    const field = line.slice(0, colonIdx).trim().toLowerCase();
    const value = line.slice(colonIdx + 1).trim();

    if (field === 'sitemap' && value) {
      if (/^https?:\/\//i.test(value) && sitemaps.length < 20) {
        sitemaps.push(value);
      }
      continue;
    }

    if (field === 'user-agent') {
      if (!currentGroup || seenDirectiveInGroup) {
        currentGroup = { agents: [], rules: [], crawlDelaySec: null };
        groups.push(currentGroup);
        seenDirectiveInGroup = false;
      }
      if (value) {
        currentGroup.agents.push(value.toLowerCase());
      }
      continue;
    }

    if (!currentGroup) continue;
    seenDirectiveInGroup = true;

    if (field === 'disallow' || field === 'allow') {
      if (!value) continue; // Empty Disallow means allow all per RFC 9309
      currentGroup.rules.push({
        type: field,
        pattern: value.startsWith('/') ? value : `/${value}`,
      });
    } else if (field === 'crawl-delay') {
      const parsed = Number(value);
      if (Number.isFinite(parsed) && parsed > 0) {
        currentGroup.crawlDelaySec = parsed;
      }
    }
  }

  // RFC 9309: Prefer the most specific matching user-agent group; fall back to '*'
  let matchedGroups: Group[] = [];
  if (botToken) {
    let bestSpecificity = 0;
    for (const g of groups) {
      for (const agent of g.agents) {
        if (agent !== '*' && (botToken.includes(agent) || agent.includes(botToken))) {
          if (agent.length > bestSpecificity) {
            bestSpecificity = agent.length;
            matchedGroups = [g];
          } else if (agent.length === bestSpecificity) {
            matchedGroups.push(g);
          }
        }
      }
    }
  }

  if (matchedGroups.length === 0) {
    matchedGroups = groups.filter((g) => g.agents.includes('*'));
  }

  const compiledRules: RobotsRule[] = [];
  let crawlDelayMs: number | null = null;

  for (const g of matchedGroups) {
    for (const r of g.rules) {
      try {
        compiledRules.push({
          type: r.type,
          pattern: r.pattern,
          regex: compileRobotsPattern(r.pattern),
        });
      } catch {
        // Ignore malformed rule regex
      }
    }
    if (g.crawlDelaySec !== null) {
      const ms = Math.min(MAX_CRAWL_DELAY_MS, Math.round(g.crawlDelaySec * 1000));
      crawlDelayMs = crawlDelayMs === null ? ms : Math.max(crawlDelayMs, ms);
    }
  }

  return {
    origin,
    found: true,
    fetchedAt: Date.now(),
    rules: compiledRules,
    crawlDelayMs,
    sitemaps,
  };
}

export function isUrlAllowedByRobots(policy: ParsedRobotsPolicy | null, url: URL): boolean {
  if (!policy || !policy.found || policy.rules.length === 0) return true;
  const target = `${url.pathname || '/'}${url.search || ''}`;

  let bestRule: RobotsRule | null = null;
  let bestLength = -1;

  for (const rule of policy.rules) {
    if (!rule.regex.test(target)) continue;
    const len = rule.pattern.length;
    if (len > bestLength) {
      bestLength = len;
      bestRule = rule;
    } else if (len === bestLength && rule.type === 'allow') {
      // RFC 9309: On equal match length, Allow takes precedence over Disallow
      bestRule = rule;
    }
  }

  return bestRule ? bestRule.type === 'allow' : true;
}

export function getCachedRobotsPolicy(origin: string, userAgent: string): ParsedRobotsPolicy | null {
  const key = `${origin.toLowerCase()}|${extractProductToken(userAgent)}`;
  const cached = robotsCache.get(key);
  if (!cached) return null;
  if (Date.now() - cached.fetchedAt > ROBOTS_CACHE_TTL_MS) {
    robotsCache.delete(key);
    return null;
  }
  return cached;
}

export function setCachedRobotsPolicy(
  origin: string,
  userAgent: string,
  policy: ParsedRobotsPolicy
): void {
  const key = `${origin.toLowerCase()}|${extractProductToken(userAgent)}`;
  if (robotsCache.size >= MAX_ROBOTS_CACHE_ENTRIES && !robotsCache.has(key)) {
    const oldest = robotsCache.keys().next().value;
    if (oldest) robotsCache.delete(oldest);
  }
  robotsCache.set(key, policy);
}
