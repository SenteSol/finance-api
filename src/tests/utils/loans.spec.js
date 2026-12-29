import { expect } from 'chai';
import dayjs from 'dayjs';
import {
    completedPeriods,
    currencyOf,
    getCurrencyPrice,
    parseAmount,
} from '../../utils/loans';

const daysAgo = (days) =>
    dayjs().subtract(days, 'day').format('YYYY-MM-DD');

describe('Loan money helpers', () => {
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

    it('counts only completed 30 day periods', () => {
        expect(completedPeriods(daysAgo(0))).to.equal(0);
        expect(completedPeriods(daysAgo(29))).to.equal(0);
        expect(completedPeriods(daysAgo(30))).to.equal(1);
        expect(completedPeriods(daysAgo(730))).to.equal(24);
    });
});
