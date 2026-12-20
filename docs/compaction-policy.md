# Effective compaction policy hook

The overview derives the default auto-compaction trigger from the model window, the output reservation, and the native defaults. A plugin that changes the effective pressure threshold can publish a synchronous read-only resolver so the trigger line and reserve masks describe its policy.

The hook is a process-wide, single-owner slot:

```js
globalThis[Symbol.for('dsh-context.compaction-policy')] = {
  resolve({ contextWindow, maxOutputTokens, provider, model }) {
    return { threshold, headroom, output, showTrigger }
  },
}
```

`resolve` receives the positive context window, the normalized output reservation, and the routed `provider` and `model` identifiers when known. It returns token counts relative to that window:

- `threshold`: the used-token count at which automatic compaction fires.
- `headroom`: tokens reserved before the output reservation.
- `output`: tokens reserved for the routed model's completion.
- `showTrigger`: optional boolean; `true` keeps the trigger line visible when it sits exactly at the start of the reserved tail.

`threshold`, `headroom`, and `output` must be non-negative integers within the window, with `headroom + output <= window`. Returning `undefined`, throwing, or returning malformed geometry makes dsh-context use its built-in 0.80 / 65,536-token estimate. Results are synchronous and read on each calculation; dsh-context does not cache them.

The owner must remove or restore the property when its policy plugin is disposed. This contract is optional: without a publisher, or while its configuration is not active, dsh-context keeps its original behavior.
