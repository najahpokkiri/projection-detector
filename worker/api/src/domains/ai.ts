import type { Env } from '../env'
import { json } from '../http'

interface ExplainInput {
  context?: unknown
  model?: unknown
  question?: unknown
}

// Reasoning models can spend the whole token budget thinking and return no content,
// so thinking is switched off. Each model family names the switch differently.
const ALLOWED_AI_MODELS = new Map<string, Record<string, unknown>>([
  ['@cf/zai-org/glm-4.7-flash', { chat_template_kwargs: { enable_thinking: false } }],
  ['@cf/moonshotai/kimi-k2.6', { chat_template_kwargs: { thinking: false } }],
  // Replaces @cf/meta/llama-3.1-8b-instruct, retired by Workers AI on 30 May 2026.
  ['@cf/meta/llama-3.1-8b-instruct-fast', {}],
])

export async function handleAiExplain(request: Request, env: Env): Promise<Response> {
  let body: ExplainInput
  try {
    body = (await request.json()) as ExplainInput
  } catch {
    return json({ ok: false, error: 'invalid_json' }, 400, env, request)
  }

  const context = body.context
  if (typeof context !== 'object' || context === null || Array.isArray(context)) {
    return json({ ok: false, error: 'invalid_context' }, 400, env, request)
  }

  // Bound the context payload so the model prompt stays cheap.
  const contextJson = JSON.stringify(context).slice(0, 6000)

  const question = String(
    body.question ?? 'Explain what this CRS result means in plain language.'
  ).slice(0, 500)
  const requestedModel = String(body.model ?? '').slice(0, 80)
  const model = isAllowedModel(requestedModel) ? requestedModel : env.DEFAULT_AI_MODEL

  const system =
    'You are a concise GIS assistant embedded in Projection Finder, a browser tool that detects the Coordinate Reference System (CRS) of geospatial files. ' +
    'You ONLY narrate and explain results that the deterministic detector already produced. ' +
    'You must NEVER invent, guess, or override an EPSG code, candidate, or score — those are authoritative and provided to you. ' +
    'You must NEVER claim certainty when the detector status is GUESSED or UNKNOWN. ' +
    'Explain the evidence in plain language, in 2-4 short sentences, British English. Do not show reasoning steps.'

  const userPrompt = `${question}\n\nDetector context (redacted; no raw geometry):\n${contextJson}`

  const aiResult = await env.AI.run(model, {
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: userPrompt },
    ],
    max_tokens: 1024,
    ...ALLOWED_AI_MODELS.get(model),
  })

  // Chat-completion models return choices[]; older Workers AI models return { response }.
  const result = aiResult as {
    choices?: Array<{ message?: { content?: string | null } }>
    response?: string
  }
  const explanation = result.choices?.[0]?.message?.content || result.response || ''

  if (!explanation) {
    return json({ ok: false, error: 'ai_empty' }, 502, env, request)
  }

  return json({ ok: true, explanation, model }, 200, env, request)
}

function isAllowedModel(m: string): boolean {
  return ALLOWED_AI_MODELS.has(m)
}
