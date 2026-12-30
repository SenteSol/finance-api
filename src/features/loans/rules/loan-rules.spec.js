import { expect } from 'chai';
import dayjs from 'dayjs';
import { completedPeriods } from './loan-rules';

const daysAgo = (days) =>
    dayjs().subtract(days, 'day').format('YYYY-MM-DD');

describe('Loan rules', () => {
    it('counts only completed 30 day periods', () => {
        expect(completedPeriods(daysAgo(0))).to.equal(0);
        expect(completedPeriods(daysAgo(29))).to.equal(0);
        expect(completedPeriods(daysAgo(30))).to.equal(1);
        expect(completedPeriods(daysAgo(730))).to.equal(24);
    });
});
