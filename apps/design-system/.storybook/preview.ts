import type { Preview } from "@storybook/react-vite";
import "../src/styles.css";

const preview: Preview = {
  parameters: { a11y: { test: "error" } },
  globalTypes: {
    theme: {
      description: "Motiv",
      toolbar: { title: "Motiv", items: ["light", "dark"], dynamicTitle: true },
    },
  },
  initialGlobals: { theme: "dark" },
  decorators: [
    (Story, context) => {
      document.documentElement.dataset.theme = context.globals.theme === "light" ? "light" : "dark";
      return Story();
    },
  ],
};

export default preview;
