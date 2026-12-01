import { describe, it, expect } from 'vitest';
import { DecimalString, PositiveDecimal, NonNegativeDecimal } from '../src/index.js';

// QA fix: sinal/valor verificado em string, SEM converter para Number (sem float).
describe('schemas decimal sem float', () => {
  it('aceita string decimal válida', () => {
    expect(DecimalString.safeParse('123.45').success).toBe(true);
    expect(DecimalString.safeParse('-0.001').success).toBe(true);
    expect(DecimalString.safeParse('0').success).toBe(true);
  });
  it('rejeita float não-string, notação exponencial, NaN, Infinity, vírgula', () => {
    expect(DecimalString.safeParse(1.1).success).toBe(false); // número, não string
    expect(DecimalString.safeParse('1e3').success).toBe(false);
    expect(DecimalString.safeParse('NaN').success).toBe(false);
    expect(DecimalString.safeParse('Infinity').success).toBe(false);
    expect(DecimalString.safeParse('1,5').success).toBe(false);
    expect(DecimalString.safeParse('').success).toBe(false);
  });

  it('PositiveDecimal: >0 sem float; rejeita zeros e negativos; aceita valores minúsculos', () => {
    expect(PositiveDecimal.safeParse('0').success).toBe(false);
    expect(PositiveDecimal.safeParse('0.000').success).toBe(false);
    expect(PositiveDecimal.safeParse('-1').success).toBe(false);
    expect(PositiveDecimal.safeParse('-0.5').success).toBe(false);
    expect(PositiveDecimal.safeParse('0.0001').success).toBe(true);
    expect(PositiveDecimal.safeParse('100000000000000000000').success).toBe(true);
    // valor minúsculo que Number() arredondaria para 0 (underflow) ainda é >0 em decimal exato
    expect(PositiveDecimal.safeParse(`0.${'0'.repeat(400)}1`).success).toBe(true);
    // '-0' não é negativo, mas também não é >0
    expect(PositiveDecimal.safeParse('-0').success).toBe(false);
  });

  it('NonNegativeDecimal: >=0 sem float; -0 ok; negativo real rejeita', () => {
    expect(NonNegativeDecimal.safeParse('0').success).toBe(true);
    expect(NonNegativeDecimal.safeParse('-0').success).toBe(true); // -0 == 0
    expect(NonNegativeDecimal.safeParse('-0.000').success).toBe(true);
    expect(NonNegativeDecimal.safeParse('-0.01').success).toBe(false);
    expect(NonNegativeDecimal.safeParse('5').success).toBe(true);
  });
});
