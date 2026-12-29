import { describe, expect, it } from "vitest";
import { add, average, clamp, roundTo, sub, sum } from "../src/math";

describe("Math utilities", () => {
  it.each([
    [2, 3, 5],
    [-2, -3, -5],
    [5, -3, 2],
    [-5, 3, -2],
    [0, 5, 5],
    [5, 0, 5],
    [0, 0, 0],
    [Number.MAX_SAFE_INTEGER, 1, 9007199254740992],
    [Infinity, 5, Infinity],
    [Infinity, Infinity, Infinity],
    [-Infinity, Infinity, NaN],
    [NaN, 5, NaN],
    [5, NaN, NaN],
  ])("add(%s, %s) = %s", (a, b, expected) => {
    expect(add(a, b)).toBe(expected);
  });

  it.each([
    [5, 3, 2],
    [-5, -3, -2],
    [5, -3, 8],
    [-5, 3, -8],
    [5, 0, 5],
    [0, 5, -5],
    [0, 0, 0],
    [Number.MAX_SAFE_INTEGER, 1, 9007199254740990],
    [Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER, 0],
  ])("sub(%s, %s) = %s", (a, b, expected) => {
    expect(sub(a, b)).toBe(expected);
  });

  it.each<[number[], number]>([
    [[1, 2, 3, 4, 5], 15],
    [[-1, -2, -3], -6],
    [[1, -2, 3, -4], -2],
    [[], 0],
    [[42], 42],
  ])("sum(%j) = %s", (values, expected) => {
    expect(sum(values)).toBe(expected);
  });

  it.each<[number[], number]>([
    [[1, 2, 3, 4, 5], 3],
    [[], 0],
    [[42], 42],
    [[1, 2], 1.5],
    [[-5, 5], 0],
  ])("average(%j) = %s", (values, expected) => {
    expect(average(values)).toBe(expected);
  });

  it("読み取り専用のタプルも集計できる", () => {
    const values = [1, 2, 3] as const;
    expect(sum(values)).toBe(6);
    expect(average(values)).toBe(2);
  });

  it("小数の加減算と合計は浮動小数点の誤差を許容する", () => {
    expect(add(1.5, 2.3)).toBeCloseTo(3.8);
    expect(add(0.1, 0.2)).toBeCloseTo(0.3, 15);
    expect(sub(3.8, 1.5)).toBeCloseTo(2.3);
    expect(sub(0.3, 0.1)).toBeCloseTo(0.2, 15);
    expect(sum([0.1, 0.2, 0.3])).toBeCloseTo(0.6);
  });

  it.each([
    [5, 0, 10, 5],
    [-5, 0, 10, 0],
    [15, 0, 10, 10],
    [5, 3, 3, 3],
    [-10, -5, 0, -5],
    [-3, -5, 0, -3],
    [5, -5, 0, 0],
    [3.5, 1, 5, 3.5],
    [0.5, 1, 5, 1],
    [10.5, 1, 5, 5],
  ])("clamp(%s, %s, %s) = %s", (value, min, max, expected) => {
    expect(clamp(value, min, max)).toBe(expected);
  });

  describe("roundTo", () => {
    it("should round to the specified number of decimal places", () => {
      expect(roundTo(1.23456, 2)).toBe(1.23);
      expect(roundTo(1.23456, 3)).toBe(1.235);
      expect(roundTo(1.23456, 0)).toBe(1);
    });

    it("should handle rounding up", () => {
      expect(roundTo(2.5, 0)).toBe(3);
      expect(roundTo(2.555, 2)).toBe(2.56);
    });

    it("rounds decimal ties towards positive infinity, including exponent notation", () => {
      expect(roundTo(1.005, 2)).toBe(1.01);
      expect(roundTo(-1.005, 2)).toBe(-1);
      expect(roundTo(1.25e-7, 8)).toBe(1.3e-7);
      expect(roundTo(125, -1)).toBe(130);
      expect(roundTo(-0.01, 1)).toBe(-0);
      expect(roundTo(1e308, 2)).toBe(1e308);
      expect(() => roundTo(1, 1.5)).toThrow(RangeError);
    });

    it("十進表記の丸め対象を二重に丸めず、桁上がりと符号を保持する", () => {
      expect(roundTo(12345678901234.564, 2)).toBe(12345678901234.56);
      expect(roundTo(12.345678901234544, 14)).toBe(12.34567890123454);
      expect(roundTo(-12345678901234.566, 2)).toBe(-12345678901234.57);
      expect(roundTo(-1.00501, 2)).toBe(-1.01);
      expect(roundTo(9.995, 2)).toBe(10);
      expect(roundTo(500, -3)).toBe(1000);
      expect(roundTo(-500, -3)).toBe(-0);
      expect(roundTo(-5e-324, 323)).toBe(-0);
      expect(roundTo(5e-324, 323)).toBe(1e-323);
      expect(roundTo(-1, Number.MIN_SAFE_INTEGER)).toBe(-0);
      expect(roundTo(1, Number.MIN_SAFE_INTEGER)).toBe(0);
      expect(roundTo(1, Number.MAX_SAFE_INTEGER)).toBe(1);
    });

    it("should handle integer values", () => {
      expect(roundTo(42, 0)).toBe(42);
      expect(roundTo(42, 2)).toBe(42);
    });

    it("should handle negative numbers", () => {
      expect(roundTo(-Math.PI, 2)).toBe(-3.14);
      expect(roundTo(-2.5, 0)).toBe(-2);
    });

    it("should handle zero", () => {
      expect(roundTo(0, 2)).toBe(0);
    });
  });
});
