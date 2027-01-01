export const SPARK_STATES = {
  SPARK: 'SPARK',
  SPOTLIGHT_ELIGIBLE: 'SPOTLIGHT_ELIGIBLE',
  SPOTLIGHT: 'SPOTLIGHT',
  CLOSED: 'CLOSED',
} as const;

export type SparkState = (typeof SPARK_STATES)[keyof typeof SPARK_STATES];

/** Sparks still gathering community validation before Spotlight conversion */
export const SPARK_OPEN_STATES: readonly SparkState[] = [
  SPARK_STATES.SPARK,
  SPARK_STATES.SPOTLIGHT_ELIGIBLE,
];

/** Sparks visible across public feeds, daily questions, and domain views */
export const SPARK_FEED_STATES: readonly SparkState[] = [
  SPARK_STATES.SPARK,
  SPARK_STATES.SPOTLIGHT_ELIGIBLE,
  SPARK_STATES.SPOTLIGHT,
];

export const SPARK_SPOTLIGHT_THRESHOLD = 5;
