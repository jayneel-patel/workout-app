/**
 * Split an exercise spelling into one movement + filterable setup attributes.
 *
 * Technique-distinct movements stay separate exercises (Hammer Curl ≠ Curl).
 * Equipment / angle / attachment stay on variants for filtering & graphs.
 *
 * Example: "MAG Wide Lat Pulldown" → Lat Pulldown + Cable · MAG Wide
 *          "Incline Dumbbell Curl" → Curl + Incline · Dumbbell
 *          "Cable Hammer Curl" → Hammer Curl + Cable
 *          "EZ Preacher Curl" → Preacher Curl + EZ Bar
 */
import { normalizeAlias } from "../import/normalize";

export type Implement =
  | "barbell"
  | "dumbbell"
  | "smith"
  | "cable"
  | "machine"
  | "plate_loaded"
  | "ez_bar"
  | "bodyweight"
  | "unknown";

export type Angle = "flat" | "incline" | "decline";
export type Stance = "seated" | "standing" | "lying";

export interface SetupAttributes {
  implement: Implement;
  angle: Angle | null;
  attachment: string | null;
  stance: Stance | null;
  grip: string | null;
  unilateral: boolean;
  station: string | null;
}

export interface DecomposedExercise extends SetupAttributes {
  baseName: string;
  /** Display label for the variant row */
  variantLabel: string;
  /** Like-for-like key within the base exercise */
  comparabilityGroup: string;
}

/** Order matters: more specific patterns before generic ones. */
const BASE_ALIASES: { re: RegExp; base: string }[] = [
  {
    re: /\b(tricep\s*pushdowns?|triceps?\s*pushdowns?|tricep\s*pulldowns?|triceps?\s*pulldowns?|pushdowns?)\b/,
    base: "Tricep Pushdown",
  },
  { re: /\b(lat\s*pulldown|lat\s*pull\s*down|front\s*pulldown)\b/, base: "Lat Pulldown" },
  // Upright row is a Row setup (attachment Upright), not a separate movement
  {
    re: /\b(upright\s*rows?|chest\s*supported\s*rows?|iso\s*lateral\s*rows?|seated\s*lower\s*rows?|lower\s*rows?|low\s*rows?|cable\s*rows?|seated\s*rows?|barbell\s*rows?|rows?)\b/,
    base: "Row",
  },
  { re: /\b(bench\s*press|chest\s*press|bench)\b/, base: "Bench Press" },
  { re: /\b(shoulder\s*press|overhead\s*press)\b/, base: "Shoulder Press" },
  { re: /\b(lateral\s*raises?|side\s*raises?)\b/, base: "Lateral Raise" },
  { re: /\b(front\s*raises?)\b/, base: "Front Raise" },
  { re: /\b(rear\s*delt\s*flys?|rear\s*delts?)\b/, base: "Rear Delt Fly" },
  { re: /\b(high\s*to\s*low\s*flys?|high\s*low\s*flys?)\b/, base: "Chest Fly" },
  { re: /\b(chest\s*flys?|pec\s*deck|pec\s*flys?|flys?)\b/, base: "Chest Fly" },
  { re: /\b(low\s*to\s*high)\b/, base: "Chest Fly" },
  { re: /\b(incline\s+)?chest(\s+machine)?\b/, base: "Bench Press" },
  { re: /\b(skull\s*crushers?|lying\s*tricep\s*extension)\b/, base: "Skull Crusher" },
  { re: /\b(overhead.*extension|tricep\s*overhead|overhead\s*tricep|tricep\s*extension)\b/, base: "Overhead Tricep Extension" },
  { re: /\b(tricep\s*dips?|dips?)\b/, base: "Dips" },
  // Bare tricep / pulldown after specific tricep rules
  { re: /\btriceps?\b/, base: "Tricep Pushdown" },
  { re: /\bpulldown\b|\blat\s*pulldoen\b|\blat\s*pullback/, base: "Lat Pulldown" },
  // Leg curl stays separate (hamstrings). Other curl techniques → Curl + variant attrs.
  { re: /\b(leg\s*curls?|seated\s*leg\s*curls?|hamstring)\b/, base: "Leg Curl" },
  { re: /\bpreacher(\s*curls?)?\b/, base: "Curl" },
  { re: /\bhammer(\s*curls?)?\b/, base: "Curl" },
  { re: /\bconcentration\s*curls?\b/, base: "Curl" },
  { re: /\b(spider|spiderman)\s*curls?\b/, base: "Curl" },
  { re: /\bbayesian(\s*.*curl)?\b/, base: "Curl" },
  { re: /\b(10[\s-]*9[\s-]*8|21[\s-]*7)/, base: "Curl" },
  { re: /\b(bicep\s*)?curls?\b/, base: "Curl" },
  { re: /\bbiceps?\b/, base: "Curl" },
  { re: /\b(leg\s*press)\b/, base: "Leg Press" },
  { re: /\b(back\s*extension|hyperextension)\b/, base: "Back Extension" },
  { re: /\b(leg\s*extensions?)\b/, base: "Leg Extension" },
  { re: /\bextensions?\b/, base: "Leg Extension" },
  { re: /\b(lat\s*pullovers?|pullovers?)\b/, base: "Pullover" },
  {
    re: /\b(ab\s*crunch|ab\s*push|abdominal|abs|cable\s*ab|crunch|sit\s*ups?|oblique|knee\s*crunches?|leg\s*raises?|knee\s*raises?)\b/,
    base: "Ab Crunch",
  },
  { re: /\b(jm\s*press)\b/, base: "JM Press" },
  { re: /\b(arnold\s*press)\b/, base: "Arnold Press" },
  { re: /\b(squeeze\s*press)\b/, base: "Squeeze Press" },
  { re: /\b(calf\s*raises?|calves|calf)\b/, base: "Calf Raise" },
  { re: /\b(shrugs?)\b/, base: "Shrug" },
  { re: /\bforearms?\b/, base: "Forearm Curl" },
  { re: /\btreadmill\b/, base: "Treadmill" },
  { re: /\bcardio\b/, base: "Cardio" },
  { re: /\bpull\s*ups?\b/, base: "Pull Up" },
  { re: /\bdeadhang\b/, base: "Deadhang" },
];

/** When technique was its own exercise name, strip redundant label parts. Unused for Curl mega-base. */
const TECHNIQUE_BASES: Record<string, { grip?: string; attachment?: string }> = {};

function titleCase(s: string): string {
  return s
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(" ");
}

function extractStation(name: string): { station: string | null; rest: string } {
  let rest = name;
  let station: string | null = null;
  const m = rest.match(/\((#?\s*\d+|new)\)/i);
  if (m) {
    const raw = m[1]!.trim();
    station = /^new$/i.test(raw) ? "New" : raw.startsWith("#") ? raw.replace(/\s+/g, "") : `#${raw}`;
    rest = rest.replace(m[0], " ");
  }
  return { station, rest };
}

function extractAttachment(name: string): { attachment: string | null; rest: string } {
  let rest = name;
  let attachment: string | null = null;

  const mag = rest.match(/\b(?:mag|max\s*grip)\s*(wide|short|medium|long|large|xs)?\b/i);
  if (mag) {
    const size = mag[1] ? mag[1].charAt(0).toUpperCase() + mag[1].slice(1).toLowerCase() : "";
    attachment = size ? `MAG ${size === "Large" ? "Long" : size}` : "MAG";
    rest = rest.replace(mag[0], " ");
  }

  const patterns: { re: RegExp; label: string }[] = [
    { re: /\bv\s*handle(?:\s*thing)?\b/i, label: "V Handle" },
    { re: /\bv\s*bar\b/i, label: "V Bar" },
    { re: /\brope\b/i, label: "Rope" },
    { re: /\bstraight\s*bar\b/i, label: "Straight Bar" },
    { re: /\bshort\s*bar\b/i, label: "Short Bar" },
    { re: /\blong\s*bar\b/i, label: "Long Bar" },
    { re: /\bthick\s*bar\b/i, label: "Thick Bar" },
    { re: /\bpreacher\b/i, label: "Preacher" },
  ];
  for (const p of patterns) {
    if (p.re.test(rest)) {
      attachment = attachment ? `${attachment} · ${p.label}` : p.label;
      rest = rest.replace(p.re, " ");
    }
  }

  const stack = rest.match(/\b\d+\s*[wh]\s*x\s*\d+\s*[wh]\b/i) || rest.match(/\bstop\s+\d/i);
  if (stack) {
    attachment = attachment ? `${attachment} · ${stack[0]}` : stack[0];
    rest = rest.replace(stack[0], " ");
  }

  if (!attachment) {
    const bare = rest.match(/\b(wide|short|medium|long|large)\b/i);
    if (bare && /\b(lat\s*pulldown|pulldown|row|pushdown|pullover)\b/i.test(name)) {
      const size = bare[1]!.charAt(0).toUpperCase() + bare[1]!.slice(1).toLowerCase();
      attachment = `MAG ${size === "Large" ? "Long" : size}`;
      rest = rest.replace(bare[0], " ");
    }
  }

  return { attachment, rest };
}

function extractImplement(name: string): { implement: Implement; rest: string } {
  let rest = name;
  let implement: Implement = "unknown";

  const rules: { re: RegExp; impl: Implement }[] = [
    { re: /\bsmith\b/i, impl: "smith" },
    { re: /\bplate[\s-]?loaded|\bplate\s+machine|\bplate\b/i, impl: "plate_loaded" },
    { re: /\bdumbbells?|\bdumbells?|\bdumbbels?|\bdb\b/i, impl: "dumbbell" },
    { re: /\bcables?\b/i, impl: "cable" },
    { re: /\bez\b/i, impl: "ez_bar" },
    { re: /\bmachine\b/i, impl: "machine" },
    { re: /\bbarbells?|\bbars?\b/i, impl: "barbell" },
    { re: /\bbody\b|\bbodyweight\b/i, impl: "bodyweight" },
  ];
  for (const r of rules) {
    if (r.re.test(rest)) {
      implement = r.impl;
      rest = rest.replace(r.re, " ");
      break;
    }
  }
  return { implement, rest };
}

function extractAngle(name: string): { angle: Angle | null; rest: string } {
  let rest = name;
  let angle: Angle | null = null;
  if (/\bincline\b/i.test(rest)) {
    angle = "incline";
    rest = rest.replace(/\bincline\b/i, " ");
  } else if (/\bdecline\b/i.test(rest)) {
    angle = "decline";
    rest = rest.replace(/\bdecline\b/i, " ");
  } else if (/\bflat\b/i.test(rest)) {
    angle = "flat";
    rest = rest.replace(/\bflat\b/i, " ");
  }
  return { angle, rest };
}

function extractStance(name: string): { stance: Stance | null; rest: string } {
  let rest = name;
  let stance: Stance | null = null;
  if (/\bseated\b/i.test(rest)) {
    stance = "seated";
    rest = rest.replace(/\bseated\b/i, " ");
  } else if (/\bstanding\b/i.test(rest)) {
    stance = "standing";
    rest = rest.replace(/\bstanding\b/i, " ");
  } else if (/\blying\b/i.test(rest)) {
    stance = "lying";
    rest = rest.replace(/\blying\b/i, " ");
  }
  return { stance, rest };
}

function extractGrip(name: string): { grip: string | null; rest: string } {
  let rest = name;
  let grip: string | null = null;
  if (/\bhammer\b/i.test(rest)) {
    grip = "hammer";
    rest = rest.replace(/\bhammer\b/i, " ");
  } else if (/\breverse\b/i.test(rest)) {
    grip = "reverse";
    rest = rest.replace(/\breverse\b/i, " ");
  } else if (/\bclose\s*grip\b/i.test(rest)) {
    grip = "close";
    rest = rest.replace(/\bclose\s*grip\b/i, " ");
  } else if (/\bwide\s*grip\b/i.test(rest)) {
    grip = "wide";
    rest = rest.replace(/\bwide\s*grip\b/i, " ");
  }
  return { grip, rest };
}

function extractUnilateral(name: string): { unilateral: boolean; rest: string } {
  let rest = name;
  let unilateral = false;
  if (/\b(single|one)[\s-]?arm\b/i.test(rest) || /\bunilateral\b/i.test(rest)) {
    unilateral = true;
    rest = rest.replace(/\b(single|one)[\s-]?arm\b/i, " ").replace(/\bunilateral\b/i, " ");
  }
  if (/\b(single|one)[\s-]?leg\b/i.test(rest)) {
    unilateral = true;
    rest = rest.replace(/\b(single|one)[\s-]?leg\b/i, " ");
  }
  return { unilateral, rest };
}

function softHay(original: string): string {
  const norm = normalizeAlias(original);
  if (norm) return norm;
  // normalizeAlias strips paren-only names like "(cardio — unnamed)" to ""
  return original
    .toLowerCase()
    .replace(/[()]/g, " ")
    .replace(/[-–—]/g, " ")
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function resolveBaseName(original: string, stripped: string): string {
  const hay = softHay(original);
  for (const { re, base } of BASE_ALIASES) {
    if (re.test(hay)) return base;
  }

  // Protocol / ladder notes that are really curls (Seated 15 x 15, Slow 15 Fast 15, …)
  if (
    /\b(slow\s*\d+\s*fast\s*\d+|alternating(\s*through)?)\b/i.test(original) ||
    (/\b(\d+\s*x\s*\d+|\d+s)\b/i.test(original) &&
      /\b(dumbbell|dumbell|dumbbel|seated|curl|bicep)\b/i.test(original))
  ) {
    return "Curl";
  }

  const cleaned = stripped
    .replace(/\([^)]*\)/g, " ")
    .replace(/[^a-zA-Z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const cleanedNorm = normalizeAlias(cleaned);
  // Attribute-only leftovers (Incline Smith, bare Press, Incline Dumbbel) → Bench Press
  if (
    !cleanedNorm ||
    /^(press|machine press|iso lateral press|chest)$/.test(cleanedNorm) ||
    /^(incline|decline|flat)?\s*(smith|barbell|dumbbell|dumbbel|dumbell|machine)?$/.test(cleanedNorm)
  ) {
    if (/\b(smith|bench|press|chest|incline|decline|flat|barbell|dumbbell|dumbbel|dumbell)\b/i.test(original)) {
      return "Bench Press";
    }
  }
  if (!cleaned) {
    if (/\bcardio\b/i.test(original)) return "Cardio";
    return titleCase(softHay(original) || original.trim()) || "Unknown";
  }
  if (/shoulder/.test(cleanedNorm)) return "Shoulder Press";

  const words = cleaned.split(/\s+/).filter(Boolean);
  const base = words.join(" ").trim() || cleaned;
  return titleCase(base);
}

export function composeVariantLabel(attrs: SetupAttributes, baseName?: string): string {
  const tech = baseName ? TECHNIQUE_BASES[baseName] : undefined;
  const parts: string[] = [];
  if (attrs.angle && attrs.angle !== "flat") parts.push(titleCase(attrs.angle));
  if (attrs.implement !== "unknown") {
    const implLabel: Record<Implement, string> = {
      barbell: "Barbell",
      dumbbell: "Dumbbell",
      smith: "Smith",
      cable: "Cable",
      machine: "Machine",
      plate_loaded: "Plate-loaded",
      ez_bar: "EZ Bar",
      bodyweight: "Bodyweight",
      unknown: "",
    };
    parts.push(implLabel[attrs.implement]);
  }
  if (attrs.attachment && attrs.attachment !== tech?.attachment) {
    parts.push(attrs.attachment);
  }
  if (attrs.stance) parts.push(titleCase(attrs.stance));
  if (attrs.grip && attrs.grip !== tech?.grip) parts.push(titleCase(attrs.grip));
  if (attrs.station) parts.push(attrs.station);
  if (attrs.unilateral) {
    parts.push(
      baseName && /^(Leg |Calf )/i.test(baseName) ? "Single-leg" : "Single-arm",
    );
  }
  return parts.filter(Boolean).join(" · ") || "Default";
}

export function comparabilityGroupFor(attrs: SetupAttributes, baseName?: string): string {
  const tech = baseName ? TECHNIQUE_BASES[baseName] : undefined;
  const attachment =
    attrs.attachment && attrs.attachment !== tech?.attachment ? attrs.attachment : "-";
  const grip = attrs.grip && attrs.grip !== tech?.grip ? attrs.grip : tech?.grip ?? "-";
  return [
    attrs.implement,
    attrs.angle ?? "flat",
    attachment,
    attrs.stance ?? "-",
    grip,
    attrs.station ?? "-",
    attrs.unilateral ? "uni" : "bi",
  ].join("|");
}

function applyFamilyDefaults(baseName: string, attrs: SetupAttributes): SetupAttributes {
  const next = { ...attrs };
  const tech = TECHNIQUE_BASES[baseName];
  if (tech?.grip && !next.grip) next.grip = tech.grip;
  if (tech?.attachment && !next.attachment) next.attachment = tech.attachment;

  if (next.implement === "unknown") {
    if (
      next.attachment &&
      (/^(MAG|V Handle|V Bar|Straight Bar|Short Bar|Long Bar|Thick Bar|Rope)/i.test(next.attachment) ||
        /\bstop\b|\d+\s*[wh]\b/i.test(next.attachment))
    ) {
      next.implement = "cable";
    } else if (baseName === "Bench Press") {
      next.implement = "barbell";
      if (!next.angle) next.angle = "flat";
    } else if (
      baseName === "Lat Pulldown" ||
      baseName === "Tricep Pushdown" ||
      baseName === "Row" ||
      baseName === "Pullover" ||
      baseName === "Ab Crunch" ||
      baseName === "Forearm Curl"
    ) {
      next.implement = "cable";
    } else if (baseName === "Curl") {
      if (next.attachment === "Bayesian") next.implement = "cable";
      else if (next.attachment === "Preacher") next.implement = "ez_bar";
      else if (
        next.grip === "hammer" ||
        next.attachment === "Spider" ||
        next.attachment === "Concentration" ||
        next.stance === "seated" ||
        next.stance === "standing" ||
        !next.attachment
      ) {
        next.implement = "dumbbell";
      }
    } else if (
      baseName === "Lateral Raise" ||
      baseName === "Front Raise" ||
      baseName === "Rear Delt Fly" ||
      baseName === "Arnold Press" ||
      baseName === "Squeeze Press" ||
      baseName === "Shoulder Press"
    ) {
      next.implement = "dumbbell";
    } else if (baseName === "Skull Crusher" || baseName === "JM Press") {
      next.implement = "ez_bar";
    } else if (
      baseName === "Dips" ||
      baseName === "Pull Up" ||
      baseName === "Deadhang" ||
      baseName === "Cardio" ||
      baseName === "Treadmill"
    ) {
      next.implement = "bodyweight";
    } else if (baseName === "Calf Raise") {
      next.implement = "machine";
    } else if (baseName === "Leg Curl") {
      next.implement = "machine";
    } else if (baseName === "Leg Extension" || baseName === "Leg Press") {
      next.implement = "machine";
    } else if (baseName === "Chest Fly") {
      next.implement = "machine";
    }
  }

  // Strip technique-only attachment noise when it is the whole movement
  if (tech?.attachment && next.attachment === tech.attachment) {
    // keep for filtering identity but label compositor skips it
  }

  return next;
}

export function decomposeExerciseName(rawName: string): DecomposedExercise {
  let rest = rawName.trim();
  const stationEx = extractStation(rest);
  rest = stationEx.rest;
  const attachEx = extractAttachment(rest);
  rest = attachEx.rest;
  const implEx = extractImplement(rest);
  rest = implEx.rest;
  const angleEx = extractAngle(rest);
  rest = angleEx.rest;
  const stanceEx = extractStance(rest);
  rest = stanceEx.rest;
  const gripEx = extractGrip(rest);
  rest = gripEx.rest;
  const uniEx = extractUnilateral(rest);
  rest = uniEx.rest;

  let implement = implEx.implement;
  if (implement === "unknown") {
    const att = attachEx.attachment ?? "";
    if (
      /\bcable\b/i.test(rawName) ||
      /^MAG/i.test(att) ||
      /^(V Handle|V Bar|Straight Bar|Short Bar|Long Bar|Thick Bar|Rope)/i.test(att)
    ) {
      implement = "cable";
    } else if (/\bmachine\b/i.test(rawName)) implement = "machine";
  }

  let attrs: SetupAttributes = {
    implement,
    angle: angleEx.angle,
    attachment: attachEx.attachment,
    stance: stanceEx.stance,
    grip: gripEx.grip,
    unilateral: uniEx.unilateral,
    station: stationEx.station,
  };

  if (/\bhammer\b/i.test(rawName) && !attrs.grip) attrs.grip = "hammer";
  if (/\bpreacher\b/i.test(rawName) && !attrs.attachment) attrs.attachment = "Preacher";
  if (/\bbayesian\b/i.test(rawName) && !attrs.attachment) attrs.attachment = "Bayesian";
  if (/\b(spider|spiderman)\b/i.test(rawName) && !attrs.attachment) attrs.attachment = "Spider";
  if (/\bconcentration\b/i.test(rawName) && !attrs.attachment) attrs.attachment = "Concentration";

  const baseName = resolveBaseName(rawName, rest);

  if (/\bupright\b/i.test(rawName) && baseName === "Row" && !attrs.attachment) {
    attrs.attachment = "Upright";
  }

  attrs = applyFamilyDefaults(baseName, attrs);

  return {
    baseName,
    ...attrs,
    variantLabel: composeVariantLabel(attrs, baseName),
    comparabilityGroup: comparabilityGroupFor(attrs, baseName),
  };
}

export function attributesMatch(
  a: SetupAttributes,
  filter: {
    implement?: Implement | "all";
    angle?: Angle | "all" | null;
    attachment?: string | null;
    stance?: Stance | null;
    grip?: string | null;
    station?: string | null;
    unilateral?: boolean;
  },
): boolean {
  if (filter.implement && filter.implement !== "all" && a.implement !== filter.implement) return false;
  if (filter.angle && filter.angle !== "all" && (a.angle ?? "flat") !== filter.angle) return false;
  if (filter.attachment && a.attachment !== filter.attachment) return false;
  if (filter.stance && a.stance !== filter.stance) return false;
  if (filter.grip && a.grip !== filter.grip) return false;
  if (filter.station && a.station !== filter.station) return false;
  if (filter.unilateral != null && a.unilateral !== filter.unilateral) return false;
  return true;
}
