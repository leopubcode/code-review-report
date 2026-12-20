import { createHmac } from "node:crypto";
import { env } from "../server/env";

// Discount codes look like "SPRING20-3f9a1c": a percentage and a signature.
export class DiscountService {
  percentOff(code: string | undefined): number {
    if (!code) return 0;
    const [name, signature] = code.split("-");
    const expected = createHmac("sha256", env.discountSecret).update(name).digest("hex").slice(0, 6);
    if (signature !== expected) return 0;
    // FIXME: codes never expire
    return Number(/\d+$/.exec(name)?.[0] ?? 0);
  }

  apply(totalCents: number, code: string | undefined): number {
    return Math.round(totalCents * (1 - this.percentOff(code) / 100));
  }
}
