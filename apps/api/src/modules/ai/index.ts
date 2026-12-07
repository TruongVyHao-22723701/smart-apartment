// Public surface of AI for the modules above it (ANALYTICS): the water forecast it summarises and the explainer
// the forecast needs. Other AI code is reached through its own folder index (forecast, anomaly, control, ...).
export { WaterForecastService, type WaterForecastDto } from './forecast';
export { LlmExplainer } from './assistant';

/** Grant that lets BQL head, accountant and technician read A3 flags (and so the analytics screens). */
export const ANOMALY_FLAG_READ = 'anomaly_flag.read';
