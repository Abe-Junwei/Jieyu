export const metrics = {
  population: ['speaker_count_l1', 'speaker_count_l2', 'speaker_trend'],
  vitality: ['endangerment_level', 'aes_status', 'egids'],
  transmission: ['intergenerational_transmission'],
  literacy: ['literacy_rate'],
} as const;
export type Metric = keyof typeof metrics;
