export const RELATION_KINDS = {
  location: "Si trova in",
  contains: "Contiene il luogo",
  residence: "Risiede a",
  workplace: "Lavora presso",
  staff: "È il luogo di lavoro di",
  membership: "Appartenenza",
  origin: "Provenienza",
  temporary: "Presenza temporanea",
  historical: "Relazione passata",
  reference: "Altro riferimento",
} as const;

export type RelationKind = keyof typeof RELATION_KINDS;

export function isRelationKind(value: unknown): value is RelationKind {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(RELATION_KINDS, value);
}
