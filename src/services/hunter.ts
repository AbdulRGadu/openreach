import { isValidEmail } from '../http.ts';

interface Mailbox {
  value?: string;
  type?: string;
  verification?: { status?: string };
}
interface Company {
  domain: string;
  organization?: string;
}

export function businessInbox(domain: string, emails: Mailbox[]): string | undefined {
  for (const item of emails) {
    const email = item?.value?.trim().toLowerCase();
    if (item?.verification?.status !== 'valid' || item.type !== 'generic' || !email || !isValidEmail(email))
      continue;
    const [local, host] = email.split('@');
    if (
      host === domain &&
      /^(hello|info|contact|enquiries|inquiries|office|business|sales|admin|team)$/.test(local!)
    )
      return email;
  }
}

async function hunter<T>(key: string, path: string, body?: object): Promise<T> {
  const response = await fetch('https://api.hunter.io/v2/' + path, {
    method: body ? 'POST' : 'GET',
    redirect: 'error',
    headers: { 'X-API-KEY': key, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(12000),
  });
  if (response.status === 404 && path.startsWith('companies/find?')) return null as T;
  if (!response.ok) throw new Error('Hunter HTTP ' + response.status);
  const { data } = await response.json<{ data: T }>();
  if (!data) throw new Error('Missing Hunter data');
  return data;
}

export async function findCompanies(key: string, country: string, keywords: string, offset: number) {
  const companies = await hunter<Company[]>(key, 'discover', {
    headquarters_location: { include: [{ country }] },
    keywords: {
      include: keywords
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean),
      match: 'any',
    },
    limit: 2,
    ...(offset ? { offset } : {}),
  });
  if (!Array.isArray(companies)) throw new Error('Invalid Hunter data');
  return companies.slice(0, 2);
}

export async function lookupInbox(key: string, domain: string) {
  const data = await hunter<{ emails: Mailbox[]; industry?: string }>(
    key,
    'domain-search?type=generic&verification_status=valid&limit=10&domain=' + encodeURIComponent(domain),
  );
  return { email: businessInbox(domain, data.emails || []), industry: data.industry };
}

interface CompanyDetails {
  domain?: string;
  category?: { industry?: string; subIndustry?: string };
  description?: string;
  geo?: { countryCode?: string };
}

export async function companyContext(key: string, domain: string, country: string) {
  const data = await hunter<CompanyDetails | null>(
    key,
    'companies/find?domain=' + encodeURIComponent(domain),
  );
  if (
    !data ||
    data.domain?.toLowerCase() !== domain ||
    (data.geo?.countryCode && data.geo.countryCode.toUpperCase() !== country)
  )
    return { industries: [], description: '' };
  const industries = [data.category?.subIndustry, data.category?.industry].filter(
    (x): x is string => typeof x === 'string' && !!x.trim(),
  );
  const description = typeof data.description === 'string' ? data.description.trim().slice(0, 500) : '';
  return { industries, description };
}
