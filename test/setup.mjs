// Lastes før enhetstestene (npm test): peker «cloudflare:workers» til en erstatning, så Workeren kan importeres i Node.
import { register } from "node:module";

register(
  "data:text/javascript," +
    encodeURIComponent(`
      export async function resolve(specifier, context, next) {
        if (specifier === "cloudflare:workers") return { url: ${JSON.stringify(new URL("./stubs/cloudflare-workers.js", import.meta.url).href)}, shortCircuit: true };
        return next(specifier, context);
      }`),
);
