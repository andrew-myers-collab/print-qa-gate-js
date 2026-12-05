"use strict";
// Number formatting that matches the C-style and Python-style text of the original.

// Fixed-point text like "%.Nf". An exact tie rounds to the even digit.
function fixed(x, digits) {
  if (Object.is(x, -0)) return "-" + (0).toFixed(digits);
  const a = Math.abs(x);
  const tailLen = 40;
  const exact = a.toFixed(Math.min(digits + tailLen, 100));
  const tail = exact.slice(exact.length - tailLen);
  let text = a.toFixed(digits);
  if (tail === "5" + "0".repeat(tailLen - 1)) {
    const head = exact.slice(0, exact.length - tailLen);
    const last = Number(head[head.length - 1]);
    if (last % 2 === 0) text = head; // toFixed rounds a tie up; keep the even head instead
  }
  return (x < 0 ? "-" : "") + text;
}

// Like Python round(x, digits): a float with the exact decimal rounding.
function round(x, digits) {
  return Number(fixed(x, digits));
}

// Round half to even, like Python round(x) for one number.
function roundHalfEven(x) {
  const f = Math.floor(x);
  const d = x - f;
  if (d < 0.5) return f;
  if (d > 0.5) return f + 1;
  return f % 2 === 0 ? f : f + 1;
}

function stripZeros(s) {
  return s.includes(".") ? s.replace(/0+$/, "").replace(/\.$/, "") : s;
}

function exponentText(e) {
  return (e < 0 ? "-" : "+") + String(Math.abs(e)).padStart(2, "0");
}

// Text like "%g" (6 significant digits).
function g(x) {
  if (x === 0) return Object.is(x, -0) ? "-0" : "0";
  const a = Math.abs(x);
  const sign = x < 0 ? "-" : "";
  const [mantissa, exp] = a.toExponential(5).split("e");
  const e = Number(exp);
  if (e < -4 || e >= 6) return sign + stripZeros(mantissa) + "e" + exponentText(e);
  return sign + stripZeros(a.toFixed(5 - e));
}

// Text like Python repr(float).
function repr(x) {
  if (x === 0) return Object.is(x, -0) ? "-0.0" : "0.0";
  const a = Math.abs(x);
  const sign = x < 0 ? "-" : "";
  if (a >= 1e-4 && a < 1e16) {
    const s = String(a);
    return sign + (s.includes(".") ? s : s + ".0");
  }
  const [mantissa, exp] = a.toExponential().split("e");
  return sign + mantissa + "e" + exponentText(Number(exp));
}

// Python float(text) for plain decimal numbers. Returns null for anything else.
function parseFloatText(text) {
  const t = text.trim();
  if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(t)) return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

module.exports = { fixed, round, roundHalfEven, g, repr, parseFloatText };
