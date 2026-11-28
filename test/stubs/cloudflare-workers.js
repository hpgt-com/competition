// Erstatning for «cloudflare:workers» i enhetstestene, som kjører i Node uten workerd. Bare det koden arver fra.
export class DurableObject {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
  }
}
