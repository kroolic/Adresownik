interface StoredCookie {
  name: string;
  value: string;
  domain: string;
  hostOnly: boolean;
  path: string;
  secure: boolean;
  expiresAt: number | null;
}

const MAX_COOKIES_PER_JAR = 100;
const MAX_COOKIE_LENGTH = 4096;

function sanitizeHeaderFragment(input: string): string {
  return input.replace(/[\r\n\x00-\x1f\x7f]/g, '').trim();
}

function domainMatches(cookieDomain: string, requestHost: string, hostOnly: boolean): boolean {
  const host = requestHost.toLowerCase();
  const domain = cookieDomain.toLowerCase();
  if (hostOnly) return host === domain;
  return host === domain || host.endsWith(`.${domain}`);
}

function pathMatches(cookiePath: string, requestPath: string): boolean {
  if (requestPath === cookiePath) return true;
  if (requestPath.startsWith(cookiePath)) {
    if (cookiePath.endsWith('/')) return true;
    return requestPath.charAt(cookiePath.length) === '/';
  }
  return false;
}

export class SessionCookieJar {
  private cookies = new Map<string, StoredCookie>();

  get size(): number {
    this.pruneExpired();
    return this.cookies.size;
  }

  private pruneExpired(): void {
    const now = Date.now();
    for (const [key, cookie] of this.cookies.entries()) {
      if (cookie.expiresAt !== null && cookie.expiresAt <= now) {
        this.cookies.delete(key);
      }
    }
  }

  storeFromHeaders(setCookieHeaders: string[], responseUrl: URL): void {
    if (!setCookieHeaders || setCookieHeaders.length === 0) return;
    this.pruneExpired();

    const responseHost = responseUrl.hostname.toLowerCase();
    const defaultPath = responseUrl.pathname.includes('/')
      ? responseUrl.pathname.slice(0, responseUrl.pathname.lastIndexOf('/') + 1) || '/'
      : '/';

    for (const rawHeader of setCookieHeaders) {
      if (!rawHeader || rawHeader.length > MAX_COOKIE_LENGTH) continue;
      const parts = rawHeader.split(';').map((p) => p.trim()).filter(Boolean);
      if (parts.length === 0) continue;

      const eqIdx = parts[0].indexOf('=');
      if (eqIdx <= 0) continue;

      const name = sanitizeHeaderFragment(parts[0].slice(0, eqIdx));
      const value = sanitizeHeaderFragment(parts[0].slice(eqIdx + 1));
      if (!name) continue;

      let domain = responseHost;
      let hostOnly = true;
      let path = defaultPath;
      let secure = false;
      let expiresAt: number | null = null;
      let rejectedDomain = false;

      for (let i = 1; i < parts.length; i++) {
        const attr = parts[i];
        const attrEq = attr.indexOf('=');
        const attrName = (attrEq === -1 ? attr : attr.slice(0, attrEq)).trim().toLowerCase();
        const attrVal = attrEq === -1 ? '' : attr.slice(attrEq + 1).trim();

        if (attrName === 'domain' && attrVal) {
          const cleaned = attrVal.replace(/^\./, '').toLowerCase();
          // Ensure response host actually belongs to the declared cookie domain (prevent cross-domain cookie setting)
          if (cleaned && (responseHost === cleaned || responseHost.endsWith(`.${cleaned}`))) {
            domain = cleaned;
            hostOnly = false;
          } else {
            rejectedDomain = true;
          }
        } else if (attrName === 'path' && attrVal.startsWith('/')) {
          path = attrVal;
        } else if (attrName === 'secure') {
          secure = true;
        } else if (attrName === 'max-age') {
          const seconds = Number(attrVal);
          if (Number.isFinite(seconds)) {
            expiresAt = seconds <= 0 ? 0 : Date.now() + seconds * 1000;
          }
        } else if (attrName === 'expires' && expiresAt === null) {
          const parsed = Date.parse(attrVal);
          if (!Number.isNaN(parsed)) {
            expiresAt = parsed;
          }
        }
      }

      if (rejectedDomain) continue;

      const key = `${domain}|${path}|${name}`;
      if (expiresAt !== null && expiresAt <= Date.now()) {
        this.cookies.delete(key);
        continue;
      }

      if (this.cookies.size >= MAX_COOKIES_PER_JAR && !this.cookies.has(key)) {
        const firstKey = this.cookies.keys().next().value;
        if (firstKey) this.cookies.delete(firstKey);
      }

      this.cookies.set(key, {
        name,
        value,
        domain,
        hostOnly,
        path,
        secure,
        expiresAt,
      });
    }
  }

  getCookieHeader(requestUrl: URL): string {
    this.pruneExpired();
    if (this.cookies.size === 0) return '';

    const isHttps = requestUrl.protocol === 'https:';
    const host = requestUrl.hostname.toLowerCase();
    const pathname = requestUrl.pathname || '/';

    const matched: StoredCookie[] = [];
    for (const cookie of this.cookies.values()) {
      if (cookie.secure && !isHttps) continue;
      if (!domainMatches(cookie.domain, host, cookie.hostOnly)) continue;
      if (!pathMatches(cookie.path, pathname)) continue;
      matched.push(cookie);
    }

    if (matched.length === 0) return '';
    // More specific paths first per RFC 6265
    matched.sort((a, b) => b.path.length - a.path.length);
    return matched.map((c) => `${c.name}=${c.value}`).join('; ');
  }
}
