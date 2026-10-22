import { QueryClient } from "@tanstack/react-query";
import { createRouter as createTanStackRouter } from "@tanstack/react-router";
import { setupRouterSsrQueryIntegration } from "@tanstack/react-router-ssr-query";
import { routeTree } from "./routeTree.gen";

export function getRouter() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 5_000,
        refetchOnWindowFocus: true,
      },
    },
  });

  const router = createTanStackRouter({
    routeTree,
    context: { queryClient },
    defaultPreload: "intent",
    scrollRestoration: true,
    defaultErrorComponent: ({ error }) => (
      <div className="p-8 text-center">
        <h1 className="text-2xl font-semibold">Noe gikk galt</h1>
        <pre className="mt-4 text-sm text-muted-foreground">{error instanceof Error ? error.message : String(error)}</pre>
      </div>
    ),
    defaultNotFoundComponent: () => (
      <div className="p-8 text-center">
        <h1 className="text-2xl font-semibold">Fant ikke siden</h1>
      </div>
    ),
  });
  setupRouterSsrQueryIntegration({ router, queryClient });
  return router;
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
