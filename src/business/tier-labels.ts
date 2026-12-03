import {
  LABEL_KEYS,
  LABEL_PRESETS,
  LABEL_PRESET_NAMES,
  LabelPresetName,
  MAX_LABEL_LENGTH,
  PLATFORM_DEFAULT_PRESET,
  TIERS,
  TierLabel,
  TierLabels,
} from "src/constants/tier-labels";

/**
 * What a labels update may change (the request validators have checked the shape): a key that is absent is left as it is;
 * `null` clears a preset or the own labels.
 */
export interface LabelChanges {
  labelPreset?: string | null;
  labels?: Partial<Record<(typeof TIERS)[number], TierLabel>> | null;
  hideSingleItemTiers?: boolean;
}

/** What a school record carries beside its stored `brandingconfig`: the labels as a client shows them. */
export interface ResolvedLabels {
  labelsresolved: TierLabels;
  hideSingleItemTiers: boolean;
}

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const ownText = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim().length > 0 && value.length <= MAX_LABEL_LENGTH ? value.trim() : undefined;

/**
 * One tier's label as stored: both English forms are required, the Khmer text is kept when it is text. Anything else
 * (a stored value from before the rules, or hand-edited) is ignored, so the tier falls back to its preset.
 */
export const ownLabelOf = (stored: unknown): TierLabel | undefined => {
  if (!isPlainObject(stored) || !isPlainObject(stored.en)) {
    return undefined;
  }
  const one = ownText(stored.en.one);
  const other = ownText(stored.en.other);
  if (one === undefined || other === undefined) {
    return undefined;
  }
  const km = ownText(stored.km);
  return km === undefined ? { en: { one, other } } : { en: { one, other }, km };
};

const copyOf = (label: TierLabel): TierLabel => (label.km === undefined ? { en: { ...label.en } } : { en: { ...label.en }, km: label.km });

/** The preset a stored `brandingconfig` names, or the platform default's name. */
export const presetNameOf = (brandingconfig: unknown): LabelPresetName => {
  const stored = isPlainObject(brandingconfig) ? brandingconfig.labelPreset : undefined;
  return (LABEL_PRESET_NAMES as readonly unknown[]).includes(stored) ? (stored as LabelPresetName) : PLATFORM_DEFAULT_PRESET;
};

/**
 * The four labels a client shows for a school, from its stored `brandingconfig` (null, or any shape): per tier, the
 * platform default, overridden by the school's preset, overridden by the school's own label. Always all four tiers.
 */
export const resolveTierLabels = (brandingconfig: unknown): ResolvedLabels => {
  const config = isPlainObject(brandingconfig) ? brandingconfig : {};
  const preset = LABEL_PRESETS[presetNameOf(config)];
  const own = isPlainObject(config.labels) ? config.labels : {};
  const labelsresolved = {} as TierLabels;
  for (const tier of TIERS) {
    labelsresolved[tier] = copyOf(ownLabelOf(own[tier]) ?? preset[tier] ?? LABEL_PRESETS[PLATFORM_DEFAULT_PRESET][tier]);
  }
  return { labelsresolved, hideSingleItemTiers: config.hideSingleItemTiers === true };
};

/** A school row (or its JSON) with the resolved labels beside it. Every field the row had is kept as it was. */
export const withResolvedLabels = <T extends { brandingconfig?: unknown }>(school: T): T & ResolvedLabels => ({
  ...school,
  ...resolveTierLabels(school.brandingconfig),
});


/**
 * The `brandingconfig` after a labels update: the three label keys (`labelPreset`, `labels`, `hideSingleItemTiers`) set as
 * the changes say, and every other key (logo, display name) as it was. The labels sent replace the own labels AS A SET and
 * each tier WHOLE (deliberate: the admin sends the full set). What is returned is built from the named keys only, never
 * from the request object. With no key left it is null, not an empty object.
 */
export const applyLabelChanges = (stored: unknown, changes: LabelChanges): Record<string, unknown> | null => {
  const next: Record<string, unknown> = isPlainObject(stored) ? Object.fromEntries(Object.entries(stored)) : {};
  if (changes.labelPreset === null) {
    delete next.labelPreset;
  } else if (typeof changes.labelPreset === "string") {
    next.labelPreset = changes.labelPreset;
  }
  if (changes.labels === null) {
    delete next.labels;
  } else if (changes.labels !== undefined) {
    const own: Record<string, TierLabel> = {};
    for (const tier of TIERS) {
      const label = changes.labels[tier];
      if (label !== undefined) {
        const one = label.en.one.trim();
        const other = label.en.other.trim();
        own[tier] = label.km === undefined ? { en: { one, other } } : { en: { one, other }, km: label.km.trim() };
      }
    }
    next.labels = own;
  }
  if (typeof changes.hideSingleItemTiers === "boolean") {
    // only `true` is stored: "off" is the same as absent
    if (changes.hideSingleItemTiers) {
      next.hideSingleItemTiers = true;
    } else {
      delete next.hideSingleItemTiers;
    }
  }
  if (typeof next.labels === "object" && next.labels !== null && Object.keys(next.labels).length === 0) {
    delete next.labels;
  }
  return Object.keys(next).length === 0 ? null : next;
};

/**
 * A stored `brandingconfig` as it may go outward to the student API: the three label keys are removed (the learner
 * apps do not read them, and the student API's contract for an organisation's branding allows only logo, display name
 * and tile colour). Every other key is kept as it was. A config that held nothing but label keys becomes null. The
 * stored value is not changed.
 */
export const withoutLabelKeys = (brandingconfig: object | null | undefined): object | null => {
  if (!isPlainObject(brandingconfig)) {
    return brandingconfig ?? null;
  }
  const labelKeys: readonly string[] = LABEL_KEYS;
  const kept = Object.entries(brandingconfig).filter(([key]) => !labelKeys.includes(key));
  if (kept.length === Object.keys(brandingconfig).length) {
    return brandingconfig;
  }
  return kept.length === 0 ? null : Object.fromEntries(kept);
};
