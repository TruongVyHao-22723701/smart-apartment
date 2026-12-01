import { CATEGORIES } from './ds6';

/** Handling teams are the staff roles that already exist (table `role`); there is no separate team entity. */
export const TEAMS = ['TECH', 'GUARD', 'ADMIN_CSKH'] as const;
export type Team = (typeof TEAMS)[number];

/** PROPOSAL placeholder, to be confirmed together with the category list (FR-AI-01, BR-702). */
const TEAM_BY_CATEGORY: Record<(typeof CATEGORIES)[number], Team> = {
  electric: 'TECH',
  water: 'TECH',
  elevator: 'TECH',
  facility: 'TECH',
  security: 'GUARD',
  noise: 'GUARD',
  parking: 'GUARD',
  cleaning: 'ADMIN_CSKH',
  other: 'ADMIN_CSKH',
};

/** Team for a suggested category; null when there is no category or it is not a known one. */
export function teamFor(category: string | null): Team | null {
  return category !== null && Object.hasOwn(TEAM_BY_CATEGORY, category)
    ? TEAM_BY_CATEGORY[category as keyof typeof TEAM_BY_CATEGORY]
    : null;
}
