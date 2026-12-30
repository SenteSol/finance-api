import { expect } from 'chai';
import { currencyOf, getCurrencyPrice, parseAmount } from './money';

describe('Money helpers', () => {
    it('round-trips every supported currency, keeping the cents', () => {
        ['USD', 'UGX', 'EUR'].forEach((currency) => {
            const formatted = getCurrencyPrice(currency, 1234567.89);
            expect(parseAmount(formatted)).to.equal(1234567.89);
            expect(currencyOf(formatted)).to.equal(currency);
        });
    });

    it('reads legacy amounts stored without a currency symbol', () => {
        expect(parseAmount('50')).to.equal(50);
    });
});
