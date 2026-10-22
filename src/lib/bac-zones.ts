// Zones from ulykke-promille (src/components/BacZone.tsx), in per mille (‰).
export const bacZones = [
  { id: "sober", label: "Edru", from: 0 },
  { id: "mild", label: "Lett", from: 0.2 },
  { id: "moderate", label: "Brisen", from: 0.5 },
  { id: "high", label: "Full", from: 1 },
  { id: "critical", label: "Fare", from: 1.5 },
] as const;

export type BacZoneId = (typeof bacZones)[number]["id"];

export function bacZoneFor(promille: number) {
  return bacZones.findLast((zone) => promille >= zone.from) ?? bacZones[0];
}

export function formatPromille(promille: number) {
  return `${promille.toFixed(2)}‰`;
}

/** The zone's line colour, for charts. */
export const zoneStroke = (id: BacZoneId) => `var(--bac-${id})`;
/** The zone's colour for text, darkened where it needs to be to read on white. */
export const zoneText = (id: BacZoneId) => `var(--bac-${id}-text)`;
