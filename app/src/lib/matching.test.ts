import { describe, expect, it } from 'vitest';
import { adjustCount, fitOf, patternWeight, sizeChangePct, weightFromGauge } from './matching';

describe('stash ↔ pattern', () => {
	it('guesses the weight from the gauge', () => {
		expect(weightFromGauge(22)).toBe('dk');
		expect(weightFromGauge(28)).toBe('fingering');
		expect(weightFromGauge(17)).toBe('aran');
		expect(weightFromGauge(null)).toBeNull();
		expect(patternWeight({ yarnWeight: 'DK', gaugeStitches: 28 })).toBe('dk');
		expect(patternWeight({ yarnWeight: null, gaugeStitches: 28 })).toBe('fingering');
	});

	it('tells how a stash yarn fits', () => {
		const pull = { yarnWeight: 'dk', yardageRequired: 1000 };
		expect(fitOf(pull, { weightCategory: 'dk', yardsPerSkein: 100, skeins: 11 })).toEqual({ fit: 'yes', meters: 1100 });
		expect(fitOf(pull, { weightCategory: 'dk', yardsPerSkein: 100, skeins: 4 })).toEqual({ fit: 'short', meters: 400 });
		expect(fitOf(pull, { weightCategory: 'worsted', yardsPerSkein: 100, skeins: 20 })?.fit).toBe('close');
		expect(fitOf(pull, { weightCategory: 'lace', yardsPerSkein: 400, skeins: 5 })).toBeNull();
		expect(fitOf(pull, { weightCategory: 'dk', yardsPerSkein: null, skeins: 3 })?.fit).toBe('close');
		expect(fitOf({ yarnWeight: null, gaugeStitches: null }, { weightCategory: 'dk', yardsPerSkein: 100, skeins: 1 })).toBeNull();
	});
});

describe('gauge calculator', () => {
	it('adjusts the counts to my gauge', () => {
		expect(adjustCount(100, 22, 20)).toBe(91);
		expect(adjustCount(100, 22, 24)).toBe(109);
		expect(adjustCount(100, 0, 24)).toBe(100);
	});
	it('says how much the size changes', () => {
		expect(sizeChangePct(22, 20)).toBe(10);
		expect(sizeChangePct(22, 24)).toBe(-8);
	});
});
