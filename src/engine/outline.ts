/** Domain names and average weights, from the two ISC2 outlines (read on 2026-12-27). */
export interface Outline { id: '2024' | '2027'; label: string; domains: { name: string; weight: number }[] }
const NAMES = ['Security and Risk Management', 'Asset Security', 'Security Architecture and Engineering', 'Communication and Network Security', 'Identity and Access Management', 'Security Assessment and Testing', 'Security Operations', 'Software Development Security'];
const make = (id: Outline['id'], label: string, names: string[], weights: number[]): Outline => ({ id, label, domains: names.map((name, i) => ({ name, weight: weights[i]! })) });
export const CHANGE = '2027-04-15';
export const OUTLINES = {
  2024: make('2024', 'April 2024 outline', NAMES, [16, 10, 13, 13, 13, 12, 13, 10]),
  2027: make('2027', 'April 2027 outline', ['Security Governance and Risk Management', ...NAMES.slice(1)], [13.6, 12, 12.8, 12.8, 13.6, 11.2, 12.8, 11.2]),
};
/** The exam date decides. Without a date, today does. */
export const outlineFor = (examDay: string, today: string): Outline => OUTLINES[(examDay || today) >= CHANGE ? 2027 : 2024];
