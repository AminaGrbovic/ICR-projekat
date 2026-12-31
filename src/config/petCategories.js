export const PET_CATEGORIES = Object.freeze([
  "Kućni ljubimci",
  "Egzotični ljubimci",
  "Domaće životinje",
]);

const normalizedSpeciesCategoryMap = Object.freeze({
  pas: "Kućni ljubimci",
  macka: "Kućni ljubimci",
  papagaj: "Egzotični ljubimci",
  zmija: "Egzotični ljubimci",
  iguana: "Egzotični ljubimci",
  krava: "Domaće životinje",
  ovca: "Domaće životinje",
  koza: "Domaće životinje",
  konj: "Domaće životinje",
});

export function normalizeSpecies(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("sr-Latn")
    .trim();
}

export function inferPetCategory(species) {
  return normalizedSpeciesCategoryMap[normalizeSpecies(species)] || null;
}

export function hasKnownSpeciesMismatch(species, category) {
  const inferred = inferPetCategory(species);
  return Boolean(inferred && inferred !== category);
}

export default Object.freeze({
  VALUES: PET_CATEGORIES,
  infer: inferPetCategory,
  hasKnownSpeciesMismatch,
});
