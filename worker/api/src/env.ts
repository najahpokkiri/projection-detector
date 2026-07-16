export interface Env {
  FEEDBACK: KVNamespace
  DB: D1Database
  PROJECTS: R2Bucket
  AI: Ai
  ANALYTICS: AnalyticsEngineDataset
  ALLOWED_ORIGINS: string
  DEFAULT_AI_MODEL: string
  PROJECT_TTL_SECONDS: string
}
