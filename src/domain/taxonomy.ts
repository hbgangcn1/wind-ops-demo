/**
 * Taxonomy module for wind-ops-demo
 * Defines classification types for events
 */

/**
 * Classification categories for converged events
 * - confirmed_anomaly: Rule R1-R4 triggered, equipment fault likely
 * - data_quality: Sensor or communication issue, equipment likely normal
 * - external_constraint: Grid curtailment or other external factor
 * - maintenance: Planned maintenance window
 * - dismissed_benign: No rule triggered, likely sensor noise or transient
 */
export type Classification =
  | 'confirmed_anomaly'
  | 'data_quality'
  | 'external_constraint'
  | 'maintenance'
  | 'dismissed_benign';

/**
 * All classification values for validation
 */
export const CLASSIFICATIONS: Classification[] = [
  'confirmed_anomaly',
  'data_quality',
  'external_constraint',
  'maintenance',
  'dismissed_benign',
];

/**
 * Check if a classification is a confirmed anomaly (R1-R4)
 */
export function isConfirmedAnomaly(classification: Classification): boolean {
  return classification === 'confirmed_anomaly';
}

/**
 * Check if a classification is a data quality issue (DQ1-DQ2)
 */
export function isDataQuality(classification: Classification): boolean {
  return classification === 'data_quality';
}

/**
 * Get human-readable label for classification
 */
export function getClassificationLabel(classification: Classification): string {
  const labels: Record<Classification, string> = {
    confirmed_anomaly: '确认异常',
    data_quality: '数据质量',
    external_constraint: '外部约束',
    maintenance: '计划维护',
    dismissed_benign: '已排除',
  };
  return labels[classification];
}
