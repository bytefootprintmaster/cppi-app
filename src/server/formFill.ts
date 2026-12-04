/**
 * Municipal form auto-fill.
 *
 * A town publishes its permit, zoning and compliance forms as PDFs. Most are
 * AcroForm documents — real fields with names — so the project's knowledge-base
 * facts can be written straight into them with pdf-lib, deterministically and
 * without inventing anything a by-law officer might act on. Everything that
 * cannot be matched with confidence is left blank and reported back, so a person
 * always confirms the draft before it is filed.
 *
 * A flat (scanned or flattened) form has no fields to write to; those cannot be
 * filled this way and are reported as such rather than guessed at.
 */

import {
  PDFButton,
  PDFCheckBox,
  PDFDocument,
  PDFDropdown,
  PDFOptionList,
  PDFRadioGroup,
  PDFSignature,
  PDFTextField
} from 'pdf-lib'

export type FieldKind = 'text' | 'checkbox' | 'choice' | 'signature' | 'button' | 'unknown'

export interface FormFieldInfo {
  name: string
  kind: FieldKind
  /** For choice fields, the options that may be selected. */
  options?: string[]
  /** A value already present in the form, so it is never overwritten. */
  value?: string
}

export interface FormAnalysis {
  pageCount: number
  fields: FormFieldInfo[]
  /** True when the PDF carries no fillable fields (a scanned or flattened form). */
  flat: boolean
}

/** The canonical knowledge-base keys a form field can be matched to. */
export type OntologyKey =
  | 'owner'
  | 'rollNumber'
  | 'legalDescription'
  | 'zoning'
  | 'scopeMetrics'
  | 'address'
  | 'city'
  | 'region'
  | 'postalCode'
  | 'country'
  | 'projectName'
  | 'projectCode'

export interface FieldAssignment {
  /** The form field this was written to. */
  name: string
  /** The knowledge-base key the value came from. */
  key: OntologyKey
  value: string
}

/* --------------------------------- reading --------------------------------- */

function safeText(value: string | undefined): string | undefined {
  const trimmed = (value ?? '').trim()
  return trimmed || undefined
}

/**
 * Read a PDF's fillable fields. Loading never throws on a well-formed PDF; a
 * corrupt or encrypted file surfaces to the caller as a handled error.
 */
export async function analyzeForm(bytes: Uint8Array): Promise<FormAnalysis> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false })
  const fields = doc.getForm().getFields()
  const infos: FormFieldInfo[] = fields.map((field) => {
    const name = field.getName()
    if (field instanceof PDFTextField) return { name, kind: 'text', value: safeText(field.getText()) }
    if (field instanceof PDFCheckBox) return { name, kind: 'checkbox', value: field.isChecked() ? 'on' : undefined }
    if (field instanceof PDFDropdown) return { name, kind: 'choice', options: field.getOptions(), value: field.getSelected()[0] }
    if (field instanceof PDFOptionList) return { name, kind: 'choice', options: field.getOptions(), value: field.getSelected()[0] }
    if (field instanceof PDFRadioGroup) return { name, kind: 'choice', options: field.getOptions(), value: field.getSelected() }
    if (field instanceof PDFSignature) return { name, kind: 'signature' }
    if (field instanceof PDFButton) return { name, kind: 'button' }
    return { name, kind: 'unknown' }
  })
  return { pageCount: doc.getPageCount(), fields: infos, flat: infos.length === 0 }
}

/* --------------------------------- mapping --------------------------------- */

/** Lowercased, punctuation stripped — the form a field's own wording is compared in. */
function normalize(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

/**
 * Fields that ask for something the knowledge base does not hold, or that a
 * person must fill deliberately (a date, a signature, a fee). Matching one of
 * these by a substring like "owner" would be a wrong answer, so they are skipped
 * outright rather than risk it.
 */
const NEVER = /\b(phone|telephone|tel|mobile|cell|email|e-?mail|fax|signature|signed|date|day|month|year|time|fee|amount|total|cheque|check no|receipt|password)\b/

/**
 * The wording each key is recognised by. Ordered most specific first, and tested
 * against a field's whole normalised name. The patterns are deliberately narrow:
 * "owner" matches an owner *name* field, not "owner phone".
 */
const KEY_PATTERNS: Array<{ key: OntologyKey; patterns: RegExp[] }> = [
  { key: 'rollNumber', patterns: [/\brolls?\b.*\bno\b/, /\broll\b/, /\barn\b/, /assessment roll/, /\broll number\b/] },
  { key: 'legalDescription', patterns: [/legal description/, /legal desc/, /\blegal\b.*\bdesc/, /description of land/, /\bparcel\b/] },
  { key: 'postalCode', patterns: [/postal code/, /postal/, /post code/, /postcode/, /\bzip\b/] },
  { key: 'zoning', patterns: [/\bzoning\b/, /\bzone\b/, /zoning designation/, /land use designation/] },
  { key: 'owner', patterns: [/\bowner\b.*\bname\b/, /\bname\b.*\bowner\b/, /^owner$/, /registered owner/, /property owner/, /\bowner\b/] },
  { key: 'address', patterns: [/\baddress\b/, /street address/, /location of (the )?(property|work|site)/, /property location/, /site address/] },
  { key: 'city', patterns: [/\bcity\b/, /\btown\b/, /\bmunicipalit/, /\btownship\b/] },
  { key: 'region', patterns: [/\bregion\b/, /\bcounty\b/, /\bprovince\b/, /\bstate\b/] },
  { key: 'scopeMetrics', patterns: [/scope/, /floor area/, /gross floor/, /\bstoreys?\b/, /\bstories\b/, /\bunits?\b/, /square (feet|metres|meters)/, /\bbuilding area\b/] },
  { key: 'projectName', patterns: [/project name/, /\bproject\b.*\bname\b/, /development name/, /application name/, /\bproject\b/] },
  { key: 'projectCode', patterns: [/project (code|no|number)/] },
  { key: 'country', patterns: [/\bcountry\b/] }
]

/** Whether a choice field offers an option equal to the value (case-insensitive). */
function optionMatches(options: string[] | undefined, value: string): boolean {
  const needle = value.trim().toLowerCase()
  return (options ?? []).some((option) => option.trim().toLowerCase() === needle)
}

/**
 * Draft the assignment of knowledge-base values to form fields. Conservative by
 * construction: a field already holding a value is left alone, a field that
 * looks like a date/phone/signature is skipped, and a choice field is only used
 * when the value is one of its own options. Whatever is not matched stays blank
 * for a person to complete.
 */
export function autoMap(fields: FormFieldInfo[], ontology: Partial<Record<OntologyKey, string>>): FieldAssignment[] {
  const out: FieldAssignment[] = []
  for (const field of fields) {
    if (field.kind !== 'text' && field.kind !== 'choice') continue
    if (field.value) continue
    const name = normalize(field.name)
    if (!name || NEVER.test(name)) continue

    for (const { key, patterns } of KEY_PATTERNS) {
      const value = (ontology[key] ?? '').trim()
      if (!value) continue
      if (!patterns.some((pattern) => pattern.test(name))) continue
      if (field.kind === 'choice' && !optionMatches(field.options, value)) continue
      out.push({ name: field.name, key, value })
      break
    }
  }
  return out
}

/* --------------------------------- filling --------------------------------- */

export interface FillOutcome {
  bytes: Uint8Array
  /** Fields that were written. */
  filled: FieldAssignment[]
  /** Fields that could not be written, with the reason. */
  skipped: FieldAssignment[]
}

/**
 * Write the assignments into the form and return the new PDF bytes. The result
 * is left as a fillable PDF rather than flattened, so the person can still amend
 * it in a reader before filing.
 */
export async function fillFormBytes(bytes: Uint8Array, assignments: FieldAssignment[]): Promise<FillOutcome> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false })
  const form = doc.getForm()
  const byName = new Map(form.getFields().map((field) => [field.getName(), field]))

  const filled: FieldAssignment[] = []
  const skipped: FieldAssignment[] = []
  for (const assignment of assignments) {
    const field = byName.get(assignment.name)
    const value = assignment.value.trim()
    if (!field || !value) {
      skipped.push(assignment)
      continue
    }
    try {
      if (field instanceof PDFTextField) field.setText(value)
      else if (field instanceof PDFDropdown) field.select(value)
      else if (field instanceof PDFOptionList) field.select(value)
      else if (field instanceof PDFRadioGroup) field.select(value)
      else {
        skipped.push(assignment)
        continue
      }
      filled.push(assignment)
    } catch {
      // A select/text that the field rejected: report it rather than fail the fill.
      skipped.push(assignment)
    }
  }

  // Generate appearance streams so the values render in readers that do not
  // build them on the fly. Best-effort: an exotic field can throw and the stored
  // value still stands.
  try {
    form.updateFieldAppearances()
  } catch {
    /* values are still written to the fields */
  }

  const out = await doc.save({ updateFieldAppearances: false })
  return { bytes: out, filled, skipped }
}
