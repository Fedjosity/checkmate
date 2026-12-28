import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";

const eslintConfig = [
  ...nextCoreWebVitals,
  ...nextTypescript,
  {
    rules: {
      "no-console": "error",
      "no-debugger": "error",
      "no-empty": "error",
      eqeqeq: ["error", "always"],
    },
  },
];

export default eslintConfig;
