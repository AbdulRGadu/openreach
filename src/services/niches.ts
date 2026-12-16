import covera from '../../public/covera.json' with { type: 'json' };

export const isLeadTemplate = (template?:string|null) =>
  template===covera.leadTemplate || template===covera.leadProofTemplate;
export const isCoveraTemplate = (template?:string|null) =>
  isLeadTemplate(template) || template===covera.template || template===covera.proofTemplate;

export function campaignIdeas(industry:string|null, template?:string|null) {
  if(!isCoveraTemplate(template)) return [];
  const niche=nicheFor(industry);
  return (isLeadTemplate(template)?niche?.outreach:niche?.ideas) ?? [];
}

export function nicheFor(industry: string | null) {
  const value = industry?.toLowerCase().trim().replace(/\s+/g, ' ');
  if (!value) return;
  const matches = covera.niches.filter((n) => n.aliases.includes(value));
  return matches.length === 1 ? matches[0] : undefined;
}
