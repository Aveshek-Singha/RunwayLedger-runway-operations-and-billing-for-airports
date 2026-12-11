/** Fixed sample ids in UUID v4 shape, so contract schemas that expect UUIDs accept them. */
export const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
