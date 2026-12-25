export interface GlossaryEntry {
  term: string;
  shortDefinition: string;
  details: string;
  example?: string;
}

export const GLOSSARY_ENTRIES: GlossaryEntry[] = [
  {
    term: 'pH',
    shortDefinition: 'A 0–14 scale showing whether compost is acidic, neutral, or alkaline.',
    details:
      'Below 7 is acidic, 7 is neutral, and above 7 is alkaline. Compost pH naturally shifts during decomposition (often starting slightly acidic before settling near neutral). A single pH reading never proves compost is finished, and you should not add lime or sulfur from one test.',
    example: 'Cornell Composting notes pH 6–8 as a common general range for mature compost.',
  },
  {
    term: 'Moisture (Squeeze Test)',
    shortDefinition: 'How much water is in the pile — ideally damp like a wrung-out sponge.',
    details:
      'Wear gloves, grab a handful from inside the pile, and squeeze firmly. Compost that holds together with a few drops or no free dripping is usually well-moistened. If it crumbles apart, it may be too dry; if water streams out, it may be too wet.',
    example: 'For managed compost with a tested moisture meter, 50–60% is an approximate target.',
  },
  {
    term: 'Curing',
    shortDefinition: 'The quiet resting period after active heating slows down.',
    details:
      'During curing, temperatures drop closer to outdoor air, fungi and slower microbes stabilize remaining organic matter, and texture becomes dark and crumbly. Skipping curing can leave compost unstable for delicate seedlings.',
  },
  {
    term: 'Greens & Browns',
    shortDefinition: 'Nitrogen-rich ("greens") and carbon-rich ("browns") compost ingredients.',
    details:
      'Greens include kitchen scraps, coffee grounds, and fresh grass clippings. Browns include dry leaves, straw, untreated wood chips, and shredded plain cardboard. EPA home composting guidance suggests at least 2–3 times as much brown material as green material by volume as a starting guide.',
  },
  {
    term: 'Active Heating (Thermophilic)',
    shortDefinition: 'When microbes break down materials rapidly enough to generate high heat.',
    details:
      'Large, balanced hot piles can reach roughly 45–71°C (113–160°F). Passive piles, small bins, and tumblers often stay cooler and still make compost — just more slowly. Worm bins must NEVER reach hot-pile temperatures.',
  },
  {
    term: 'Aeration & Turning',
    shortDefinition: 'Getting oxygen into the pile so aerobic microbes thrive.',
    details:
      'Compact or soggy piles run low on oxygen, which can cause sour or rotten smells. Turning or mixing loosens compacted layers and adds air. Different systems need different turning schedules — passive piles rarely need turning, and worm bins should only be fluffed gently.',
  },
  {
    term: 'Pathogen Reduction',
    shortDefinition: 'Formal heat-and-time standards used in regulated composting to reduce harmful microbes.',
    details:
      'User-entered readings alone do not guarantee pathogen removal or compost safety. Even where formal time-and-temperature process rules apply (such as regulated windrow or vessel standards), process records are distinct from laboratory testing.',
  },
  {
    term: 'Stale Sensor Data',
    shortDefinition: 'A device reading that is too old or came from a disconnected sensor.',
    details:
      'NSCT separates stale or disconnected sensor readings from current conditions and will not trigger alerts from outdated sensor data.',
  },
];

export const DISCLAIMER_TEXT =
  'This is an estimate from your observations. It does not prove compost safety or maturity.';

export const PATHOGEN_SAFETY_NOTE =
  'User-entered observations cannot prove pathogen removal or guarantee compost safety. Formal pathogen-reduction standards require specific methods, continuous/verified time-temperature records, and remain distinct from laboratory verification.';

export const SOURCES_SYSTEM_CAVEAT =
  'These sources discuss different composting systems (home bins, worm bins, managed piles, and agricultural operations). Local laws, ordinances, and facility requirements can differ.';
