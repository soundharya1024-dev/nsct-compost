import type { CompostMethod, GuidanceCategory } from './types.js';

export interface SeedGuidanceRule {
  slug: string;
  title: string;
  category: GuidanceCategory;
  applicableMethods: CompostMethod[];
  minValue?: number | null;
  maxValue?: number | null;
  unit?: string | null;
  secondaryMin?: number | null;
  secondaryMax?: number | null;
  secondaryUnit?: string | null;
  summary: string;
  plainLanguageCaveat: string;
  sourceTitle: string;
  sourceUrl: string;
  sourcePublishedOrReviewedDate: string;
}

export const INITIAL_GUIDANCE_RULES: SeedGuidanceRule[] = [
  {
    slug: 'hot-pile-active-temp',
    title: 'Active hot compost approximate temperature range',
    category: 'temperature',
    applicableMethods: ['hot_pile', 'in_vessel', 'windrow'],
    minValue: 45,
    maxValue: 71,
    unit: '°C',
    secondaryMin: 113,
    secondaryMax: 160,
    secondaryUnit: '°F',
    summary:
      'Active hot compost piles typically operate around 45–71°C (113–160°F) during peak heating.',
    plainLanguageCaveat:
      'Approximate guidance for active hot piles only. Different sources and facility methods use different targets — this is not a universal pass/fail limit, and it does not apply to passive piles or worm bins.',
    sourceTitle: 'U.S. EPA — Approaches to Composting',
    sourceUrl: 'https://www.epa.gov/sustainable-management-food/approaches-composting',
    sourcePublishedOrReviewedDate: '2024-11-15',
  },
  {
    slug: 'hot-pile-high-temp-attention',
    title: 'Hot compost high-temperature attention threshold',
    category: 'temperature',
    applicableMethods: ['hot_pile', 'in_vessel', 'windrow'],
    minValue: 71,
    maxValue: null,
    unit: '°C',
    secondaryMin: 160,
    secondaryMax: null,
    secondaryUnit: '°F',
    summary:
      'Readings above 71°C (160°F) warrant attention. Very high heat can slow beneficial microbes and dry out the core.',
    plainLanguageCaveat:
      'Flagged for user attention in hot piles. Check moisture and consider aerating or turning if appropriate for your system.',
    sourceTitle: 'U.S. EPA — Approaches to Composting',
    sourceUrl: 'https://www.epa.gov/sustainable-management-food/approaches-composting',
    sourcePublishedOrReviewedDate: '2024-11-15',
  },
  {
    slug: 'hot-pile-low-activity-temp',
    title: 'Hot compost possible low-activity threshold',
    category: 'temperature',
    applicableMethods: ['hot_pile', 'in_vessel', 'windrow'],
    minValue: null,
    maxValue: 20,
    unit: '°C',
    secondaryMin: null,
    secondaryMax: 68,
    secondaryUnit: '°F',
    summary:
      'Readings below 20°C (68°F) may indicate low microbial activity when a hot pile is expected to be actively heating.',
    plainLanguageCaveat:
      'Only applies when a pile is expected to be actively heating. Cool temperatures are normal during curing or cold weather and never prove compost is ready.',
    sourceTitle: 'U.S. EPA — Composting At Home',
    sourceUrl: 'https://www.epa.gov/recycle/composting-home',
    sourcePublishedOrReviewedDate: '2024-11-15',
  },
  {
    slug: 'worm-bin-preferred-temp',
    title: 'Worm bin preferred temperature range',
    category: 'temperature',
    applicableMethods: ['worm_bin'],
    minValue: 15,
    maxValue: 25,
    unit: '°C',
    secondaryMin: 59,
    secondaryMax: 77,
    secondaryUnit: '°F',
    summary:
      'Home worm bins work best at moderate temperatures around 15–25°C (59–77°F).',
    plainLanguageCaveat:
      'Approximate comfort range for composting worms. Never apply hot-pile temperature targets to a worm bin — excessive heat harms worms.',
    sourceTitle: 'U.S. EPA — Composting At Home (Vermicomposting)',
    sourceUrl: 'https://www.epa.gov/recycle/composting-home',
    sourcePublishedOrReviewedDate: '2024-11-15',
  },
  {
    slug: 'passive-pile-temp-guidance',
    title: 'Passive pile temperature expectations',
    category: 'temperature',
    applicableMethods: ['passive_pile'],
    minValue: null,
    maxValue: null,
    unit: null,
    secondaryMin: null,
    secondaryMax: null,
    secondaryUnit: null,
    summary:
      'Passive (cold) piles decompose near outdoor air temperatures and take longer than hot piles.',
    plainLanguageCaveat:
      'Hot-compost temperature thresholds do not apply to passive piles. Track texture, smell, and moisture over time instead of expecting high heat.',
    sourceTitle: 'U.S. EPA — Composting At Home',
    sourceUrl: 'https://www.epa.gov/recycle/composting-home',
    sourcePublishedOrReviewedDate: '2024-11-15',
  },
  {
    slug: 'managed-moisture-target',
    title: 'Managed compost approximate moisture target (meter)',
    category: 'moisture',
    applicableMethods: ['hot_pile', 'bin', 'tumbler', 'in_vessel', 'windrow', 'other'],
    minValue: 50,
    maxValue: 60,
    unit: '%',
    secondaryMin: null,
    secondaryMax: null,
    secondaryUnit: null,
    summary:
      'For managed compost, 50–60% moisture is an approximate target when measured with a suitable meter or drying method.',
    plainLanguageCaveat:
      'Approximate guidance only. Moisture meters vary significantly and readings may not be comparable unless the device and measurement method are known. Home users can rely on the gloved squeeze test ("wrung-out sponge").',
    sourceTitle: 'University of Minnesota Extension — Aged Manure Is Not Composted Manure',
    sourceUrl:
      'https://blog-crop-news.extension.umn.edu/2022/02/aged-manure-is-not-composted-manure.html',
    sourcePublishedOrReviewedDate: '2022-02-01',
  },
  {
    slug: 'managed-moisture-broad-range',
    title: 'Managed compost broader approximate moisture activity range',
    category: 'moisture',
    applicableMethods: ['hot_pile', 'passive_pile', 'bin', 'tumbler', 'in_vessel', 'windrow', 'other', 'not_sure'],
    minValue: 40,
    maxValue: 65,
    unit: '%',
    secondaryMin: null,
    secondaryMax: null,
    secondaryUnit: null,
    summary:
      'A broader approximate range of 40–65% moisture supports decomposition before piles become too dry or waterlogged.',
    plainLanguageCaveat:
      'Approximate activity range for metered readings. Above ~65%, air spaces fill with water; below ~40%, microbial activity slows down. Always compare only readings taken with the same device and method.',
    sourceTitle: 'University of Minnesota Extension — Aged Manure Is Not Composted Manure',
    sourceUrl:
      'https://blog-crop-news.extension.umn.edu/2022/02/aged-manure-is-not-composted-manure.html',
    sourcePublishedOrReviewedDate: '2022-02-01',
  },
  {
    slug: 'mature-compost-ph-general',
    title: 'Common general pH range for mature compost',
    category: 'ph',
    applicableMethods: ['hot_pile', 'passive_pile', 'bin', 'tumbler', 'worm_bin', 'in_vessel', 'windrow', 'other', 'not_sure'],
    minValue: 6.0,
    maxValue: 8.0,
    unit: 'pH',
    secondaryMin: null,
    secondaryMax: null,
    secondaryUnit: null,
    summary:
      'Finished, mature compost commonly falls in a general pH range of roughly 6 to 8 (near neutral).',
    plainLanguageCaveat:
      'General descriptive range — NOT a readiness test or universal target. Never guess a numeric pH from a strip color without the kit chart, and never add lime or sulfur from a single reading.',
    sourceTitle: 'Cornell Composting — Monitoring Compost pH',
    sourceUrl: 'https://www.compost.css.cornell.edu/monitor/monitorph.html',
    sourcePublishedOrReviewedDate: '2024-01-15',
  },
  {
    slug: 'process-ph-broad-range',
    title: 'Broader pH range observed during composting',
    category: 'ph',
    applicableMethods: ['hot_pile', 'passive_pile', 'bin', 'tumbler', 'in_vessel', 'windrow', 'other', 'not_sure'],
    minValue: 5.5,
    maxValue: 8.5,
    unit: 'pH',
    secondaryMin: null,
    secondaryMax: null,
    secondaryUnit: null,
    summary:
      'During active composting, pH commonly fluctuates across a broader range (around 5.5–8.5) as organic acids form and break down.',
    plainLanguageCaveat:
      'Broad process range only, not a pass/fail limit. If a reading looks unusual, repeat the test following kit instructions or use a suitable laboratory test rather than adjusting pH immediately.',
    sourceTitle: 'Cornell Composting — Monitoring Compost pH',
    sourceUrl: 'https://www.compost.css.cornell.edu/monitor/monitorph.html',
    sourcePublishedOrReviewedDate: '2024-01-15',
  },
  {
    slug: 'home-browns-to-greens-ratio',
    title: 'Home compost brown-to-green starting volume guide',
    category: 'materials',
    applicableMethods: ['hot_pile', 'passive_pile', 'bin', 'tumbler', 'in_vessel', 'windrow', 'other', 'not_sure'],
    minValue: 2,
    maxValue: 3,
    unit: '× browns per 1× greens (by volume)',
    secondaryMin: null,
    secondaryMax: null,
    secondaryUnit: null,
    summary:
      'Use roughly 2 to 3 times as much brown material (dry leaves, straw, plain cardboard) as green material (food scraps, fresh grass) by volume as a starting point.',
    plainLanguageCaveat:
      'A practical starting guide for home composting — not a strict recipe. Dense or wet materials may need extra browns to maintain airflow.',
    sourceTitle: 'U.S. EPA — Composting At Home',
    sourceUrl: 'https://www.epa.gov/recycle/composting-home',
    sourcePublishedOrReviewedDate: '2024-11-15',
  },
  {
    slug: 'home-materials-caution',
    title: 'Materials caution for home composting systems',
    category: 'safety',
    applicableMethods: ['hot_pile', 'passive_pile', 'bin', 'tumbler', 'worm_bin', 'in_vessel', 'windrow', 'other', 'not_sure'],
    minValue: null,
    maxValue: null,
    unit: null,
    secondaryMin: null,
    secondaryMax: null,
    secondaryUnit: null,
    summary:
      'For basic home piles, check local guidance before adding meat, dairy, oils, pet waste, or diseased plants.',
    plainLanguageCaveat:
      'Different composting methods and municipal/facility systems accept different feedstocks. Never assume every system handles the same materials safely.',
    sourceTitle: 'U.S. EPA — Composting At Home',
    sourceUrl: 'https://www.epa.gov/recycle/composting-home',
    sourcePublishedOrReviewedDate: '2024-11-15',
  },
];
