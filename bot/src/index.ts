// The Worker's entry point (wrangler.toml "main"). It exports the handler
// only: the runtime treats every other export of this module as an
// entrypoint of its own and refuses to start when one is not.
import { handle, type Env } from "./bot.ts"

export default {
  async fetch(request: Request, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }): Promise<Response> {
    const cache = (globalThis.caches as unknown as { default?: Cache } | undefined)?.default ?? null
    return handle(request, env, {
      fetch: (input, init) => fetch(input, init),
      cache,
      waitUntil: (p) => ctx.waitUntil(p),
      now: () => new Date(),
      log: (line) => console.log(line),
    })
  },
}
