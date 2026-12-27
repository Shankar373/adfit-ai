// Server-side model selection. Clients must not select arbitrary provider models.
export function textModel() {
  return process.env.GROQ_TEXT_MODEL || 'openai/gpt-oss-20b';
}
export function visionModel() {
  return process.env.GROQ_VISION_MODEL || 'qwen/qwen3.8-27b';
}
export function isDemoMode() {
  return !process.env.GROQ_API_KEY;
}
