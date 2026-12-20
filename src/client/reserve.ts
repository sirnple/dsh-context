export const COMPACT_THRESHOLD_RATIO = 0.8

export const COMPACT_HEADROOM_TOKENS = 65_536

export const COMPACTION_POLICY_HOOK = Symbol.for('dsh-context.compaction-policy')

export interface CompactionPolicyRequest {
  contextWindow: number
  maxOutputTokens: number
  provider?: string
  model?: string
}

export interface ContextReserve {
  threshold: number
  headroom: number
  output: number
  showTrigger?: boolean
}

export interface CompactionPolicyTarget {
  provider?: string
  model?: string
}

function policyGeometry(value: unknown, window: number): ContextReserve | undefined {
  if (value === null || typeof value !== 'object') return undefined
  const candidate = value as Record<string, unknown>
  const { threshold, headroom, output, showTrigger } = candidate
  if (typeof threshold !== 'number' || !Number.isInteger(threshold) || threshold < 0 || threshold > window) return undefined
  if (typeof output !== 'number' || !Number.isInteger(output) || output < 0 || output > window) return undefined
  if (typeof headroom !== 'number' || !Number.isInteger(headroom) || headroom < 0 || headroom > window - output) return undefined
  if (showTrigger !== undefined && typeof showTrigger !== 'boolean') return undefined
  return { threshold, headroom, output, ...(showTrigger === true ? { showTrigger: true } : {}) }
}

function effectiveGeometry(window: number, output: number, target: CompactionPolicyTarget): ContextReserve | undefined {
  try {
    const hook = (globalThis as Record<PropertyKey, unknown>)[COMPACTION_POLICY_HOOK]
    if (hook === null || typeof hook !== 'object') return undefined
    const resolve = (hook as { resolve?: unknown }).resolve
    if (typeof resolve !== 'function') return undefined
    const request: CompactionPolicyRequest = {
      contextWindow: window,
      maxOutputTokens: output,
      ...(typeof target.provider === 'string' ? { provider: target.provider } : {}),
      ...(typeof target.model === 'string' ? { model: target.model } : {}),
    }
    return policyGeometry(resolve.call(hook, request), window)
  } catch {
    return undefined
  }
}

export function reserveGeometry(
  window: number | undefined,
  maxOutputTokens: number | undefined,
  target: CompactionPolicyTarget = {},
): ContextReserve | undefined {
  if (window === undefined || !Number.isFinite(window) || window <= 0) return undefined
  const output = Math.min(
    maxOutputTokens !== undefined && Number.isFinite(maxOutputTokens) && maxOutputTokens > 0 ? maxOutputTokens : 0,
    window,
  )
  const effective = effectiveGeometry(window, output, target)
  if (effective !== undefined) return effective
  const pressureBudget = window - output - COMPACT_HEADROOM_TOKENS
  if (pressureBudget <= 0) return undefined
  const threshold = Math.min(Math.floor(window * COMPACT_THRESHOLD_RATIO), pressureBudget)
  return { threshold, headroom: COMPACT_HEADROOM_TOKENS, output }
}
