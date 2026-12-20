/**
 * Host half of dsh-session-find.
 *
 * Current-conversation find stays entirely in the browser. Global search needs
 * the Host's Session Query index, so this entry registers one authenticated
 * exact HTTP route. The route is registered only when DSH's WebServer exists;
 * Session Query and the Workspace Registry are resolved at request time so a
 * deployment without them can report a clear unavailable state instead of
 * taking the current-conversation find bar down with it.
 */
import { SEARCH_ROUTE_PATH, createSearchRoute } from './src/host/route.js'

/**
 * Register the global-search route when the WebServer is available.
 * @param ctx - plugin-owned Host context.
 * @returns nothing.
 */
export function apply(ctx) {
  ctx.inject(['webServer'], (scope) => {
    const handler = createSearchRoute({
      getSessionQuery: () => ctx.get('sessionQuery'),
      getWorkspaceRegistry: () => ctx.get('workspaceRegistry'),
    })
    scope.effect(() => scope.webServer.register({
      kind: 'exact',
      path: SEARCH_ROUTE_PATH,
      auth: 'required',
      handler,
    }), 'session-find: authenticated global search route')
  })
}
