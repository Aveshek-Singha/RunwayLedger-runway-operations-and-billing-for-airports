import { NotFoundException } from "@nestjs/common";

/**
 * Whether a pricing failure is permanent, and so must not be retried.
 *
 * A pricing job whose Airport or Invoice has been deleted is finished work: the row it
 * refers to is gone, so no retry can ever price it. Retrying it forever would occupy the
 * worker and starve valid pricing work queued behind it.
 */
export function isPermanentPricingFailure(error: unknown): boolean {
  return error instanceof NotFoundException;
}
