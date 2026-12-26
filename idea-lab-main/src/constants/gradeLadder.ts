/**
 * Canonical Explorer grade ladder (v3 FINAL) mirrored from backend gradeRules.ts.
 * Single source of truth for UI tables, pricing copy, and progress cards.
 */

export type VisibleExplorerGrade = "NEW" | "SCOUT" | "SEED" | "RISING" | "PRO";

export interface GradeLadderEntry {
  grade: VisibleExplorerGrade;
  label: string;
  founders: number;
  huddles: number;
  paidHuddles: number;
  minRating: number | null;
  days: number;
  streak: number;
  maxPricePaise: number;
  demotionLine: number | null;
  priceLabel: string;
  note: string;
}

export const GRADE_ORDER: readonly VisibleExplorerGrade[] = ["NEW", "SCOUT", "SEED", "RISING", "PRO"] as const;

export const GRADE_LADDER_CONFIG: Record<VisibleExplorerGrade, GradeLadderEntry> = {
  NEW: {
    grade: "NEW",
    label: "New Explorer",
    founders: 0,
    huddles: 0,
    paidHuddles: 0,
    minRating: null,
    days: 0,
    streak: 0,
    maxPricePaise: 0,
    demotionLine: null,
    priceLabel: "Free only",
    note: "Every new Explorer starts here. Build Signatures & free Huddles to reach Scout.",
  },
  SCOUT: {
    grade: "SCOUT",
    label: "Scout",
    founders: 5,
    huddles: 2,
    paidHuddles: 0,
    minRating: 3.8,
    days: 14,
    streak: 7,
    maxPricePaise: 0,
    demotionLine: 3.6,
    priceLabel: "Free only",
    note: "Listed in the directory and gets 12-hour early access to new Sparks.",
  },
  SEED: {
    grade: "SEED",
    label: "Seed",
    founders: 16,
    huddles: 5,
    paidHuddles: 0,
    minRating: 4.1,
    days: 30,
    streak: 15,
    maxPricePaise: 39900,
    demotionLine: 3.9,
    priceLabel: "Up to ₹399",
    note: "Paid Huddles unlocked (minimum ₹199).",
  },
  RISING: {
    grade: "RISING",
    label: "Rising",
    founders: 36,
    huddles: 11,
    paidHuddles: 0,
    minRating: 4.15,
    days: 90,
    streak: 22,
    maxPricePaise: 79900,
    demotionLine: 3.95,
    priceLabel: "Up to ₹799",
    note: "Expanded paid Huddle ceiling.",
  },
  PRO: {
    grade: "PRO",
    label: "Pro",
    founders: 65,
    huddles: 20,
    paidHuddles: 8,
    minRating: 4.25,
    days: 150,
    streak: 27,
    maxPricePaise: 199900,
    demotionLine: 4.05,
    priceLabel: "Up to ₹1,999",
    note: "Highest public tier (opens at 100 approved founders).",
  },
};

export const VISIBLE_GRADE_ROWS: readonly GradeLadderEntry[] = GRADE_ORDER.map((g) => GRADE_LADDER_CONFIG[g]);
