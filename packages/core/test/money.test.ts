import { describe, it, expect } from 'vitest';
import { D, add, sub, mul, round, toDb, money, qty, marginPct, ZERO } from '../src/index.js';

describe('dinheiro/quantidade decimal (sem float)', () => {
  it('0.1 + 0.2 == 0.3', () => { expect(add(D('0.1'), D('0.2')).toString()).toBe('0.3'); });
  it('não usa float interno', () => { expect(mul(D('1.005'), D('100')).toString()).toBe('100.5'); });
  it('rejeita número não finito', () => { expect(() => D(Infinity)).toThrow(); expect(() => D(NaN)).toThrow(); });
  it('arredonda HALF_EVEN escala 2', () => { expect(round(D('2.345'), 2).toString()).toBe('2.34'); expect(round(D('2.355'), 2).toString()).toBe('2.36'); });
  it('toDb sem exponencial', () => { expect(toDb(D('1e-7'), 6)).toBe('0.000000'); expect(toDb(D('1234567.891'), 2)).toBe('1234567.89'); });
  it('money/qty escala', () => { expect(money(D('1.005')).toString()).toBe('1'); expect(money(D('1.006')).toString()).toBe('1.01'); expect(qty(D('1.0000005')).toString()).toBe('1'); });
  it('margem', () => { expect(marginPct(D('8'), D('10'))?.toString()).toBe('20'); expect(marginPct(D('8'), D('0'))).toBeNull(); });
  it('ZERO', () => { expect(ZERO.toString()).toBe('0'); expect(sub(D('1'), D('1')).isZero()).toBe(true); });
});
