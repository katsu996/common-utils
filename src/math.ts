export function add(a: number, b: number): number {
  return a + b;
}

export function sub(a: number, b: number): number {
  return a - b;
}

export function sum(values: readonly number[]): number {
  return values.reduce((acc, v) => acc + v, 0);
}

export function average(values: readonly number[]): number {
  if (values.length === 0) {
    return 0;
  }
  return sum(values) / values.length;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export function roundTo(value: number, decimals: number): number {
  if (!Number.isSafeInteger(decimals)) throw new RangeError("decimals must be a safe integer");
  if (!Number.isFinite(value) || value === 0) return value;
  // 途中で number に戻すと、丸め位置の直前で 0.4 が 0.5 になる場合がある。
  const [mantissa = "", exponent = "0"] = String(Math.abs(value)).split("e");
  const [whole = "", fraction = ""] = mantissa.split(".");
  const digits = whole + fraction;
  const cut = whole.length + Number(exponent) + decimals;
  if (cut >= digits.length) return value;
  if (cut < 0) return value < 0 ? -0 : 0;

  const discarded = digits.slice(cut);
  const half = "5".padEnd(discarded.length, "0");
  const up = discarded > half || (discarded === half && value > 0);
  const rounded = BigInt(digits.slice(0, cut)) + (up ? 1n : 0n);
  return Number(`${value < 0 ? "-" : ""}${rounded}e${-decimals}`);
}
