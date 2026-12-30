import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider, createRouter } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { queryClient } from "./api/queries";
import { ErrorPage, NotFoundPage } from "./components/FallbackPages";
import { Toaster } from "./components/ui/sonner";
import { ThemeProvider } from "./hooks/useTheme";
import { routeTree } from "./routeTree.gen";
import "./styles.css";

const router = createRouter({
  routeTree,
  context: { queryClient },
  defaultPreload: "intent",
  defaultPreloadStaleTime: 0,
  scrollRestoration: true,
  defaultNotFoundComponent: NotFoundPage,
  defaultErrorComponent: ErrorPage,
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

// ヘッダーや画面上部の操作を隠さないよう、通知は画面の下側(スマホではタブバーの上)に出す
const toastOffset = {
  top: "calc(env(safe-area-inset-top) + 1rem)",
  bottom: "calc(var(--bottom-tab-bar-height, 0px) + env(safe-area-inset-bottom) + 1rem)",
};

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
        <Toaster position="bottom-center" richColors offset={toastOffset} mobileOffset={toastOffset} />
      </QueryClientProvider>
    </ThemeProvider>
  </StrictMode>,
);
