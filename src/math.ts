export function add(a: number, b: number): number {
  return a + b;
}

export function sub(a: number, b: number): number {
  return a - b;
}

export function sum(values: number[]): number {
  return values.reduce((acc, v) => acc + v, 0);
}

export function average(values: number[]): number {
  if (values.length === 0) {
    return 0;
  }
  return sum(values) / values.length;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

// 1.005 * 100 のような二進浮動小数点の誤差を避け、指数表記にも対応する。
function shiftDecimal(value: number, places: number): number {
  const [digits, exponent = "0"] = String(value).split("e");
  return Number(`${digits}e${Number(exponent) + places}`);
}

export function roundTo(value: number, decimals: number): number {
  if (!Number.isSafeInteger(decimals)) throw new RangeError("decimals must be a safe integer");
  if (!Number.isFinite(value) || value === 0) return value;
  const shifted = shiftDecimal(value, decimals);
  if (Math.abs(shifted) > Number.MAX_SAFE_INTEGER) return value;
  const rounded = Math.round(shifted);
  return rounded === 0 ? rounded : shiftDecimal(rounded, -decimals);
}
