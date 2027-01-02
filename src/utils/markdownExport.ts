import type { DomainReconResult, ExtractedContact } from '../types.ts';
import { formatDateTimePl, labelCategory, labelVerificationStatus } from './export.ts';

function mdEscape(val: string): string {
  return val.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim();
}

export function reconToMarkdown(
  result: DomainReconResult,
  options?: {
    tags?: string[];
    notes?: string;
    attachedContacts?: ExtractedContact[];
  }
): string {
  const lines: string[] = [];
  const host = result.hostname || result.apexDomain || result.targetUrl;

  lines.push(`# Raport audytu OSINT — ${host}`);
  lines.push('');
  lines.push(`- **Docelowy URL:** ${result.finalUrl || result.targetUrl}`);
  lines.push(`- **Domena główna:** \`${result.apexDomain}\``);
  lines.push(`- **Data skanowania:** ${formatDateTimePl(result.scannedAt)}`);
  if (options?.tags && options.tags.length > 0) {
    lines.push(`- **Tagi:** ${options.tags.map((t) => `\`${t}\``).join(', ')}`);
  }
  lines.push('');

  if (options?.notes && options.notes.trim()) {
    lines.push('## Notatki własne');
    lines.push('');
    lines.push(options.notes.trim());
    lines.push('');
  }

  // Security Scorecard
  if (result.securityScorecard) {
    const sc = result.securityScorecard;
    lines.push(`## Karta oceny bezpieczeństwa: **${sc.grade}** (${sc.score}/100)`);
    lines.push('');
    lines.push(sc.summary);
    lines.push('');
    lines.push('| Obszar | Wynik |');
    lines.push('| --- | --- |');
    for (const c of sc.categoryScores) {
      lines.push(`| ${mdEscape(c.name)} | **${c.score}/${c.maxScore}** |`);
    }
    lines.push('');

    if (sc.findings.length > 0) {
      lines.push('### Główne ustalenia');
      lines.push('');
      for (const f of sc.findings) {
        lines.push(`- **[${f.severity.toUpperCase()}]** (${f.category}) **${f.title}** — ${f.detail}`);
      }
      lines.push('');
    }

    if (sc.remediations.length > 0) {
      lines.push('### Gotowe poprawki konfiguracyjne');
      lines.push('');
      for (const rem of sc.remediations) {
        lines.push(`#### ${rem.title} (${rem.platform})`);
        lines.push(rem.description);
        lines.push('```');
        lines.push(rem.code);
        lines.push('```');
        lines.push('');
      }
    }
  }

  // Business & Registries
  lines.push('## Dane firmowe i rejestry');
  lines.push('');
  const ids = result.business.identifiers;
  if (ids.nip.length > 0) lines.push(`- **NIP:** ${ids.nip.join(', ')}`);
  if (ids.regon.length > 0) lines.push(`- **REGON:** ${ids.regon.join(', ')}`);
  if (ids.krs.length > 0) lines.push(`- **KRS:** ${ids.krs.join(', ')}`);
  if (ids.vatEu.length > 0) lines.push(`- **VAT-EU:** ${ids.vatEu.join(', ')}`);
  if (result.business.phones.length > 0) {
    lines.push(`- **Telefony:** ${result.business.phones.join(', ')}`);
  }
  if (result.business.addresses.length > 0) {
    lines.push(`- **Adresy:** ${result.business.addresses.join(' · ')}`);
  }
  if (result.registries.vatList.length > 0) {
    for (const v of result.registries.vatList) {
      lines.push(`- **Biała Lista VAT (${v.nip}):** ${v.name || '—'} — status: ${v.statusVat || '—'}`);
    }
  }
  if (result.registries.krsList.length > 0) {
    for (const k of result.registries.krsList) {
      lines.push(`- **KRS (${k.krs}):** ${k.name || '—'} (${k.legalForm || '—'})`);
    }
  }
  lines.push('');

  // Infrastructure, TLS, Mail & Extended DNS
  lines.push('## Infrastruktura, SSL/TLS i DNS');
  lines.push('');
  if (result.network.primaryIp) {
    lines.push(
      `- **IP / ASN:** \`${result.network.primaryIp}\` (${result.network.asn || '—'} · ${result.network.asnOrg || '—'})`
    );
  }
  if (result.tls.available) {
    lines.push(
      `- **Certyfikat SSL/TLS:** ${result.tls.issuerCn || result.tls.issuerOrg || '—'}, ważny do ${result.tls.validTo || '—'} (${result.tls.daysRemaining ?? '?'} dni)`
    );
  }
  if (result.rdapDomain.registrar || result.rdapDomain.expiresAt) {
    lines.push(
      `- **RDAP domeny:** rejestrator ${result.rdapDomain.registrar || '—'}, wygasa ${result.rdapDomain.expiresAt || '—'}`
    );
  }
  if (result.tlsAndMailAudit?.mailDeliverability) {
    const md = result.tlsAndMailAudit.mailDeliverability;
    lines.push(`- **Ocena poczty:** **${md.grade}** (${md.score}/100)`);
  }
  if (result.extendedDns) {
    const ed = result.extendedDns;
    lines.push(
      `- **Propagacja DNS (1.1.1.1 / 8.8.8.8 / 9.9.9.9):** ${
        ed.propagation.consistent
          ? 'Spójna'
          : `Rozbieżność (${ed.propagation.mismatchedTypes.join(', ')})`
      }`
    );
    lines.push(
      `- **Gotowość IPv6:** ${ed.ipv6.hasAaaaHost ? `AAAA obecne (${ed.ipv6.aaaaHost.join(', ')})` : 'Brak AAAA'}`
    );
    if (ed.srvRecords.length > 0) {
      lines.push(
        `- **Rekordy SRV:** ${ed.srvRecords.map((s) => `${s.service} → ${s.target}:${s.port}`).join('; ')}`
      );
    }
    if (ed.tlsaRecords.length > 0) {
      lines.push(`- **DANE / TLSA:** ${ed.tlsaRecords.length} wpisów`);
    }
  }
  lines.push('');

  // Exposure & Secrets
  if (result.exposureAndSecrets) {
    const exp = result.exposureAndSecrets;
    lines.push('## Higiena plików konfiguracyjnych i wycieków w kodzie');
    lines.push('');
    lines.push(`- Sprawdzono ścieżek: **${exp.pathsChecked}**, skryptów JS: **${exp.scriptsScanned}**`);
    if (exp.exposedFiles.length > 0) {
      for (const f of exp.exposedFiles) {
        lines.push(`- **[${f.severity.toUpperCase()}]** \`${f.path}\` — ${f.detail}`);
      }
    }
    if (exp.secretFindings.length > 0) {
      for (const s of exp.secretFindings) {
        lines.push(`- **[${s.severity.toUpperCase()}]** ${s.type}: \`${s.maskedPreview}\` (${s.sourceUrl})`);
      }
    }
    if (exp.exposedFiles.length === 0 && exp.secretFindings.length === 0) {
      lines.push('- Nie wykryto wrażliwych wystawionych plików ani oczywistych wycieków sekretów.');
    }
    lines.push('');
  }

  // Links & Hygiene
  if (result.linksAndHygiene) {
    const lh = result.linksAndHygiene;
    lines.push('## Linki, Mixed Content, TTFB i SEO');
    lines.push('');
    lines.push(`- **TTFB:** ${lh.ttfbMs !== null ? `${lh.ttfbMs} ms` : '—'} | **Ocena higieny:** ${lh.seoAndA11y.hygieneScore}/100`);
    lines.push(`- **Linki:** ${lh.healthyLinksCount}/${lh.linksChecked} poprawnych, ${lh.brokenLinks.length} zepsutych`);
    lines.push(`- **Mixed Content:** ${lh.mixedContent.length}`);
    if (lh.brokenLinks.length > 0) {
      lines.push('');
      lines.push('| Zepsuty link | Status / Przyczyna |');
      lines.push('| --- | --- |');
      for (const b of lh.brokenLinks) {
        lines.push(`| ${mdEscape(b.url)} | ${b.statusCode ? `HTTP ${b.statusCode}` : mdEscape(b.reason)} |`);
      }
    }
    lines.push('');
  }

  // Subdomains
  if (result.ctSubdomains.subdomains.length > 0) {
    lines.push(`## Subdomeny CT (${result.ctSubdomains.subdomains.length})`);
    lines.push('');
    lines.push(result.ctSubdomains.subdomains.slice(0, 60).map((s) => `\`${s}\``).join(', '));
    lines.push('');
  }

  // Attached scanner emails
  if (options?.attachedContacts && options.attachedContacts.length > 0) {
    lines.push(`## Kontakty e-mail ze Skanera (${options.attachedContacts.length})`);
    lines.push('');
    lines.push('| Adresat | Stanowisko | E-mail | Typ | Weryfikacja MX |');
    lines.push('| --- | --- | --- | --- | --- |');
    for (const c of options.attachedContacts) {
      const mx = c.verification
        ? `${labelVerificationStatus(c.verification.status)} (${c.verification.score}/100)`
        : '—';
      lines.push(
        `| ${mdEscape(c.recipientName || '—')} | ${mdEscape(c.role || '—')} | ${mdEscape(c.email)} | ${mdEscape(labelCategory(c.category))} | ${mdEscape(mx)} |`
      );
    }
    lines.push('');
  }

  lines.push('---');
  lines.push('_Wygenerowano wyłącznie do celów edukacyjnych i audytu własnych zasobów._');
  return lines.join('\n');
}
