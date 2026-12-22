import { describe, expect, it } from "vitest";
import { allocate, computeBalances, settleUp, splitEvenly } from "@/lib/ledger/balances";
import { cashAppLink, cleanHandle, payLinks, payPalLink, venmoLink } from "@/lib/payments/links";

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

describe("ledger", () => {
  it("splits evenly with the leftover cents to the first people", () => {
    expect(splitEvenly(1000, ["a", "b", "c"]).map((s) => s.shareMinor)).toEqual([334, 333, 333]);
    expect(allocate(100, [{ id: "a", weight: 1 }, { id: "b", weight: 1 }, { id: "c", weight: 1 }]).get("a")).toBe(34);
  });

  it("balances a cabin, a grocery run and a payment, and settles in few transfers", () => {
    const b = computeBalances({
      members: ["ana", "ben", "cy", "dee"],
      expenses: [
        { paidBy: "ana", amountMinor: 120000, shares: splitEvenly(120000, ["ana", "ben", "cy", "dee"]) },
        { paidBy: "ben", amountMinor: 20000, shares: splitEvenly(20000, ["ana", "ben", "cy", "dee"]) },
      ],
      payments: [{ from: "cy", to: "ana", amountMinor: 35000 }],
    });
    const by = Object.fromEntries(b.map((x) => [x.userId, x]));
    expect(by.ana.netMinor).toBe(120000 - 35000 - 35000);
    expect(by.cy.netMinor).toBe(0);
    expect(sum(b.map((x) => x.netMinor))).toBe(0);
    const t = settleUp(b);
    expect(t).toEqual([
      { from: "dee", to: "ana", amountMinor: 35000 },
      { from: "ben", to: "ana", amountMinor: 15000 },
    ]);
  });

  it("someone covering a partner takes on their whole share, including chains", () => {
    const b = computeBalances({
      members: ["ana", "ben", "cy"],
      expenses: [{ paidBy: "ana", amountMinor: 30000, shares: splitEvenly(30000, ["ana", "ben", "cy"]) }],
      covers: [{ coveredId: "cy", payerId: "ben" }],
    });
    const by = Object.fromEntries(b.map((x) => [x.userId, x]));
    expect(by.cy.owesMinor).toBe(0);
    expect(by.ben.owesMinor).toBe(20000);
    expect(by.cy.ownShareMinor).toBe(10000);
    const loop = computeBalances({ members: ["a", "b"], expenses: [{ paidBy: "a", amountMinor: 200, shares: splitEvenly(200, ["a", "b"]) }], covers: [{ coveredId: "a", payerId: "b" }, { coveredId: "b", payerId: "a" }] });
    expect(loop.map((x) => x.owesMinor)).toEqual([100, 100]);
  });

  it("organizer sponsorship lowers everyone else's share in proportion, never below zero", () => {
    const b = computeBalances({
      members: ["org", "a", "b"],
      expenses: [{ paidBy: "org", amountMinor: 90000, shares: splitEvenly(90000, ["org", "a", "b"]) }],
      sponsorships: [{ sponsorId: "org", amountMinor: 50000 }],
    });
    const by = Object.fromEntries(b.map((x) => [x.userId, x]));
    expect(by.a.owesMinor).toBe(5000);
    expect(by.b.owesMinor).toBe(5000);
    expect(by.org.owesMinor).toBe(80000);
    expect(sum(b.map((x) => x.netMinor))).toBe(0);
    const big = computeBalances({ members: ["org", "a"], expenses: [{ paidBy: "org", amountMinor: 1000, shares: splitEvenly(1000, ["org", "a"]) }], sponsorships: [{ sponsorId: "org", amountMinor: 999999 }] });
    expect(big.find((x) => x.userId === "a")!.owesMinor).toBe(0);
  });
});

describe("pay links (one file)", () => {
  it("builds Venmo, Cash App and PayPal.me links with the amount", () => {
    expect(venmoLink("Priya-Shah", 12050, "Tahoe cabin")).toBe("https://venmo.com/Priya-Shah?txn=pay&amount=120.50&note=Tahoe%20cabin");
    expect(cashAppLink("priya", 12050)).toBe("https://cash.app/$priya/120.50");
    expect(payPalLink("priyashah", 12050, "USD")).toBe("https://www.paypal.me/priyashah/120.50USD");
    expect(payPalLink("kenji", 9600, "JPY")).toBe("https://www.paypal.me/kenji/9600JPY");
  });
  it("offers only the payee's apps, and Venmo and Cash App only in USD", () => {
    expect(payLinks({ venmo: "Priya-Shah", paypal: "priyashah" }, 100, "USD", "x").map((l) => l.method)).toEqual(["venmo", "paypal"]);
    expect(payLinks({ venmo: "Priya-Shah", cashapp: "priya", paypal: "p" }, 100, "EUR", "x").map((l) => l.method)).toEqual(["paypal"]);
  });
  it("cleans typed handles and rejects junk", () => {
    expect(cleanHandle("venmo", "@Priya-Shah")).toBe("Priya-Shah");
    expect(cleanHandle("venmo", "https://venmo.com/u/Priya-Shah")).toBe("Priya-Shah");
    expect(cleanHandle("cashapp", "$priya")).toBe("priya");
    expect(cleanHandle("paypal", "paypal.me/priyashah")).toBe("priyashah");
    expect(cleanHandle("venmo", "<script>")).toBeNull();
    expect(cleanHandle("cashapp", "4111 1111 1111 1111")).toBeNull();
  });
});
