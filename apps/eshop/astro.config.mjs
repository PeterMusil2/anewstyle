import { defineConfig } from "astro/config";
import react from "@astrojs/react";
import tailwind from "@tailwindcss/vite";

const localWorker = {
  name: "anewstyle-local-worker",
  hooks: {
    "astro:config:setup": ({ command, injectRoute }) => {
      if (command === "dev" && process.env.SHOP_LOCAL_WORKER === "1") {
        injectRoute({
          pattern: "/api/[...path]",
          entrypoint: new URL("./dev/worker-proxy.ts", import.meta.url),
          prerender: false,
        });
      }
    },
  },
};

export default defineConfig({
  site: "https://eshop.anewstyle.cz",
  output: "static",
  trailingSlash: "always",
  integrations: [react(), localWorker],
  i18n: { locales: ["cs", "en"], defaultLocale: "cs", routing: { prefixDefaultLocale: false } },
  vite: {
    plugins: [tailwind()],
    build: { sourcemap: false },
  },
});
