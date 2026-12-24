import type { SupportedLocale } from "@/types";
import { buildXlsx, type XlsxCell, type XlsxColumn } from "@/lib/xlsx-writer";
import { catalogStatus } from "@/lib/catalog-validity";
import { translations } from "@/lib/i18n";

/**
 * Excel import/export of the two catalogs (competencies and training courses).
 *
 * Pure functions, no database: the routes load the existing rows and apply the plan. The file is the source of
 * truth for the columns it contains: an item is recognised by its natural key (competency name; course title +
 * provider), created when new and updated when it exists. Nothing is ever deleted by an import.
 */

/**
 * The two catalogs that can be imported and exported.
 */
export type CatalogKind = "competencies" | "courses";

/**
 * Most data rows accepted in one import.
 */
export const MAX_IMPORT_ROWS = 2000;
/**
 * Largest import file accepted, in bytes (2 MiB).
 */
export const MAX_IMPORT_BYTES = 2 * 1024 * 1024;

/**
 * What can be wrong with a row, a column or the file as a whole.
 */
export type ImportErrorCode =
  | "required"
  | "invalid_number"
  | "invalid_option"
  | "invalid_url"
  | "too_long"
  | "duplicate_in_file"
  | "ambiguous_match"
  | "missing_column"
  | "no_rows"
  | "too_many_rows";

/**
 * One problem found while reading an import file; the import reports all of them, not just the first.
 */
export interface ImportIssue {
  /** Spreadsheet row (the header is row 1); 0 for problems with the file as a whole. */
  row: number;
  /** The column title as written in the file (or the expected one when the column is missing). */
  column?: string;
  code: ImportErrorCode;
  /** Code-specific detail: the other row of a duplicate, the maximum length, the accepted values. */
  detail?: string;
}

type FieldKind = "text" | "longtext" | "int" | "level" | "framework" | "bool" | "url";

interface FieldSpec {
  key: string;
  kind: FieldKind;
  /** Must have a value (on a new item, and never blanked on an existing one). */
  required?: boolean;
  max?: number;
  /** A blank cell uses this for a new item and leaves an existing one unchanged (instead of clearing it). */
  blankKeeps?: boolean;
  width: number;
}

const SPECS: Record<CatalogKind, FieldSpec[]> = {
  competencies: [
    { key: "name", kind: "text", required: true, max: 300, width: 32 },
    { key: "category", kind: "text", required: true, max: 100, width: 18 },
    { key: "description", kind: "longtext", required: true, max: 5000, width: 60 },
    { key: "benchmarks", kind: "longtext", max: 5000, width: 60 },
  ],
  courses: [
    { key: "title", kind: "text", required: true, max: 300, width: 36 },
    { key: "provider", kind: "text", required: true, max: 300, width: 24 },
    { key: "category", kind: "text", max: 100, blankKeeps: true, width: 20 },
    { key: "frameworkCategory", kind: "framework", blankKeeps: true, width: 22 },
    { key: "durationHours", kind: "int", blankKeeps: true, width: 12 },
    { key: "cost", kind: "int", blankKeeps: true, width: 12 },
    { key: "level", kind: "level", blankKeeps: true, width: 16 },
    { key: "skillsCovered", kind: "longtext", max: 5000, width: 36 },
    { key: "certificationOffered", kind: "bool", blankKeeps: true, width: 16 },
    { key: "url", kind: "url", max: 2000, width: 30 },
    { key: "description", kind: "longtext", max: 5000, width: 60 },
  ],
};

const DEFAULTS: Record<CatalogKind, Record<string, string | number | boolean>> = {
  competencies: { benchmarks: "" },
  courses: {
    category: "Leadership",
    frameworkCategory: "formal_10",
    durationHours: 0,
    cost: 0,
    level: "Intermediate",
    certificationOffered: true,
    skillsCovered: "",
    url: "",
    description: "",
  },
};

/** Natural key of each catalog: the fields that say "this is the same item". */
const KEY_FIELDS: Record<CatalogKind, string[]> = { competencies: ["name"], courses: ["title", "provider"] };

const MAX_INT = 100_000_000;

// ---------------------------------------------------------------------------------------------------------------
// Texts in the five languages of the app

const LOCALES: SupportedLocale[] = ["en", "it", "es", "fr", "de"];

const HEADERS: Record<string, Record<SupportedLocale, string>> = {
  name: { en: "Name", it: "Nome", es: "Nombre", fr: "Nom", de: "Name" },
  category: { en: "Category", it: "Categoria", es: "Categoría", fr: "Catégorie", de: "Kategorie" },
  description: { en: "Description", it: "Descrizione", es: "Descripción", fr: "Description", de: "Beschreibung" },
  benchmarks: {
    en: "Level guidelines (1-5)",
    it: "Indicatori di livello (1-5)",
    es: "Indicadores de nivel (1-5)",
    fr: "Repères de niveau (1-5)",
    de: "Niveau-Richtwerte (1-5)",
  },
  title: { en: "Title", it: "Titolo", es: "Título", fr: "Titre", de: "Titel" },
  provider: { en: "Provider", it: "Ente erogatore", es: "Proveedor", fr: "Organisme", de: "Anbieter" },
  frameworkCategory: {
    en: "Learning type (70-20-10)",
    it: "Tipo di apprendimento (70-20-10)",
    es: "Tipo de aprendizaje (70-20-10)",
    fr: "Type d'apprentissage (70-20-10)",
    de: "Lernart (70-20-10)",
  },
  durationHours: { en: "Duration (hours)", it: "Durata (ore)", es: "Duración (horas)", fr: "Durée (heures)", de: "Dauer (Stunden)" },
  cost: { en: "Cost", it: "Costo", es: "Coste", fr: "Coût", de: "Kosten" },
  level: { en: "Level", it: "Livello", es: "Nivel", fr: "Niveau", de: "Niveau" },
  skillsCovered: {
    en: "Skills covered (comma-separated)",
    it: "Competenze coperte (separate da virgola)",
    es: "Competencias cubiertas (separadas por coma)",
    fr: "Compétences couvertes (séparées par des virgules)",
    de: "Abgedeckte Fähigkeiten (kommagetrennt)",
  },
  certificationOffered: { en: "Certification", it: "Certificazione", es: "Certificación", fr: "Certification", de: "Zertifizierung" },
  url: { en: "Link", it: "Link", es: "Enlace", fr: "Lien", de: "Link" },
  // Export only (see STATUS_COLUMNS): the state of the item.
  active: { en: "Active", it: "Attivo", es: "Activo", fr: "Actif", de: "Aktiv" },
  validFrom: { en: "Valid from", it: "Valido dal", es: "Válido desde", fr: "Valide à partir du", de: "Gültig ab" },
  validTo: { en: "Valid until", it: "Valido fino al", es: "Válido hasta", fr: "Valide jusqu'au", de: "Gültig bis" },
  status: { en: "Status", it: "Stato", es: "Estado", fr: "Statut", de: "Status" },
};

/**
 * Columns written by the export after the data ones, to say whether the item is in use (see catalog-validity.ts).
 * They are not import fields: the import ignores them, and they are changed in Administration.
 */
const STATUS_COLUMNS = [
  { key: "active", width: 10 },
  { key: "validFrom", width: 14 },
  { key: "validTo", width: 14 },
  { key: "status", width: 16 },
] as const;

/** The state of an item as the cells of the export: Yes/No, the two days, and the status in words. */
function statusCells(row: Record<string, unknown>, locale: SupportedLocale): XlsxCell[] {
  const active = row.active !== false;
  const validFrom = typeof row.validFrom === "string" ? row.validFrom : null;
  const validTo = typeof row.validTo === "string" ? row.validTo : null;
  const t = translations[locale];
  const label = {
    in_use: t.validityInUse,
    inactive: t.validityInactive,
    scheduled: t.validityScheduled,
    expired: t.validityExpired,
  }[catalogStatus({ active, validFrom, validTo })];
  return [active ? YES_NO[locale][0] : YES_NO[locale][1], validFrom ?? "", validTo ?? "", label];
}

const LEVELS: { value: string; labels: Record<SupportedLocale, string>; aliases: string[] }[] = [
  { value: "Beginner", labels: { en: "Beginner", it: "Base", es: "Básico", fr: "Débutant", de: "Anfänger" }, aliases: ["principiante", "novice"] },
  { value: "Intermediate", labels: { en: "Intermediate", it: "Intermedio", es: "Intermedio", fr: "Intermédiaire", de: "Mittelstufe" }, aliases: [] },
  { value: "Advanced", labels: { en: "Advanced", it: "Avanzato", es: "Avanzado", fr: "Avancé", de: "Fortgeschritten" }, aliases: ["expert", "esperto"] },
];

const FRAMEWORKS: { value: string; labels: Record<SupportedLocale, string>; aliases: string[] }[] = [
  {
    value: "formal_10",
    labels: { en: "Formal (10%)", it: "Formale (10%)", es: "Formal (10%)", fr: "Formel (10%)", de: "Formell (10%)" },
    aliases: ["formal", "formale", "formel", "formell"],
  },
  {
    value: "social_20",
    labels: { en: "Social (20%)", it: "Sociale (20%)", es: "Social (20%)", fr: "Social (20%)", de: "Sozial (20%)" },
    aliases: ["social", "sociale", "sozial"],
  },
  {
    value: "experiential_70",
    labels: { en: "Experiential (70%)", it: "Esperienziale (70%)", es: "Experiencial (70%)", fr: "Expérientiel (70%)", de: "Erfahrungsbasiert (70%)" },
    aliases: ["experiential", "esperienziale", "experiencial", "experientiel", "erfahrungsbasiert", "erfahrung"],
  },
];

const YES_NO: Record<SupportedLocale, [string, string]> = {
  en: ["Yes", "No"],
  it: ["Sì", "No"],
  es: ["Sí", "No"],
  fr: ["Oui", "Non"],
  de: ["Ja", "Nein"],
};
const YES = ["yes", "y", "true", "1", "si", "oui", "ja", "x", "vero", "verdadero", "vrai", "wahr"];
const NO = ["no", "n", "false", "0", "non", "nein", "falso", "faux", "falsch"];

const SHEET_NAMES: Record<CatalogKind, Record<SupportedLocale, string>> = {
  competencies: { en: "Competencies", it: "Competenze", es: "Competencias", fr: "Compétences", de: "Kompetenzen" },
  courses: { en: "Courses", it: "Corsi", es: "Cursos", fr: "Formations", de: "Kurse" },
};
const INFO_SHEET: Record<SupportedLocale, string> = {
  en: "Instructions",
  it: "Istruzioni",
  es: "Instrucciones",
  fr: "Instructions",
  de: "Anleitung",
};
const ITEM_NAME: Record<CatalogKind, Record<SupportedLocale, string>> = {
  competencies: { en: "competency", it: "competenza", es: "competencia", fr: "compétence", de: "Kompetenz" },
  courses: { en: "course", it: "corso", es: "curso", fr: "formation", de: "Kurs" },
};

interface InfoTexts {
  title: string;
  fill: string; // {item}
  noDelete: string;
  key: string; // {key}
  required: string; // {required}
  blanks: string;
  absentColumn: string;
  numbers: string;
  limits: string; // {rows}
  values: string; // {column}: {values}
  status: string; // {columns}
}
const INFO: Record<SupportedLocale, InfoTexts> = {
  en: {
    title: "How to use this file",
    fill: "Write one {item} per row, from the second row down. Keep the column titles in the first row (their order does not matter).",
    noDelete: "Importing never deletes anything: items that are not in the file stay as they are.",
    key: "An item is recognised by {key}: if it already exists it is updated, otherwise it is created.",
    required: "Required columns: {required}.",
    blanks:
      "An empty cell in a free-text column clears the value. In the other columns an empty cell keeps the current value (a new item gets the default).",
    absentColumn: "A column you remove from the file is left untouched.",
    numbers: "Numbers are whole numbers (decimals are rounded). A link must start with http:// or https://.",
    limits: "Up to {rows} rows and 2 MB per file.",
    values: "{column}: {values}",
    status:
      "The last columns ({columns}) tell whether the item is in use: they are for information, are ignored when importing and are changed in Administration.",
  },
  it: {
    title: "Come usare questo file",
    fill: "Scrivi un{item_a} {item} per riga, dalla seconda riga in giù. Lascia i titoli delle colonne nella prima riga (l'ordine non conta).",
    noDelete: "L'importazione non elimina mai nulla: gli elementi che non sono nel file restano come sono.",
    key: "Un elemento è riconosciuto da {key}: se esiste già viene aggiornato, altrimenti viene creato.",
    required: "Colonne obbligatorie: {required}.",
    blanks:
      "Una cella vuota in una colonna di testo libero cancella il valore. Nelle altre colonne una cella vuota mantiene il valore attuale (un elemento nuovo riceve quello predefinito).",
    absentColumn: "Una colonna che togli dal file non viene toccata.",
    numbers: "I numeri sono interi (i decimali vengono arrotondati). Il link deve iniziare con http:// o https://.",
    limits: "Al massimo {rows} righe e 2 MB per file.",
    values: "{column}: {values}",
    status:
      "Le ultime colonne ({columns}) dicono se l'elemento è in uso: sono solo informative, vengono ignorate dall'importazione e si cambiano in Amministrazione.",
  },
  es: {
    title: "Cómo usar este archivo",
    fill: "Escribe un{item_a} {item} por fila, desde la segunda fila. Conserva los títulos de columna de la primera fila (el orden no importa).",
    noDelete: "La importación nunca elimina nada: los elementos que no están en el archivo se quedan como están.",
    key: "Un elemento se reconoce por {key}: si ya existe se actualiza; si no, se crea.",
    required: "Columnas obligatorias: {required}.",
    blanks:
      "Una celda vacía en una columna de texto libre borra el valor. En las demás columnas una celda vacía mantiene el valor actual (un elemento nuevo recibe el predeterminado).",
    absentColumn: "Una columna que quites del archivo no se toca.",
    numbers: "Los números son enteros (los decimales se redondean). El enlace debe empezar por http:// o https://.",
    limits: "Hasta {rows} filas y 2 MB por archivo.",
    values: "{column}: {values}",
    status:
      "Las últimas columnas ({columns}) indican si el elemento está en uso: son solo informativas, la importación las ignora y se cambian en Administración.",
  },
  fr: {
    title: "Comment utiliser ce fichier",
    fill: "Écrivez un{item_a} {item} par ligne, à partir de la deuxième ligne. Gardez les titres de colonnes de la première ligne (l'ordre n'a pas d'importance).",
    noDelete: "L'importation ne supprime jamais rien : les éléments absents du fichier restent tels quels.",
    key: "Un élément est reconnu par {key} : s'il existe déjà il est mis à jour, sinon il est créé.",
    required: "Colonnes obligatoires : {required}.",
    blanks:
      "Une cellule vide dans une colonne de texte libre efface la valeur. Dans les autres colonnes, une cellule vide conserve la valeur actuelle (un nouvel élément reçoit la valeur par défaut).",
    absentColumn: "Une colonne retirée du fichier n'est pas modifiée.",
    numbers: "Les nombres sont des entiers (les décimales sont arrondies). Un lien doit commencer par http:// ou https://.",
    limits: "Jusqu'à {rows} lignes et 2 Mo par fichier.",
    values: "{column} : {values}",
    status:
      "Les dernières colonnes ({columns}) indiquent si l'élément est en service : elles sont informatives, ignorées à l'importation et modifiées dans Administration.",
  },
  de: {
    title: "So verwenden Sie diese Datei",
    fill: "Schreiben Sie {item_a} {item} pro Zeile, ab der zweiten Zeile. Behalten Sie die Spaltentitel in der ersten Zeile (die Reihenfolge ist egal).",
    noDelete: "Der Import löscht nie etwas: Einträge, die nicht in der Datei stehen, bleiben unverändert.",
    key: "Ein Eintrag wird anhand von {key} erkannt: Existiert er schon, wird er aktualisiert, sonst neu angelegt.",
    required: "Pflichtspalten: {required}.",
    blanks:
      "Eine leere Zelle in einer Freitextspalte löscht den Wert. In den anderen Spalten behält eine leere Zelle den aktuellen Wert (ein neuer Eintrag erhält den Standardwert).",
    absentColumn: "Eine Spalte, die Sie aus der Datei entfernen, bleibt unverändert.",
    numbers: "Zahlen sind ganze Zahlen (Dezimalstellen werden gerundet). Ein Link muss mit http:// oder https:// beginnen.",
    limits: "Bis zu {rows} Zeilen und 2 MB pro Datei.",
    values: "{column}: {values}",
    status:
      "Die letzten Spalten ({columns}) zeigen, ob der Eintrag in Verwendung ist: Sie dienen nur der Information, der Import ignoriert sie, und geändert werden sie in der Administration.",
  },
};
// "uno/una" and friends: the article differs per item and language, kept out of the generic sentence.
const ARTICLE: Record<CatalogKind, Record<SupportedLocale, string>> = {
  competencies: { en: "", it: "a", es: "a", fr: "e", de: "eine" },
  courses: { en: "", it: "", es: "", fr: "e", de: "einen" },
};

// ---------------------------------------------------------------------------------------------------------------
// Normalisation helpers

/** "Formale (10%)" -> "formale10": accents, case, spaces and punctuation do not matter when matching. */
export function norm(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

const matchText = (value: unknown) => String(value ?? "").normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase();

const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g;

function cellText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? "" : value.toISOString().slice(0, 10);
  if (typeof value === "boolean") return value ? "true" : "false";
  return String(value).replace(CONTROL, "").replace(/\r\n?/g, "\n").trim();
}

function optionMap(options: { value: string; labels: Record<SupportedLocale, string>; aliases: string[] }[]) {
  const map = new Map<string, string>();
  for (const o of options) {
    map.set(norm(o.value), o.value);
    for (const l of LOCALES) {
      const n = norm(o.labels[l]);
      map.set(n, o.value);
      map.set(n.replace(/\d+$/, ""), o.value); // "Formale (10%)" -> "formale"
    }
    for (const a of o.aliases) map.set(norm(a), o.value);
  }
  return map;
}
const LEVEL_MAP = optionMap(LEVELS);
const FRAMEWORK_MAP = optionMap(FRAMEWORKS);

const columnAliases = (kind: CatalogKind) => {
  const map = new Map<string, string>();
  for (const spec of SPECS[kind]) {
    map.set(norm(spec.key), spec.key);
    for (const l of LOCALES) map.set(norm(HEADERS[spec.key][l]), spec.key);
  }
  // short forms people type
  if (kind === "courses") {
    map.set("hours", "durationHours");
    map.set("ore", "durationHours");
    map.set("skills", "skillsCovered");
    map.set("learningtype", "frameworkCategory");
  } else {
    map.set("levelguidelines", "benchmarks");
  }
  return map;
};

/**
 * The title of a column in the given language (the key itself when unknown).
 */
export const headerLabel = (key: string, locale: SupportedLocale) => HEADERS[key]?.[locale] ?? key;
/**
 * The field keys of a catalog, in column order.
 */
export const catalogFields = (kind: CatalogKind) => SPECS[kind].map((s) => s.key);

// ---------------------------------------------------------------------------------------------------------------
// Reading

/**
 * A cell value once read: text, number or boolean.
 */
export type ImportValue = string | number | boolean;

/**
 * A row of the file that passed the checks.
 */
export interface ParsedRow {
  row: number;
  /** Only the fields to write: those whose column is in the file and that have a value to apply. */
  data: Record<string, ImportValue>;
}

/**
 * The result of parseCatalogSheet: valid rows, the problems and the columns found.
 */
export interface ParsedSheet {
  rows: ParsedRow[];
  errors: ImportIssue[];
  /** Keys of the columns found in the file. */
  columns: string[];
}

function parseField(spec: FieldSpec, raw: unknown, column: string, row: number, errors: ImportIssue[]): ImportValue | undefined {
  const text = cellText(raw);
  const fail = (code: ImportErrorCode, detail?: string): undefined => {
    errors.push({ row, column, code, detail });
    return undefined;
  };

  if (text === "") {
    if (spec.required) return fail("required");
    if (spec.blankKeeps) return undefined; // default for a new item, unchanged for an existing one
    return ""; // a free-text column left empty clears the value
  }

  switch (spec.kind) {
    case "text":
    case "longtext":
    case "url": {
      if (text.length > (spec.max ?? 5000)) return fail("too_long", String(spec.max));
      if (spec.kind === "url") {
        let ok = false;
        try {
          const u = new URL(text);
          ok = u.protocol === "http:" || u.protocol === "https:";
        } catch {
          ok = false;
        }
        if (!ok) return fail("invalid_url");
      }
      return text;
    }
    case "int": {
      const n = typeof raw === "number" ? raw : /^\d+([.,]\d+)?$/.test(text) ? Number(text.replace(",", ".")) : NaN;
      if (!Number.isFinite(n) || n < 0 || n > MAX_INT) return fail("invalid_number");
      return Math.round(n);
    }
    case "level": {
      const v = LEVEL_MAP.get(norm(text));
      return v ?? fail("invalid_option", LEVELS.map((l) => l.value).join(", "));
    }
    case "framework": {
      const n = norm(text);
      const v = FRAMEWORK_MAP.get(n) ?? FRAMEWORK_MAP.get(n.replace(/\d+$/, ""));
      return v ?? fail("invalid_option", FRAMEWORKS.map((f) => f.value).join(", "));
    }
    case "bool": {
      const n = norm(text);
      if (YES.includes(n)) return true;
      if (NO.includes(n)) return false;
      return fail("invalid_option", "yes, no");
    }
  }
}

/**
 * Turns the cells of the first sheet (row 1 = titles) into rows to apply. Unknown columns are ignored; rows that
 * are entirely empty are skipped; every problem is reported with its spreadsheet row, nothing stops at the first.
 */
export function parseCatalogSheet(kind: CatalogKind, cells: unknown[][]): ParsedSheet {
  const errors: ImportIssue[] = [];
  const specs = SPECS[kind];
  const aliases = columnAliases(kind);

  const headerCells = cells[0] ?? [];
  const columnOf = new Map<string, { index: number; title: string }>();
  headerCells.forEach((cell, index) => {
    const title = cellText(cell);
    const key = title ? aliases.get(norm(title)) : undefined;
    if (key && !columnOf.has(key)) columnOf.set(key, { index, title });
  });

  for (const spec of specs.filter((s) => s.required)) {
    if (!columnOf.has(spec.key)) errors.push({ row: 1, column: HEADERS[spec.key].en, code: "missing_column" });
  }
  if (errors.length > 0) return { rows: [], errors, columns: [...columnOf.keys()] };

  const dataRows: { row: number; cells: unknown[] }[] = [];
  for (let i = 1; i < cells.length; i++) {
    const rowCells = cells[i] ?? [];
    if (rowCells.every((c) => cellText(c) === "")) continue;
    dataRows.push({ row: i + 1, cells: rowCells });
  }
  if (dataRows.length === 0) return { rows: [], errors: [{ row: 0, code: "no_rows" }], columns: [...columnOf.keys()] };
  if (dataRows.length > MAX_IMPORT_ROWS) {
    return { rows: [], errors: [{ row: 0, code: "too_many_rows", detail: String(MAX_IMPORT_ROWS) }], columns: [...columnOf.keys()] };
  }

  const rows: ParsedRow[] = [];
  for (const { row, cells: rowCells } of dataRows) {
    const data: Record<string, ImportValue> = {};
    for (const spec of specs) {
      const col = columnOf.get(spec.key);
      if (!col) continue;
      const value = parseField(spec, rowCells[col.index], col.title, row, errors);
      if (value !== undefined) data[spec.key] = value;
    }
    rows.push({ row, data });
  }
  return { rows, errors, columns: [...columnOf.keys()] };
}

// ---------------------------------------------------------------------------------------------------------------
// Planning

/**
 * What an import will do with one row: create the item, update it (only the changed fields) or leave it unchanged.
 */
export interface ImportItem {
  row: number;
  action: "create" | "update" | "unchanged";
  /** Existing id (update and unchanged). */
  id?: number;
  /** What the person recognises it by: the name, or "title — provider". */
  label: string;
  /** To insert (the whole row with defaults) or to update (only the fields that change). */
  data: Record<string, ImportValue>;
}

/**
 * The result of planCatalogImport: the item actions, the problems and the totals. Nothing is deleted.
 */
export interface ImportPlan {
  items: ImportItem[];
  errors: ImportIssue[];
  summary: { create: number; update: number; unchanged: number; total: number };
}

const keyOf = (kind: CatalogKind, record: Record<string, unknown>) => KEY_FIELDS[kind].map((f) => matchText(record[f])).join("\u0000");
const labelOf = (kind: CatalogKind, record: Record<string, unknown>) => KEY_FIELDS[kind].map((f) => String(record[f] ?? "").trim()).join(" — ");

const sameValue = (a: unknown, b: ImportValue) => {
  if (typeof b === "number") return Number(a) === b;
  if (typeof b === "boolean") return Boolean(a) === b;
  return String(a ?? "") === b;
};

/** Compares the parsed rows with the items already in the database. `existing` rows carry their `id`. */
export function planCatalogImport(kind: CatalogKind, parsed: ParsedSheet, existing: Record<string, unknown>[]): ImportPlan {
  const errors = [...parsed.errors];
  const byKey = new Map<string, Record<string, unknown>[]>();
  for (const e of existing) {
    const k = keyOf(kind, e);
    byKey.set(k, [...(byKey.get(k) ?? []), e]);
  }

  const items: ImportItem[] = [];
  const seen = new Map<string, number>();
  const required = SPECS[kind].filter((s) => s.required);

  for (const { row, data } of parsed.rows) {
    // Rows that already have a problem are not planned (the whole import is refused anyway).
    if (errors.some((e) => e.row === row)) continue;

    const key = keyOf(kind, data);
    const firstRow = seen.get(key);
    if (firstRow !== undefined) {
      errors.push({ row, column: HEADERS[KEY_FIELDS[kind][0]].en, code: "duplicate_in_file", detail: String(firstRow) });
      continue;
    }
    seen.set(key, row);

    const matches = byKey.get(key) ?? [];
    if (matches.length > 1) {
      errors.push({ row, column: HEADERS[KEY_FIELDS[kind][0]].en, code: "ambiguous_match", detail: String(matches.length) });
      continue;
    }

    if (matches.length === 0) {
      const full = { ...DEFAULTS[kind], ...data };
      const missing = required.find((s) => full[s.key] === undefined || full[s.key] === "");
      if (missing) {
        errors.push({ row, column: HEADERS[missing.key].en, code: "required" });
        continue;
      }
      items.push({ row, action: "create", label: labelOf(kind, full), data: full });
      continue;
    }

    const current = matches[0];
    const changes: Record<string, ImportValue> = {};
    for (const [field, value] of Object.entries(data)) {
      // The key fields are what matched the item (ignoring case and spacing): they never change an existing one.
      if (KEY_FIELDS[kind].includes(field)) continue;
      if (!sameValue(current[field], value)) changes[field] = value;
    }
    items.push({
      row,
      action: Object.keys(changes).length > 0 ? "update" : "unchanged",
      id: Number(current.id),
      label: labelOf(kind, current),
      data: changes,
    });
  }

  const count = (a: ImportItem["action"]) => items.filter((i) => i.action === a).length;
  return {
    items,
    errors: errors.sort((a, b) => a.row - b.row),
    summary: { create: count("create"), update: count("update"), unchanged: count("unchanged"), total: parsed.rows.length },
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Writing

const fill = (text: string, values: Record<string, string>) => text.replace(/\{(\w+)\}/g, (_, k) => values[k] ?? "");

function columnsFor(kind: CatalogKind, locale: SupportedLocale, withStatus = false): XlsxColumn[] {
  const data = SPECS[kind].map((spec) => {
    const column: XlsxColumn = { header: HEADERS[spec.key][locale], width: spec.width };
    if (spec.kind === "level") column.list = LEVELS.map((l) => l.labels[locale]);
    if (spec.kind === "framework") column.list = FRAMEWORKS.map((f) => f.labels[locale]);
    if (spec.kind === "bool") column.list = [...YES_NO[locale]];
    return column;
  });
  if (!withStatus) return data;
  return [...data, ...STATUS_COLUMNS.map((c) => ({ header: HEADERS[c.key][locale], width: c.width }))];
}

function displayValue(spec: FieldSpec, value: unknown, locale: SupportedLocale): XlsxCell {
  if (value === null || value === undefined) return "";
  switch (spec.kind) {
    case "level":
      return LEVELS.find((l) => l.value === value)?.labels[locale] ?? String(value);
    case "framework":
      return FRAMEWORKS.find((f) => f.value === value)?.labels[locale] ?? String(value);
    case "bool":
      return value ? YES_NO[locale][0] : YES_NO[locale][1];
    case "int":
      return Number(value);
    default:
      return String(value);
  }
}

function instructions(kind: CatalogKind, locale: SupportedLocale, withStatus: boolean): XlsxCell[][] {
  const t = INFO[locale];
  const specs = SPECS[kind];
  const item = ITEM_NAME[kind][locale];
  const requiredNames = specs.filter((s) => s.required).map((s) => HEADERS[s.key][locale]).join(", ");
  const keyNames = KEY_FIELDS[kind].map((k) => HEADERS[k][locale]).join(" + ");
  const lines: string[] = [
    t.title,
    "",
    fill(t.fill, { item, item_a: ARTICLE[kind][locale] }),
    t.noDelete,
    fill(t.key, { key: keyNames }),
    fill(t.required, { required: requiredNames }),
    t.blanks,
    t.absentColumn,
    t.numbers,
    fill(t.limits, { rows: String(MAX_IMPORT_ROWS) }),
  ];
  for (const spec of specs) {
    const list = columnsFor(kind, locale)[specs.indexOf(spec)].list;
    if (list) lines.push(fill(t.values, { column: HEADERS[spec.key][locale], values: list.join(" / ") }));
  }
  if (withStatus) lines.push(fill(t.status, { columns: STATUS_COLUMNS.map((c) => HEADERS[c.key][locale]).join(", ") }));
  return lines.map((l) => [l]);
}

/**
 * The workbook for a catalog: the data sheet (first) and the instructions. `rows` are the items to export;
 * leave it empty for the blank template (the title row only, so nothing can be imported by mistake). With
 * `withStatus` the sheet ends with the columns that say whether each item is in use (the export has them, the
 * template does not).
 */
export function buildCatalogWorkbook(
  kind: CatalogKind,
  locale: SupportedLocale,
  rows: Record<string, unknown>[] = [],
  withStatus = false
): Uint8Array {
  const specs = SPECS[kind];
  return buildXlsx([
    {
      name: SHEET_NAMES[kind][locale],
      columns: columnsFor(kind, locale, withStatus),
      rows: rows.map((r) => [...specs.map((s) => displayValue(s, r[s.key], locale)), ...(withStatus ? statusCells(r, locale) : [])]),
    },
    { name: INFO_SHEET[locale], header: false, columns: [{ header: "", width: 110 }], rows: instructions(kind, locale, withStatus) },
  ]);
}

/**
 * Type guard: the value is one of the five languages of the app.
 */
export function isSupportedLocale(value: string | null | undefined): value is SupportedLocale {
  return !!value && (LOCALES as string[]).includes(value);
}

/**
 * File name of an export: the catalog name in the language, a dash and the day (YYYY-MM-DD).
 */
export function exportFilename(kind: CatalogKind, locale: SupportedLocale, date = new Date()): string {
  const base = norm(SHEET_NAMES[kind][locale]);
  return `${base}-${date.toISOString().slice(0, 10)}.xlsx`;
}
