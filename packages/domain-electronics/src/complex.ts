export interface ComplexValue {
  re: number;
  im: number;
}

export function complex(re: number, im = 0): ComplexValue {
  return { re, im };
}

export function add(a: ComplexValue, b: ComplexValue): ComplexValue {
  return { re: a.re + b.re, im: a.im + b.im };
}

export function subtract(a: ComplexValue, b: ComplexValue): ComplexValue {
  return { re: a.re - b.re, im: a.im - b.im };
}

export function multiply(a: ComplexValue, b: ComplexValue): ComplexValue {
  return {
    re: a.re * b.re - a.im * b.im,
    im: a.re * b.im + a.im * b.re,
  };
}

export function divide(a: ComplexValue, b: ComplexValue): ComplexValue {
  const denominator = b.re * b.re + b.im * b.im;
  if (denominator === 0) throw new Error('Division par une impédance nulle');
  return {
    re: (a.re * b.re + a.im * b.im) / denominator,
    im: (a.im * b.re - a.re * b.im) / denominator,
  };
}

export function conjugate(value: ComplexValue): ComplexValue {
  return { re: value.re, im: -value.im };
}

export function magnitude(value: ComplexValue): number {
  return Math.hypot(value.re, value.im);
}

export function isZero(value: ComplexValue, tolerance = 1e-12): boolean {
  return magnitude(value) <= tolerance;
}
