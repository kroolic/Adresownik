import {
  Download,
  ExternalLink,
  Maximize2,
  Network,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { type PointerEvent, useMemo, useRef, useState } from 'react';
import type { DomainReconResult, ExtractedContact } from '../types.ts';
import { buildExportFilename, isSafeHttpUrl, triggerFileDownload } from '../utils/export.ts';
import { RECON_DESCRIPTIONS } from '../utils/reconDescriptions.ts';

type GraphCategory = 'domain' | 'subdomain' | 'infra' | 'saas' | 'entity' | 'contact';

interface GraphNode {
  id: string;
  label: string;
  shortLabel: string;
  category: GraphCategory;
  subtitle: string;
  details: Array<{ label: string; value: string }>;
  url?: string;
  alert?: boolean;
  x: number;
  y: number;
  radius: number;
}

interface GraphEdge {
  id: string;
  from: string;
  to: string;
  label?: string;
  category: GraphCategory;
  alert?: boolean;
}

interface OsintGraphProps {
  result: DomainReconResult;
  matchedContacts?: ExtractedContact[];
}

const CATEGORY_META: Record<
  GraphCategory,
  {
    label: string;
    fill: string;
    stroke: string;
    badgeBg: string;
    badgeText: string;
  }
> = {
  domain: {
    label: 'Domena główna',
    fill: '#1d4ed8',
    stroke: '#1e3a8a',
    badgeBg: 'bg-blue-50 border-blue-200',
    badgeText: 'text-blue-800',
  },
  subdomain: {
    label: 'Subdomeny',
    fill: '#0284c7',
    stroke: '#0369a1',
    badgeBg: 'bg-sky-50 border-sky-200',
    badgeText: 'text-sky-800',
  },
  infra: {
    label: 'Infrastruktura (IP / ASN / MX)',
    fill: '#059669',
    stroke: '#047857',
    badgeBg: 'bg-emerald-50 border-emerald-200',
    badgeText: 'text-emerald-800',
  },
  saas: {
    label: 'SaaS i analityka',
    fill: '#7c3aed',
    stroke: '#6d28d9',
    badgeBg: 'bg-violet-50 border-violet-200',
    badgeText: 'text-violet-800',
  },
  entity: {
    label: 'Podmiot, Rejestry, IOD i GitHub',
    fill: '#d97706',
    stroke: '#b45309',
    badgeBg: 'bg-amber-50 border-amber-200',
    badgeText: 'text-amber-800',
  },
  contact: {
    label: 'Kontakty e-mail',
    fill: '#e11d48',
    stroke: '#be123c',
    badgeBg: 'bg-rose-50 border-rose-200',
    badgeText: 'text-rose-800',
  },
};

function truncateLabel(text: string, max = 22): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1)}…`;
}

export function OsintGraph({ result, matchedContacts = [] }: OsintGraphProps) {
  const [visibleCategories, setVisibleCategories] = useState<Set<GraphCategory>>(
    () => new Set(['domain', 'subdomain', 'infra', 'saas', 'entity', 'contact'])
  );
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>('root-domain');
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const dragOriginRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const { nodes, edges, categoryCounts } = useMemo(() => {
    const rawNodes: Omit<GraphNode, 'x' | 'y'>[] = [];
    const rawEdges: GraphEdge[] = [];
    const seenIds = new Set<string>();

    const addNode = (node: Omit<GraphNode, 'x' | 'y'>, edgeLabel?: string, parentId = 'root-domain') => {
      if (seenIds.has(node.id)) return;
      seenIds.add(node.id);
      rawNodes.push(node);
      if (node.id !== 'root-domain') {
        rawEdges.push({
          id: `${parentId}->${node.id}`,
          from: parentId,
          to: node.id,
          label: edgeLabel,
          category: node.category,
          alert: node.alert,
        });
      }
    };

    // 1. Center hub: Main domain
    addNode({
      id: 'root-domain',
      label: result.hostname || result.apexDomain,
      shortLabel: truncateLabel(result.hostname || result.apexDomain, 24),
      category: 'domain',
      subtitle: 'Badana domena główna',
      radius: 26,
      url: result.finalUrl || undefined,
      details: [
        { label: 'Domena bazowa', value: result.apexDomain || result.hostname },
        { label: 'Adres docelowy', value: result.finalUrl || result.targetUrl },
        { label: 'Główny IP', value: result.network.primaryIp || result.dns.a[0] || '—' },
        { label: 'Rejestrator', value: result.rdapDomain.registrar || '—' },
      ],
    });

    // 2. Subdomains (prefer activeSubdomains first, then CT subdomains)
    const activeSubs = result.activeSubdomains?.entries || [];
    const activeSubSet = new Set(activeSubs.map((s) => s.hostname));
    for (const sub of activeSubs.slice(0, 9)) {
      addNode(
        {
          id: `sub:${sub.hostname}`,
          label: sub.hostname,
          shortLabel: truncateLabel(sub.hostname.replace(`.${result.apexDomain}`, ''), 20),
          category: 'subdomain',
          subtitle: sub.potentialTakeover
            ? 'UWAGA: Potencjalne przejęcie subdomeny (Takeover)'
            : sub.alive
              ? `Aktywna subdomena (HTTP ${sub.httpStatus ?? '?'})`
              : 'Nieaktywna subdomena (CT)',
          radius: sub.potentialTakeover ? 15 : sub.alive ? 13 : 10,
          alert: sub.potentialTakeover,
          url: sub.finalUrl || undefined,
          details: [
            { label: 'Host', value: sub.hostname },
            { label: 'Status HTTP', value: sub.httpStatus ? String(sub.httpStatus) : 'Brak odpowiedzi' },
            { label: 'Tytuł', value: sub.pageTitle || '—' },
            { label: 'IP', value: sub.ipAddresses.join(', ') || '—' },
            { label: 'CNAME', value: sub.cnameTarget || '—' },
            ...(sub.takeoverHint ? [{ label: 'Ostrzeżenie', value: sub.takeoverHint }] : []),
          ],
        },
        sub.potentialTakeover ? 'TAKEOVER' : sub.alive ? 'HTTP' : 'CT'
      );
    }
    const extraCtSubs = result.ctSubdomains.subdomains
      .filter((s) => !activeSubSet.has(s) && s !== result.hostname && s !== result.apexDomain)
      .slice(0, Math.max(0, 8 - activeSubs.length));
    for (const host of extraCtSubs) {
      addNode(
        {
          id: `sub:${host}`,
          label: host,
          shortLabel: truncateLabel(host.replace(`.${result.apexDomain}`, ''), 20),
          category: 'subdomain',
          subtitle: 'Subdomena z Certificate Transparency (crt.sh)',
          radius: 10,
          details: [
            { label: 'Host', value: host },
            { label: 'Źródło', value: 'Certificate Transparency (crt.sh)' },
          ],
        },
        'CT'
      );
    }
    for (const shared of (result.reverseOsint?.sanSharedDomains || []).slice(0, 3)) {
      addNode(
        {
          id: `san-shared:${shared}`,
          label: shared,
          shortLabel: truncateLabel(shared, 20),
          category: 'subdomain',
          subtitle: 'Inna domena na wspólnym certyfikacie TLS (SAN)',
          radius: 11,
          details: [
            { label: 'Domena', value: shared },
            { label: 'Powiązanie', value: 'Wspólny certyfikat SSL/TLS (SAN)' },
          ],
        },
        'SAN'
      );
    }
    for (const rev of (result.reverseOsint?.reverseIp.domains || []).slice(0, 3)) {
      addNode(
        {
          id: `revip:${rev}`,
          label: rev,
          shortLabel: truncateLabel(rev, 20),
          category: 'subdomain',
          subtitle: 'Sąsiednia domena na tym samym IP (Reverse IP)',
          radius: 10,
          details: [
            { label: 'Domena', value: rev },
            { label: 'Wspólny IP', value: result.reverseOsint?.reverseIp.ip || result.network.primaryIp || '—' },
          ],
        },
        'RevIP'
      );
    }

    // 3. Infrastructure (IP, ASN, MX mail provider, NS)
    if (result.network.primaryIp) {
      addNode(
        {
          id: `ip:${result.network.primaryIp}`,
          label: result.network.primaryIp,
          shortLabel: result.network.primaryIp,
          category: 'infra',
          subtitle: 'Główny adres IP serwera',
          radius: 14,
          details: [
            { label: 'IP', value: result.network.primaryIp },
            { label: 'PTR (Reverse DNS)', value: result.network.ptrRecords.join(', ') || '—' },
            { label: 'CIDR', value: result.network.cidr || result.network.bgpPrefix || '—' },
            { label: 'Kraj', value: result.network.country || '—' },
          ],
        },
        'A'
      );
    }
    if (result.network.asn || result.network.asnOrg) {
      const asnLabel = [result.network.asn, result.network.asnOrg].filter(Boolean).join(' · ');
      addNode(
        {
          id: `asn:${result.network.asn || result.network.asnOrg}`,
          label: asnLabel,
          shortLabel: truncateLabel(result.network.asnOrg || result.network.asn, 20),
          category: 'infra',
          subtitle: 'Operator sieci / Hosting (ASN)',
          radius: 13,
          details: [
            { label: 'ASN', value: result.network.asn || '—' },
            { label: 'Organizacja', value: result.network.asnOrg || '—' },
            { label: 'Rejestr', value: result.network.registry || '—' },
          ],
        },
        'ASN'
      );
    }
    if (result.dns.mailProviderHint || result.dns.mx.length > 0) {
      const mxLabel = result.dns.mailProviderHint || result.dns.mx[0]?.exchange || 'Serwer MX';
      addNode(
        {
          id: `mx:${mxLabel}`,
          label: mxLabel,
          shortLabel: truncateLabel(mxLabel, 20),
          category: 'infra',
          subtitle: 'Poczta e-mail (MX)',
          radius: 13,
          details: [
            { label: 'Operator poczty', value: result.dns.mailProviderHint || 'Własny / Inny' },
            {
              label: 'Serwery MX',
              value: result.dns.mx.map((m) => `${m.exchange} (${m.priority})`).join(', ') || '—',
            },
            { label: 'DMARC', value: result.dns.dmarc.policy || 'Brak' },
          ],
        },
        'MX'
      );
    }
    if (result.dns.ns.length > 0) {
      const nsHost = result.dns.ns[0];
      addNode(
        {
          id: `ns:${nsHost}`,
          label: nsHost,
          shortLabel: truncateLabel(nsHost, 20),
          category: 'infra',
          subtitle: 'Serwery nazw DNS (NS)',
          radius: 11,
          details: [{ label: 'Serwery NS', value: result.dns.ns.join(', ') }],
        },
        'NS'
      );
    }
    for (const srv of (result.extendedDns?.srvRecords || []).slice(0, 3)) {
      addNode(
        {
          id: `srv:${srv.service}:${srv.target}:${srv.port}`,
          label: `${srv.service} → ${srv.target}:${srv.port}`,
          shortLabel: truncateLabel(srv.service, 20),
          category: 'infra',
          subtitle: 'Usługa sieciowa (rekord DNS SRV)',
          radius: 10,
          details: [
            { label: 'Usługa SRV', value: srv.service },
            { label: 'Cel', value: `${srv.target}:${srv.port}` },
            { label: 'Priorytet / waga', value: `${srv.priority} / ${srv.weight}` },
          ],
        },
        'SRV'
      );
    }
    for (const expFile of (result.exposureAndSecrets?.exposedFiles || []).slice(0, 2)) {
      addNode(
        {
          id: `exposed:${expFile.path}`,
          label: `Wystawiony plik: ${expFile.path}`,
          shortLabel: truncateLabel(expFile.path, 20),
          category: 'infra',
          subtitle: 'UWAGA: Publicznie dostępny wrażliwy plik',
          radius: 14,
          alert: true,
          url: expFile.url,
          details: [
            { label: 'Ścieżka', value: expFile.path },
            { label: 'Status HTTP', value: String(expFile.statusCode ?? '—') },
            { label: 'Szczegóły', value: expFile.detail },
            { label: 'Rekomendacja', value: expFile.recommendation },
          ],
        },
        'ALERT'
      );
    }
    for (const cloud of (result.cloudAndCms?.cloudResources || []).slice(0, 3)) {
      addNode(
        {
          id: `cloud:${cloud.provider}:${cloud.resource}`,
          label: `${cloud.provider}: ${cloud.resource}`,
          shortLabel: truncateLabel(cloud.resource, 19),
          category: 'infra',
          subtitle: `Zasób chmurowy (${cloud.provider})`,
          radius: 12,
          url: cloud.url,
          details: [
            { label: 'Dostawca', value: cloud.provider },
            { label: 'Zasób / Bucket', value: cloud.resource },
            { label: 'URL', value: cloud.url },
          ],
        },
        'Cloud'
      );
    }

    // 4. SaaS & Analytics IDs
    for (const svc of (result.saasAndTracking?.saasServices || []).slice(0, 6)) {
      addNode(
        {
          id: `saas:${svc.name}`,
          label: svc.name,
          shortLabel: truncateLabel(svc.name, 19),
          category: 'saas',
          subtitle: `Usługa SaaS (${svc.category})`,
          radius: 12,
          details: [
            { label: 'Usługa', value: svc.name },
            { label: 'Kategoria', value: svc.category },
            { label: 'Źródło', value: svc.source },
            { label: 'Dowód', value: svc.evidence },
          ],
        },
        svc.source
      );
    }
    for (const tid of (result.saasAndTracking?.trackingIds || []).slice(0, 4)) {
      addNode(
        {
          id: `tid:${tid.provider}:${tid.id}`,
          label: `${tid.provider}: ${tid.id}`,
          shortLabel: truncateLabel(tid.id, 18),
          category: 'saas',
          subtitle: `ID analityczne (${tid.provider})`,
          radius: 11,
          details: [
            { label: 'Dostawca', value: tid.provider },
            { label: 'Identyfikator', value: tid.id },
          ],
        },
        'ID'
      );
    }

    // 5. Legal Entity, Registries, DPO/IOD, GitHub
    for (const vat of result.registries.vatList.slice(0, 2)) {
      addNode(
        {
          id: `vat:${vat.nip}`,
          label: vat.name || `NIP ${vat.nip}`,
          shortLabel: truncateLabel(vat.name || `NIP ${vat.nip}`, 20),
          category: 'entity',
          subtitle: `Biała Lista VAT (${vat.statusVat})`,
          radius: 15,
          details: [
            { label: 'Nazwa', value: vat.name },
            { label: 'NIP', value: vat.nip },
            { label: 'REGON', value: vat.regon || '—' },
            { label: 'KRS', value: vat.krs || '—' },
            { label: 'Status VAT', value: vat.statusVat },
            { label: 'Adres', value: vat.address || '—' },
          ],
        },
        'VAT'
      );
    }
    for (const krs of result.registries.krsList.slice(0, 2)) {
      addNode(
        {
          id: `krs:${krs.krs}`,
          label: krs.name || `KRS ${krs.krs}`,
          shortLabel: truncateLabel(`KRS ${krs.krs}`, 18),
          category: 'entity',
          subtitle: krs.legalForm || 'Rejestr KRS',
          radius: 14,
          details: [
            { label: 'Podmiot', value: krs.name },
            { label: 'KRS', value: krs.krs },
            { label: 'Kapitał', value: krs.shareCapital || '—' },
            {
              label: 'Zarząd / Reprezentacja',
              value: krs.representatives.map((r) => `${r.name} (${r.role})`).join(', ') || '—',
            },
          ],
        },
        'KRS'
      );
    }
    if (result.dpoAndPrivacy?.found) {
      const dpoLabel =
        result.dpoAndPrivacy.dpoNames[0] ||
        result.dpoAndPrivacy.dpoEmails[0] ||
        'Inspektor Ochrony Danych';
      addNode(
        {
          id: 'entity:dpo',
          label: `IOD: ${dpoLabel}`,
          shortLabel: truncateLabel(`IOD: ${dpoLabel}`, 20),
          category: 'entity',
          subtitle: 'Inspektor Ochrony Danych (RODO)',
          radius: 13,
          details: [
            { label: 'Imię i nazwisko', value: result.dpoAndPrivacy.dpoNames.join(', ') || '—' },
            { label: 'E-mail IOD', value: result.dpoAndPrivacy.dpoEmails.join(', ') || '—' },
            { label: 'Telefon IOD', value: result.dpoAndPrivacy.dpoPhones.join(', ') || '—' },
          ],
        },
        'IOD'
      );
    }
    for (const gh of (result.githubIntel?.profiles || []).slice(0, 2)) {
      addNode(
        {
          id: `gh:${gh.login}`,
          label: `GitHub: ${gh.login}`,
          shortLabel: truncateLabel(`github/${gh.login}`, 20),
          category: 'entity',
          subtitle: `${gh.type === 'Organization' ? 'Organizacja' : 'Profil'} GitHub (${gh.publicRepos} repo)`,
          radius: 14,
          url: gh.profileUrl,
          details: [
            { label: 'Profil', value: gh.name || gh.login },
            { label: 'Publiczne repozytoria', value: String(gh.publicRepos) },
            { label: 'Języki', value: gh.languages.join(', ') || '—' },
            { label: 'Dopasowanie', value: gh.matchReason },
          ],
        },
        'GitHub'
      );
    }
    for (const lei of (result.reputation?.gleifEntries || []).slice(0, 1)) {
      addNode(
        {
          id: `lei:${lei.lei}`,
          label: `LEI: ${lei.legalName || lei.lei}`,
          shortLabel: truncateLabel(`LEI ${lei.lei.slice(0, 10)}…`, 18),
          category: 'entity',
          subtitle: `Rejestr GLEIF (${lei.status})`,
          radius: 12,
          url: lei.gleifUrl,
          details: [
            { label: 'Kod LEI', value: lei.lei },
            { label: 'Nazwa', value: lei.legalName },
            { label: 'Jurysdykcja', value: lei.jurisdiction },
          ],
        },
        'LEI'
      );
    }
    for (const acc of (result.bankingAndLegal?.bankAccounts || []).slice(0, 2)) {
      addNode(
        {
          id: `iban:${acc.compact}`,
          label: `${acc.bankName || 'Konto IBAN'} (${acc.compact.slice(-6)})`,
          shortLabel: truncateLabel(acc.bankName || `IBAN …${acc.compact.slice(-6)}`, 20),
          category: 'entity',
          subtitle: acc.matchedWhiteList
            ? 'Rachunek bankowy (zweryfikowany na Białej Liście VAT)'
            : acc.validChecksum
              ? 'Rachunek bankowy (poprawna suma MOD-97)'
              : 'Rachunek bankowy (błędna suma kontrolna)',
          radius: 13,
          alert: !acc.validChecksum,
          details: [
            { label: 'IBAN', value: acc.formatted },
            { label: 'Bank', value: acc.bankName || '—' },
            { label: 'Biała Lista VAT', value: acc.matchedWhiteList ? 'TAK' : 'Nie potwierdzono' },
          ],
        },
        'IBAN'
      );
    }

    // 6. Contacts (from matched Scanner contacts + Recon discovered emails)
    const emailEntries: Array<{
      email: string;
      name: string;
      role: string;
      mxStatus?: string;
    }> = [];
    const seenEmails = new Set<string>();
    for (const c of matchedContacts.slice(0, 8)) {
      const lower = c.email.toLowerCase();
      if (!seenEmails.has(lower)) {
        seenEmails.add(lower);
        emailEntries.push({
          email: c.email,
          name: c.recipientName,
          role: c.role,
          mxStatus: c.verification
            ? `${c.verification.status.toUpperCase()} (${c.verification.score}/100)`
            : undefined,
        });
      }
    }
    for (const em of (result.emailIntel?.emails || []).slice(0, 8)) {
      if (emailEntries.length >= 8) break;
      const lower = em.email.toLowerCase();
      if (!seenEmails.has(lower)) {
        seenEmails.add(lower);
        emailEntries.push({ email: em.email, name: '', role: '' });
      }
    }
    for (const item of emailEntries) {
      addNode(
        {
          id: `email:${item.email}`,
          label: item.name ? `${item.name} (${item.email})` : item.email,
          shortLabel: truncateLabel(item.name || item.email, 20),
          category: 'contact',
          subtitle: item.role || 'Adres e-mail powiązany z domeną',
          radius: 11,
          details: [
            { label: 'E-mail', value: item.email },
            { label: 'Adresat', value: item.name || '—' },
            { label: 'Stanowisko', value: item.role || '—' },
            ...(item.mxStatus ? [{ label: 'Jakość MX', value: item.mxStatus }] : []),
          ],
        },
        'E-mail'
      );
    }
    for (const msg of (result.commsAndTeam?.messengers || []).slice(0, 3)) {
      addNode(
        {
          id: `msg:${msg.platform}:${msg.handle}`,
          label: `${msg.platform}: ${msg.handle}`,
          shortLabel: truncateLabel(`${msg.platform}`, 18),
          category: 'contact',
          subtitle: `Komunikator (${msg.platform})`,
          radius: 11,
          url: msg.url,
          details: [
            { label: 'Platforma', value: msg.platform },
            { label: 'Identyfikator', value: msg.handle },
            { label: 'Link', value: msg.url },
          ],
        },
        'Kanał'
      );
    }
    for (const sys of (result.commsAndTeam?.bookingAndSupport || []).slice(0, 2)) {
      addNode(
        {
          id: `sup:${sys.name}`,
          label: `${sys.name} (${sys.category})`,
          shortLabel: truncateLabel(sys.name, 18),
          category: 'contact',
          subtitle: `System obsługi: ${sys.category}`,
          radius: 11,
          url: sys.url,
          details: [
            { label: 'System', value: sys.name },
            { label: 'Kategoria', value: sys.category },
            ...(sys.url ? [{ label: 'URL', value: sys.url }] : []),
          ],
        },
        'Obsługa'
      );
    }

    // Layout nodes in balanced radial sectors around center (450, 290)
    const CX = 450;
    const CY = 290;
    const sectorOrder: Exclude<GraphCategory, 'domain'>[] = [
      'subdomain',
      'infra',
      'saas',
      'entity',
      'contact',
    ];

    const grouped = new Map<GraphCategory, Omit<GraphNode, 'x' | 'y'>[]>();
    for (const cat of ['domain', ...sectorOrder] as GraphCategory[]) {
      grouped.set(cat, []);
    }
    for (const n of rawNodes) {
      grouped.get(n.category)?.push(n);
    }

    const activeSectors = sectorOrder.filter((cat) => (grouped.get(cat)?.length || 0) > 0);
    const placedNodes: GraphNode[] = [];

    // Place root in center
    const rootNode = rawNodes.find((n) => n.id === 'root-domain');
    if (rootNode) {
      placedNodes.push({ ...rootNode, x: CX, y: CY });
    }

    const totalSectors = Math.max(1, activeSectors.length);
    const sectorSpan = (Math.PI * 2) / totalSectors;

    activeSectors.forEach((cat, sectorIdx) => {
      const items = grouped.get(cat) || [];
      const baseAngle = -Math.PI / 2 + sectorIdx * sectorSpan;
      const spread = Math.min(sectorSpan * 0.82, Math.max(0.45, items.length * 0.2));

      items.forEach((item, i) => {
        const t = items.length === 1 ? 0 : i / (items.length - 1) - 0.5;
        const angle = baseAngle + t * spread;
        // Stagger odd/even nodes on two concentric orbits to keep labels completely readable
        const ringRadius = items.length > 5 ? (i % 2 === 0 ? 168 : 238) : i % 2 === 0 ? 175 : 215;
        const x = CX + Math.cos(angle) * ringRadius * 1.18;
        const y = CY + Math.sin(angle) * ringRadius * 0.92;
        placedNodes.push({ ...item, x, y });
      });
    });

    const counts: Record<GraphCategory, number> = {
      domain: 1,
      subdomain: grouped.get('subdomain')?.length || 0,
      infra: grouped.get('infra')?.length || 0,
      saas: grouped.get('saas')?.length || 0,
      entity: grouped.get('entity')?.length || 0,
      contact: grouped.get('contact')?.length || 0,
    };

    return { nodes: placedNodes, edges: rawEdges, categoryCounts: counts };
  }, [result, matchedContacts]);

  const filteredNodes = useMemo(
    () => nodes.filter((n) => n.category === 'domain' || visibleCategories.has(n.category)),
    [nodes, visibleCategories]
  );

  const nodeMap = useMemo(() => new Map(filteredNodes.map((n) => [n.id, n])), [filteredNodes]);

  const filteredEdges = useMemo(
    () => edges.filter((e) => nodeMap.has(e.from) && nodeMap.has(e.to)),
    [edges, nodeMap]
  );

  const selectedNode = useMemo(
    () => nodeMap.get(selectedNodeId || '') || nodeMap.get('root-domain') || null,
    [nodeMap, selectedNodeId]
  );

  const toggleCategory = (cat: Exclude<GraphCategory, 'domain'>) => {
    setVisibleCategories((prev) => {
      const next = new Set(prev);
      if (next.has(cat)) next.delete(cat);
      else next.add(cat);
      return next;
    });
  };

  const handlePointerDown = (e: PointerEvent<SVGSVGElement>) => {
    if ((e.target as HTMLElement)?.closest('[data-graph-node="true"]')) return;
    setDragging(true);
    dragOriginRef.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
  };

  const handlePointerMove = (e: PointerEvent<SVGSVGElement>) => {
    if (!dragging || !dragOriginRef.current) return;
    const dx = (e.clientX - dragOriginRef.current.x) / zoom;
    const dy = (e.clientY - dragOriginRef.current.y) / zoom;
    setPan({ x: dragOriginRef.current.panX + dx, y: dragOriginRef.current.panY + dy });
  };

  const handlePointerUp = () => {
    setDragging(false);
    dragOriginRef.current = null;
  };

  const handleDownloadSvg = () => {
    if (!svgRef.current) return;
    const cloned = svgRef.current.cloneNode(true) as SVGSVGElement;
    cloned.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    cloned.setAttribute('width', '900');
    cloned.setAttribute('height', '580');

    const bgRect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    bgRect.setAttribute('x', '0');
    bgRect.setAttribute('y', '0');
    bgRect.setAttribute('width', '900');
    bgRect.setAttribute('height', '580');
    bgRect.setAttribute('fill', '#ffffff');
    cloned.insertBefore(bgRect, cloned.firstChild);

    cloned.querySelectorAll('text').forEach((el) => {
      el.setAttribute('fill', '#1e293b');
      el.setAttribute('font-family', 'system-ui, -apple-system, Segoe UI, sans-serif');
    });

    const serializer = new XMLSerializer();
    const rawSvg = serializer.serializeToString(cloned);
    triggerFileDownload(
      rawSvg,
      buildExportFilename(`graf-osint-${result.hostname}`, 'svg'),
      'image/svg+xml;charset=utf-8;'
    );
  };

  if (nodes.length <= 1) {
    return (
      <section className="border border-slate-200 rounded-xl bg-white p-6 text-center space-y-2">
        <div className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-slate-100 text-slate-500">
          <Network className="w-4 h-4" />
        </div>
        <h2 className="text-sm font-semibold text-slate-900">
          Wizualna mapa powiązań (Graf OSINT)
        </h2>
        <p className="text-xs text-slate-600 max-w-md mx-auto leading-relaxed">
          Dla tej analizy nie wykryto jeszcze powiązanych węzłów (subdomen, rekordów IP/MX, usług
          SaaS, rejestrów lub kontaktów e-mail). Włącz więcej modułów rekonesansu lub przeprowadź
          skanowanie domeny na żywo, aby zbudować graf powiązań.
        </p>
      </section>
    );
  }

  return (
    <section className="border border-slate-200 rounded-xl bg-white overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Network className="w-4 h-4 text-blue-700 shrink-0" />
              <h2 className="text-sm font-semibold text-slate-900">
                Wizualna mapa powiązań (Graf OSINT)
              </h2>
              <span className="font-mono text-xs tabular-nums text-slate-500">
                {filteredNodes.length} węzłów · {filteredEdges.length} powiązań
              </span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed max-w-3xl">
              {RECON_DESCRIPTIONS.osintGraphSection}
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2.2, Number((z + 0.2).toFixed(2))))}
              title="Powiększ graf"
              aria-label="Powiększ graf"
              className="p-1.5 text-slate-600 bg-white border border-slate-200 rounded-md hover:text-blue-700 hover:border-slate-300 transition-colors"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.55, Number((z - 0.2).toFixed(2))))}
              title="Pomniejsz graf"
              aria-label="Pomniejsz graf"
              className="p-1.5 text-slate-600 bg-white border border-slate-200 rounded-md hover:text-blue-700 hover:border-slate-300 transition-colors"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setZoom(1);
                setPan({ x: 0, y: 0 });
              }}
              title="Resetuj widok grafu"
              aria-label="Resetuj widok grafu"
              className="p-1.5 text-slate-600 bg-white border border-slate-200 rounded-md hover:text-blue-700 hover:border-slate-300 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              title={expanded ? 'Zmniejsz wysokość grafu' : 'Powiększ obszar roboczy grafu'}
              aria-label="Zmień rozmiar grafu"
              className="p-1.5 text-slate-600 bg-white border border-slate-200 rounded-md hover:text-blue-700 hover:border-slate-300 transition-colors"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleDownloadSvg}
              title="Pobierz mapę powiązań jako plik wektorowy SVG"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:text-blue-700 hover:border-slate-300 transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">SVG</span>
            </button>
          </div>
        </div>

        {/* Category Filter Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {(['subdomain', 'infra', 'saas', 'entity', 'contact'] as const).map((cat) => {
            const count = categoryCounts[cat];
            if (count === 0) return null;
            const active = visibleCategories.has(cat);
            const meta = CATEGORY_META[cat];
            return (
              <button
                key={cat}
                type="button"
                onClick={() => toggleCategory(cat)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border transition-colors ${
                  active
                    ? `${meta.badgeBg} ${meta.badgeText}`
                    : 'bg-white border-slate-200 text-slate-400 line-through'
                }`}
              >
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: active ? meta.fill : '#cbd5e1' }}
                />
                <span>{meta.label}</span>
                <span className="font-mono text-[11px] tabular-nums opacity-75">{count}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Interactive SVG Canvas + Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12">
        <div
          className={`lg:col-span-8 relative bg-slate-50/50 border-b lg:border-b-0 lg:border-r border-slate-200 select-none overflow-hidden ${
            expanded ? 'h-[580px]' : 'h-[430px]'
          }`}
        >
          <svg
            ref={svgRef}
            viewBox="0 0 900 580"
            className={`w-full h-full ${dragging ? 'cursor-grabbing' : 'cursor-grab'}`}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={handlePointerUp}
          >
            <g transform={`translate(${450 + pan.x * zoom}, ${290 + pan.y * zoom}) scale(${zoom}) translate(-450, -290)`}>
              {/* Subtle concentric guide rings */}
              <circle
                cx={450}
                cy={290}
                r={175}
                fill="none"
                stroke="#cbd5e1"
                strokeOpacity={0.35}
                strokeDasharray="4 5"
              />
              <circle
                cx={450}
                cy={290}
                r={245}
                fill="none"
                stroke="#cbd5e1"
                strokeOpacity={0.25}
                strokeDasharray="3 6"
              />

              {/* Edges */}
              {filteredEdges.map((edge) => {
                const from = nodeMap.get(edge.from);
                const to = nodeMap.get(edge.to);
                if (!from || !to) return null;
                const isHighlighted =
                  hoveredNodeId === edge.to ||
                  selectedNode?.id === edge.to ||
                  hoveredNodeId === edge.from;
                const strokeColor = edge.alert
                  ? '#dc2626'
                  : isHighlighted
                    ? CATEGORY_META[edge.category].fill
                    : '#94a3b8';
                const midX = (from.x + to.x) / 2;
                const midY = (from.y + to.y) / 2;
                return (
                  <g key={edge.id}>
                    <line
                      x1={from.x}
                      y1={from.y}
                      x2={to.x}
                      y2={to.y}
                      stroke={strokeColor}
                      strokeWidth={isHighlighted ? 2.2 : 1.25}
                      strokeOpacity={isHighlighted ? 0.9 : 0.42}
                      strokeDasharray={edge.alert ? '4 3' : undefined}
                    />
                    {edge.label && isHighlighted && (
                      <text
                        x={midX}
                        y={midY - 4}
                        textAnchor="middle"
                        fontSize={9}
                        fontWeight={600}
                        fill={strokeColor}
                      >
                        {edge.label}
                      </text>
                    )}
                  </g>
                );
              })}

              {/* Nodes */}
              {filteredNodes.map((node) => {
                const meta = CATEGORY_META[node.category];
                const isSelected = selectedNode?.id === node.id;
                const isHovered = hoveredNodeId === node.id;
                const fillColor = node.alert ? '#dc2626' : meta.fill;
                const strokeColor = node.alert ? '#991b1b' : meta.stroke;

                return (
                  <g
                    key={node.id}
                    data-graph-node="true"
                    transform={`translate(${node.x}, ${node.y})`}
                    className="cursor-pointer"
                    onClick={() => setSelectedNodeId(node.id)}
                    onMouseEnter={() => setHoveredNodeId(node.id)}
                    onMouseLeave={() => setHoveredNodeId(null)}
                  >
                    {(isSelected || isHovered || node.alert) && (
                      <circle
                        r={node.radius + 5}
                        fill={fillColor}
                        fillOpacity={isSelected ? 0.22 : 0.14}
                      />
                    )}
                    <circle
                      r={node.radius}
                      fill={fillColor}
                      stroke={isSelected ? '#ffffff' : strokeColor}
                      strokeWidth={isSelected ? 2.5 : 1.5}
                    />
                    {isSelected && (
                      <circle
                        r={node.radius + 3}
                        fill="none"
                        stroke={fillColor}
                        strokeWidth={1.8}
                      />
                    )}
                    {node.category === 'domain' && (
                      <circle r={node.radius - 7} fill="none" stroke="#ffffff" strokeOpacity={0.5} strokeWidth={1.5} />
                    )}
                    <text
                      y={node.radius + 13}
                      textAnchor="middle"
                      fontSize={node.category === 'domain' ? 11.5 : 9.8}
                      fontWeight={node.category === 'domain' || isSelected ? 700 : 600}
                      className="fill-slate-800"
                    >
                      {node.shortLabel}
                    </text>
                  </g>
                );
              })}
            </g>
          </svg>

          <div className="absolute bottom-2.5 left-3 text-[11px] text-slate-500 bg-white/90 px-2 py-1 rounded border border-slate-200">
            Przeciągnij tło, aby przesunąć · Kliknij węzeł, aby zobaczyć szczegóły
          </div>
        </div>

        {/* Selected Node Details Inspector */}
        <div className="lg:col-span-4 p-4 bg-white flex flex-col justify-between gap-4">
          {selectedNode ? (
            <div className="space-y-3">
              <div className="space-y-1">
                <span
                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 text-[11px] font-medium rounded border ${
                    selectedNode.alert
                      ? 'bg-red-50 border-red-200 text-red-700'
                      : `${CATEGORY_META[selectedNode.category].badgeBg} ${CATEGORY_META[selectedNode.category].badgeText}`
                  }`}
                >
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{
                      backgroundColor: selectedNode.alert
                        ? '#dc2626'
                        : CATEGORY_META[selectedNode.category].fill,
                    }}
                  />
                  {CATEGORY_META[selectedNode.category].label}
                </span>
                <h3 className="text-sm font-semibold text-slate-900 break-all">
                  {selectedNode.label}
                </h3>
                <p className="text-xs text-slate-500">{selectedNode.subtitle}</p>
              </div>

              <dl className="divide-y divide-slate-100 border-t border-slate-200">
                {selectedNode.details.map((d, idx) => (
                  <div key={idx} className="py-2 space-y-0.5">
                    <dt className="text-[11px] font-medium text-slate-500">{d.label}</dt>
                    <dd className="text-xs font-mono text-slate-900 break-all">{d.value}</dd>
                  </div>
                ))}
              </dl>

              {selectedNode.url && isSafeHttpUrl(selectedNode.url) && (
                <a
                  href={selectedNode.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:underline"
                >
                  <span>Otwórz zasób w nowej karcie</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          ) : (
            <p className="text-xs text-slate-500">Wybierz dowolny węzeł na mapie powiązań.</p>
          )}

          <div className="pt-3 border-t border-slate-200 text-[11px] text-slate-500 leading-relaxed">
            Mapa prezentuje najistotniejsze wykryte powiązania domeny (do 9 subdomen, IP/ASN/MX,
            narzędzia SaaS, ID analityczne, podmioty z rejestrów, IOD, GitHub i kontakty e-mail).
          </div>
        </div>
      </div>
    </section>
  );
}
