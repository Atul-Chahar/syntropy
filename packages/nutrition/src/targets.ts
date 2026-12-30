export type Sex = 'male' | 'female'
/** Daily life outside training; training energy is added separately. */
export type Activity = 'sedentary' | 'light' | 'moderate' | 'active'
export type GoalType = 'cut' | 'recomp' | 'gain' | 'maintain'
export type Pace = 'gentle' | 'steady' | 'faster'

export interface BodyProfile {
  sex: Sex
  age: number
  heightCm: number
  weightKg: number
  activity: Activity
  bodyFatPct?: number
  /** Planned training days: splits the week into training and rest days. */
  trainingDaysPerWeek?: number
  /** Sessions actually done per week, for the energy estimate (default: the planned days). */
  sessionsPerWeek?: number
  /** Typical lifting session length in minutes (default 60). */
  sessionMin?: number
  /** Cardio on top of lifting: 10-min finishers, or two 30-min sessions a week. */
  cardio?: 'none' | 'finishers' | 'separate'
}

/**
 * Whole-day energy as a multiple of resting, before training. 1.2 is the floor measured in people who
 * cannot walk (Black 1996), so it is too low for a desk job. Doubly labelled water gives 1.35 in young
 * urban Indian men (Sinha 2021); FAO/WHO/UNU 2004 works out 1.53 for sedentary-to-light and 1.76 for
 * active lifestyles. Matching these to the app's four choices is our judgement.
 */
export const ACTIVITY_FACTOR: Record<Activity, number> = {
  sedentary: 1.35,
  light: 1.5,
  moderate: 1.6,
  active: 1.75,
}
export const ACTIVITY_LABEL: Record<Activity, string> = {
  sedentary: 'Mostly sitting',
  light: 'On my feet sometimes',
  moderate: 'On my feet a lot',
  active: 'Physical work',
}

/** Mifflin-St Jeor resting energy. */
export function bmr(p: Pick<BodyProfile, 'sex' | 'age' | 'heightCm' | 'weightKg'>): number {
  return 10 * p.weightKg + 6.25 * p.heightCm - 5 * p.age + (p.sex === 'male' ? 5 : -161)
}

/**
 * Energy above resting, in MET. The daily-life factor already covers the resting hour, so 1 MET is
 * taken off the 2024 Adult Compendium values: 3.5 for resistance training (code 02054, multiple
 * exercises, 8-15 reps) and 5 for moderate cardio (code 02048, elliptical).
 */
const NET_MET = { lifting: 2.5, cardio: 4 }

/** Extra kcal of one resistance session at this body weight. */
export const sessionKcal = (weightKg: number, minutes = 60) =>
  Math.round(NET_MET.lifting * weightKg * (minutes / 60))

/** Maintenance: BMR x daily-life factor + the average daily share of training. */
export function maintenance(p: BodyProfile): number {
  const daily = bmr(p) * ACTIVITY_FACTOR[p.activity]
  const days = p.sessionsPerWeek ?? p.trainingDaysPerWeek ?? 3
  const training = (sessionKcal(p.weightKg, p.sessionMin ?? 60) * days) / 7
  // Moderate cardio: finishers are 10 min per session, separate is 2 x 30 min a week.
  const cardioMin = p.cardio === 'finishers' ? days * 10 : p.cardio === 'separate' ? 60 : 0
  const cardio = (NET_MET.cardio * p.weightKg * (cardioMin / 60)) / 7
  return daily + training + cardio
}

export const GOAL_INFO: Record<GoalType, { name: string; sub: string; dot: string }> = {
  cut: { name: 'Lean & defined', sub: 'Lose fat, keep muscle', dot: '#FF6B3D' },
  recomp: { name: 'Recomposition', sub: 'Same weight, less fat', dot: '#FFC7B0' },
  gain: { name: 'Lean muscle', sub: 'Slow, clean gain', dot: '#A9C3A0' },
  maintain: { name: 'Maintain', sub: 'Hold what you built', dot: 'rgba(243,241,236,0.6)' },
}

/**
 * Planned rate of change as a fraction of body weight per week.
 * Cut: 0.5 / 0.75 / 1.0 % per week, the range that keeps lean mass in trained lifters
 * (Helms, Aragon & Fitschen 2014, JISSN 11:20), then limited by MAX_CUT_KCAL. Gain: 0.5 / 1.0 /
 * 1.5 % per month (0.12 / 0.23 / 0.35 % a week), at or under the 0.25-0.5 % a week of Iraki 2019,
 * because faster gains mostly add fat (Helms 2023).
 */
export const PACE_RATE: Record<'cut' | 'gain', Record<Pace, number>> = {
  cut: { gentle: 0.005, steady: 0.0075, faster: 0.01 },
  gain: { gentle: 0.005 / 4.345, steady: 0.01 / 4.345, faster: 0.015 / 4.345 },
}

/**
 * Energy in one kg of body-weight change. Fits people carrying over ~30 kg of fat; leaner people
 * need less per kg (Hall 2008), so for them this is an approximation.
 */
export const KCAL_PER_KG = 7700

/**
 * The most a cut plans to take off maintenance per day. Above ~500 kcal, lifters stop keeping or
 * gaining lean mass (Murphy & Koehler 2022). "Faster" accepts that risk, up to the 750 kcal of the
 * 2013 AHA/ACC/TOS guideline.
 */
const MAX_CUT_KCAL: Record<Pace, number> = { gentle: 500, steady: 500, faster: 750 }

/**
 * Share of the change that is fat, for the body-fat projection only. Cut: the "quarter fat-free mass"
 * rule (Heymsfield 2014), cautious for someone who lifts. Gain: about half, as in Garthe 2011. No
 * study supports a separate figure for each pace.
 */
const FAT_SHARE = { cut: 0.75, gain: 0.5 }

/** A realistic lean finish line: athletic but sustainable (men ~12 %, women ~22 %). */
const LEAN_BF = { male: 12, female: 22 }
const MIN_BF = { male: 8, female: 16 }

/**
 * Body fat from BMI, age and sex (Deurenberg, Weststrate & Seidell 1991, Br J Nutr 65:105).
 * Only a starting point: the standard error is 4.1 points, it reads high for muscular people and low
 * for many Asian populations (Deurenberg 1999). A measured value always wins.
 */
export function estimateBodyFat(p: Pick<BodyProfile, 'sex' | 'age' | 'heightCm' | 'weightKg'>) {
  const bmi = p.weightKg / (p.heightCm / 100) ** 2
  const bf = 1.2 * bmi + 0.23 * p.age - 10.8 * (p.sex === 'male' ? 1 : 0) - 5.4
  return Math.round(Math.max(MIN_BF[p.sex] - 3, Math.min(50, bf)) * 10) / 10
}

/** Fat-free mass index, normalised to 1.8 m (Kouri et al. 1995). ~20 is well trained, 25 is rare. */
export const ffmi = (leanKg: number, heightCm: number) =>
  Math.round((leanKg / (heightCm / 100) ** 2 + 6.3 * (1.8 - heightCm / 100)) * 10) / 10

/** Planned weekly change in kg for a goal at this weight (negative = losing). */
export function plannedRateKgPerWeek(type: GoalType, pace: Pace, weightKg: number): number {
  if (type === 'cut')
    return -Math.min(weightKg * PACE_RATE.cut[pace], (MAX_CUT_KCAL[pace] * 7) / KCAL_PER_KG)
  if (type === 'gain') return weightKg * PACE_RATE.gain[pace]
  return 0
}

/** The target weight we suggest when the user has not set one. */
export function suggestedTargetKg(p: BodyProfile, type: GoalType, pace: Pace): number {
  const bf = p.bodyFatPct ?? estimateBodyFat(p)
  const lean = p.weightKg * (1 - bf / 100)
  const half = (n: number) => Math.round(n * 2) / 2
  if (type === 'cut') {
    // Lose fat down to a lean finish line, or 3 points lower if already near it.
    const goalBf = Math.max(MIN_BF[p.sex], Math.min(LEAN_BF[p.sex], bf - 3))
    return half(Math.min(p.weightKg - 1, lean / (1 - goalBf / 100)))
  }
  // Gain: one 16-week block at the chosen pace.
  if (type === 'gain') return half(p.weightKg + plannedRateKgPerWeek(type, pace, p.weightKg) * 16)
  return half(p.weightKg)
}

export interface Targets {
  type: GoalType
  pace: Pace
  deltaKcal: number
  kcalTraining: number
  kcalRest: number
  protein: number
  /** Upper end of the studied range: 3.1 g/kg lean in a deficit, else 2.2 g/kg body weight. */
  proteinMax: number
  carbsTraining: number
  carbsRest: number
  fat: number
  /** Drinks on a rest day. */
  waterMl: number
  /** Drinks on a training day. */
  waterTrainingMl: number
  targetWeightKg: number
  /** Weeks to the target at the planned pace (null when there is no end point). */
  weeks: number | null
  /** Projected body fat at the target. */
  targetBodyFatPct: number | null
  /** Current body fat: measured if entered, otherwise estimated. */
  bodyFatPct: number
  bodyFatEstimated: boolean
  leanKg: number
  ffmi: number
  /** Planned change in kg per week (negative = losing). */
  rateKgPerWeek: number
  maintenanceKcal: number
  formulaKcal: number
  maintenanceSource: 'formula' | 'measured' | 'blended'
  measuredDays: number
  /** True when the safety floor raised the rest-day target. */
  floored: boolean
}

export interface TargetOptions {
  /** Sum of accepted weekly check-in changes: how far real maintenance is from the formula. */
  adjustKcal?: number
  /** The user's own target weight; a suggestion is used when absent. */
  targetKg?: number | null
  /** Maintenance measured from food logs and the weight trend (see measuredMaintenance). */
  measured?: { kcal: number; days: number } | null
}

const r5 = (n: number) => Math.round(n / 5) * 5
const r10 = (n: number) => Math.round(n / 10) * 10

/** The largest share of maintenance a target may cut (an app safety limit, not from a study). */
const MAX_DEFICIT = 0.25

const isLean = (p: BodyProfile, bf: number) => (p.sex === 'male' ? bf <= 15 : bf <= 23)

/**
 * The lowest weekly-average and rest-day calories. Adults: at most 25 % under maintenance and never
 * below 1,500 kcal (men) or 1,200 (women), the low end of the 2013 AHA/ACC/TOS guideline.
 * Resting energy stays the floor for under-18s and people who are already lean, who have the most to
 * lose from a large deficit.
 */
function calorieFloor(p: BodyProfile, bf: number, maintenanceKcal: number) {
  const abs = p.sex === 'male' ? 1500 : 1200
  if (p.age < 18 || isLean(p, bf)) {
    const rest = Math.max(bmr(p), abs)
    return { avg: rest, rest }
  }
  return { avg: Math.max(abs, maintenanceKcal * (1 - MAX_DEFICIT)), rest: abs }
}

/**
 * Daily targets. Maintenance starts from Mifflin-St Jeor x activity + training and moves toward
 * what the user's own logs and weight trend show. The deficit or surplus comes from the planned
 * rate of change, limited by calorieFloor; training days get more and rest days less with the
 * week's total unchanged.
 */
export function computeTargets(
  p: BodyProfile,
  type: GoalType,
  pace: Pace,
  o: TargetOptions = {},
): Targets {
  const formula = maintenance(p)
  const measuredDays = o.measured?.days ?? 0
  // Trust the measured value more as logged days grow (85 % weight from ~4 weeks).
  const w = o.measured ? Math.min(0.85, Math.max(0, (measuredDays - 7) / 24)) : 0
  const measured = o.measured
    ? Math.max(formula * 0.7, Math.min(formula * 1.3, o.measured.kcal))
    : formula
  // A check-in change means maintenance is not where the formula put it, so it moves maintenance and
  // the planned deficit stays the same.
  const m = formula * (1 - w) + measured * w + (o.adjustKcal ?? 0)
  const source = w === 0 ? 'formula' : w >= 0.85 ? 'measured' : 'blended'

  const bodyFatEstimated = p.bodyFatPct == null
  const bf = p.bodyFatPct ?? estimateBodyFat(p)
  const leanKg = Math.round(p.weightKg * (1 - bf / 100) * 10) / 10

  const paced = type === 'cut' || type === 'gain'
  let targetWeightKg = o.targetKg ?? suggestedTargetKg(p, type, pace)
  if (type === 'cut') targetWeightKg = Math.min(targetWeightKg, p.weightKg - 0.5)
  if (type === 'gain') targetWeightKg = Math.max(targetWeightKg, p.weightKg + 0.5)
  if (!paced) targetWeightKg = Math.round(p.weightKg * 2) / 2

  const rateKgPerWeek = plannedRateKgPerWeek(type, pace, p.weightKg)
  // Recomposition: a small deficit (~5 %, our choice) with high protein and progressive training.
  const delta = paced
    ? (rateKgPerWeek * KCAL_PER_KG) / 7
    : type === 'recomp'
      ? -Math.min(250, m * 0.05)
      : 0

  const days = Math.min(6, Math.max(1, p.trainingDaysPerWeek ?? 3))
  const floor = calorieFloor(p, bf, m)
  const daily = Math.max(floor.avg, m + delta)
  const restRaw = daily - (100 * days) / (7 - days)
  const kcalTraining = r10(daily + 100)
  const kcalRest = r10(Math.max(floor.rest, restRaw))
  const floored = m + delta < floor.avg || restRaw < floor.rest
  // When the floor lifts calories, the real weekly deficit (and so the pace) is smaller.
  const weekAvg = (kcalTraining * days + kcalRest * (7 - days)) / 7
  const rate = floored && paced ? ((weekAvg - m) * 7) / KCAL_PER_KG : rateKgPerWeek

  // Protein per kg of lean mass, so body fat does not inflate it. In a deficit 2.3 g/kg, the low end
  // of Helms 2014 (2.3-3.1), and 2.5 when lean, where the trend line of Refalo 2025 crosses zero
  // lean-mass loss. Otherwise 1.9 g/kg lean ~= 1.6 g/kg body weight (Morton 2018).
  const lean = isLean(p, bf)
  const deficit = type === 'cut' || type === 'recomp'
  const protein = r5(leanKg * (deficit ? (lean ? 2.5 : 2.3) : 1.9))
  const proteinMax = Math.max(protein, r5(deficit ? leanKg * 3.1 : p.weightKg * 2.2))
  // 0.9 g/kg sits inside Iraki 2019 (0.5-1.5), kept within 20-35 % of calories (AMDR) so that a
  // heavy person on low calories does not get mostly fat.
  const fat = r5(Math.max((weekAvg * 0.2) / 9, Math.min((weekAvg * 0.35) / 9, p.weightKg * 0.9)))
  const carbs = (k: number) => Math.max(0, r5((k - protein * 4 - fat * 9) / 4))
  // Drinks only: 80 % of the EFSA 2010 adequate intake (2.5 L men, 2.0 L women, temperate climate).
  const waterMl = p.sex === 'male' ? 2000 : 1750
  // Half a litre per training hour: an app estimate, since sweat rates vary too much for one figure.
  const waterTrainingMl = waterMl + Math.round(((p.sessionMin ?? 60) / 60) * 2) * 250

  let weeks: number | null = null
  let targetBodyFatPct: number | null = null
  if (paced) {
    const pct = Math.abs(rate) / p.weightKg
    // The rate is a share of current weight, so it shrinks (cut) or grows (gain) over time.
    const ratio = targetWeightKg / p.weightKg
    const right = (type === 'cut') === rate < 0 && pct > 0.0005
    weeks = right
      ? Math.max(1, Math.ceil(Math.log(ratio) / Math.log(type === 'cut' ? 1 - pct : 1 + pct)))
      : null
    const fatKg = p.weightKg - leanKg + (targetWeightKg - p.weightKg) * FAT_SHARE[type]
    targetBodyFatPct = Math.round((fatKg / targetWeightKg) * 1000) / 10
  }

  return {
    type,
    pace,
    deltaKcal: Math.round(delta),
    kcalTraining,
    kcalRest,
    protein,
    proteinMax,
    carbsTraining: carbs(kcalTraining),
    carbsRest: carbs(kcalRest),
    fat,
    waterMl,
    waterTrainingMl,
    targetWeightKg,
    weeks,
    targetBodyFatPct,
    bodyFatPct: bf,
    bodyFatEstimated,
    leanKg,
    ffmi: ffmi(leanKg, p.heightCm),
    rateKgPerWeek: Math.round(rate * 100) / 100,
    maintenanceKcal: Math.round(m),
    formulaKcal: Math.round(formula),
    maintenanceSource: source,
    measuredDays,
    floored,
  }
}

/** Two to three weeks of weigh-ins cannot tell a smaller difference (kg/week) from water and noise. */
const TREND_TOLERANCE = 0.2

/**
 * Weekly check-in rule. Compares the observed trend with the planned rate and moves the calorie
 * target by a bounded step. Code decides the number; the AI only explains it.
 */
export function weeklyAdjustment(
  observedKgPerWeek: number,
  plannedKgPerWeek: number,
): { kcal: number; reason: 'on-track' | 'too-fast' | 'too-slow' } {
  const diff = observedKgPerWeek - plannedKgPerWeek
  if (Math.abs(diff) < TREND_TOLERANCE) return { kcal: 0, reason: 'on-track' }
  const raw = (-diff * KCAL_PER_KG) / 7
  const kcal = Math.max(-150, Math.min(150, Math.round(raw / 50) * 50))
  // Losing faster than planned (diff < 0 while cutting) means eat a little more.
  const faster =
    Math.abs(observedKgPerWeek) > Math.abs(plannedKgPerWeek) &&
    Math.sign(observedKgPerWeek) === Math.sign(plannedKgPerWeek || observedKgPerWeek)
  return { kcal, reason: faster ? 'too-fast' : 'too-slow' }
}
