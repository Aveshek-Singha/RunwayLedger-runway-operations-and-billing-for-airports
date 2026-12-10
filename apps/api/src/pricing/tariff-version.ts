export type TariffVersionWindow = {
  effectiveFrom: Date;
  effectiveTo: Date | null;
};

/** A Tariff version covers its start instant up to, but excluding, its end instant. */
export function findTariffVersion<T extends TariffVersionWindow>(
  versions: readonly T[],
  happenedAt: Date,
): T | undefined {
  const at = happenedAt.getTime();
  let latest: T | undefined;
  for (const version of versions) {
    if (
      version.effectiveFrom.getTime() <= at &&
      (version.effectiveTo === null || at < version.effectiveTo.getTime()) &&
      (latest === undefined || version.effectiveFrom > latest.effectiveFrom)
    ) {
      latest = version;
    }
  }
  return latest;
}
