import {fileURLToPath} from 'node:url'

// Only the application supplies UI classes. A test file in engine/ or a
// new company guide alongside the source must not change shipped styles.
const config = {
  plugins: {
    "@tailwindcss/postcss": {base:fileURLToPath(new URL('.',import.meta.url))},
  },
};

export default config;
