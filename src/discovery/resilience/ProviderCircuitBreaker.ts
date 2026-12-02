import { logger } from '../../core/logger';

export interface CircuitBreakerOptions {
  failureThreshold?: number;
  cooldownPeriodMs?: number;
}

export class ProviderCircuitBreaker {
  private readonly failureThreshold: number;
  private readonly cooldownPeriodMs: number;
  private failures: Map<string, number> = new Map();
  private openUntil: Map<string, number> = new Map();

  constructor(options: CircuitBreakerOptions = {}) {
    this.failureThreshold = options.failureThreshold || 3;
    this.cooldownPeriodMs = options.cooldownPeriodMs || 30000; // 30s cooldown
  }

  public isAvailable(provider: string): boolean {
    const until = this.openUntil.get(provider);
    if (!until) return true;

    if (Date.now() >= until) {
      // Cooldown elapsed: half-open probe
      this.openUntil.delete(provider);
      this.failures.set(provider, 0);
      return true;
    }

    return false;
  }

  public recordSuccess(provider: string): void {
    this.failures.set(provider, 0);
    this.openUntil.delete(provider);
  }

  public recordFailure(provider: string, error?: string): void {
    const current = (this.failures.get(provider) || 0) + 1;
    this.failures.set(provider, current);

    if (current >= this.failureThreshold) {
      const until = Date.now() + this.cooldownPeriodMs;
      this.openUntil.set(provider, until);
      logger.warn(
        { provider, failures: current, cooldownMs: this.cooldownPeriodMs, error },
        'ProviderCircuitBreaker: Tripped circuit breaker for provider'
      );
    }
  }
}
