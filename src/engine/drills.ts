/** Calculations asked in the exam, with new figures each time. */
export interface Drill { name: string; text: string; answer: number; unit: string; how: string }
const money = (n: number) => n.toLocaleString('en-US');
export function drill(random: () => number = Math.random): Drill {
  const from = <T>(list: T[]): T => list[Math.floor(random() * list.length)]!;
  const value = from([50, 80, 120, 200, 400, 500, 750, 900]) * 1000;
  const share = from([10, 20, 25, 40, 50, 60]);
  const years = from([2, 4, 5, 10, 20]);
  const sle = (value * share) / 100;
  switch (from(['sle', 'ale', 'value', 'keys', 'rto'])) {
    case 'sle': return { name: 'Single loss expectancy', text: `An asset is worth $${money(value)}. An incident would destroy ${share}% of it. What is the SLE?`, answer: sle, unit: '$', how: `AV x EF = ${money(value)} x ${share / 100} = ${money(sle)}` };
    case 'ale': return { name: 'Annualized loss expectancy', text: `An asset is worth $${money(value)}. A fire would destroy ${share}% of it and is expected once in ${years} years. What is the ALE?`, answer: sle / years, unit: '$', how: `SLE = ${money(value)} x ${share / 100} = ${money(sle)}. ARO = 1/${years}. ALE = ${money(sle / years)}` };
    case 'value': {
      const [before, after, cost] = [from([40, 60, 90, 120]) * 1000, from([5, 10, 20]) * 1000, from([8, 15, 30, 50]) * 1000];
      return { name: 'Value of a safeguard', text: `A safeguard costs $${money(cost)} a year and lowers the ALE from $${money(before)} to $${money(after)}. What is its yearly value? Use a minus sign if it loses money.`, answer: before - after - cost, unit: '$', how: `ALE before - ALE after - cost = ${money(before)} - ${money(after)} - ${money(cost)} = ${money(before - after - cost)}` };
    }
    case 'keys': {
      const n = from([5, 8, 12, 20, 30, 100]);
      return random() < 0.7
        ? { name: 'Symmetric keys', text: `${n} people want pairwise secret communication with symmetric keys. How many keys are needed?`, answer: (n * (n - 1)) / 2, unit: '', how: `n(n-1)/2 = ${n} x ${n - 1} / 2 = ${(n * (n - 1)) / 2}` }
        : { name: 'Asymmetric keys', text: `${n} people use asymmetric cryptography. How many keys exist in total?`, answer: 2 * n, unit: '', how: `2n = 2 x ${n} = ${2 * n}` };
    }
    default: {
      const [mtd, wrt] = [from([8, 12, 24, 48, 72]), from([1, 2, 4, 6])];
      return { name: 'Longest acceptable RTO', text: `The MTD of a process is ${mtd} hours. Once systems are back, staff need ${wrt} hours to verify data and catch up. What is the longest acceptable RTO, in hours?`, answer: mtd - wrt, unit: 'h', how: `RTO + WRT <= MTD, so RTO <= ${mtd} - ${wrt} = ${mtd - wrt}` };
    }
  }
}
/** Accepts "12,000", "$12 000" and "12000.00". */
export const readNumber = (s: string): number => (/\d/.test(s) ? Number(s.replace(/[\s,$h\u00a0\u202f]/gi, '').replace(/[\u2212\u2013]/g, '-')) : NaN);
