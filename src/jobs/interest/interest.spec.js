import { expect } from 'chai';
import dayjs from 'dayjs';
import '../../test/base-test';
import Finance from '../../features/loans/loans.model';
import { accrueInterest, runCron } from './interest';

const daysAgo = (days) => dayjs().subtract(days, 'day').format('YYYY-MM-DD');

const createLoan = (overrides = {}) =>
    Finance.create({
        loanId: 'loan-1',
        client: 'Test Client',
        managerEmail: 'manager@example.com',
        amount: '$1,000.00',
        pendingPrinciple: '$1,000.00',
        rate: '10%',
        dateDisbursed: daysAgo(30),
        months: 0,
        interestAmount: '$0.00',
        totalOwed: '$1,000.00',
        dateUpdated: daysAgo(30),
        ...overrides,
    });

const reload = () => Finance.findOne({ loanId: 'loan-1' });

describe('Interest cron job', () => {
    beforeEach(() => Finance.deleteMany({}));
    after(() => Finance.deleteMany({}));

    it("charges a due loan at the loan's own rate", async () => {
        await createLoan();
        expect(await accrueInterest()).to.equal(1);
        const loan = await reload();
        expect(loan.totalOwed).to.equal('$1,100.00');
        expect(loan.interestAmount).to.equal('$100.00');
        expect(loan.months).to.equal(1);
        expect(loan.dateUpdated).to.equal(daysAgo(0));
    });

    it('leaves a loan alone before 30 days have passed', async () => {
        await createLoan({ dateUpdated: daysAgo(29) });
        expect(await accrueInterest()).to.equal(0);
        expect((await reload()).totalOwed).to.equal('$1,000.00');
    });

    it('catches up on missed runs without shifting the due date', async () => {
        await createLoan({ dateUpdated: daysAgo(65) });
        await accrueInterest();
        const loan = await reload();
        expect(loan.totalOwed).to.equal('$1,200.00');
        expect(loan.months).to.equal(2);
        expect(loan.dateUpdated).to.equal(daysAgo(5));
    });

    it('charges once when several workers run at the same time', async () => {
        await createLoan();
        const charged = await Promise.all([1, 2, 3, 4].map(accrueInterest));
        expect(charged.reduce((sum, count) => sum + count)).to.equal(1);
        expect((await reload()).totalOwed).to.equal('$1,100.00');
    });

    it('charges interest on the pending principal, keeping cents', async () => {
        await createLoan({
            pendingPrinciple: '$333.33',
            totalOwed: '$333.33',
            rate: '2.5%',
        });
        await accrueInterest();
        expect((await reload()).totalOwed).to.equal('$341.66');
    });

    it('skips loans that are cleared or fully paid', async () => {
        await createLoan({ dateCleared: daysAgo(10) });
        await createLoan({
            loanId: 'loan-2',
            totalOwed: '$0.00',
            pendingPrinciple: '$0.00',
        });
        expect(await accrueInterest()).to.equal(0);
    });

    it('keeps going when one loan is unreadable', async () => {
        await createLoan({ loanId: 'broken', totalOwed: 'unknown' });
        await createLoan();
        expect(await accrueInterest()).to.equal(1);
        expect((await reload()).totalOwed).to.equal('$1,100.00');
    });

    it('catches up when the server starts', async () => {
        await createLoan();
        await runCron();
        expect((await reload()).totalOwed).to.equal('$1,100.00');
    });

    it('keeps the server up when a run fails', async () => {
        const { find } = Finance;
        Finance.find = () => Promise.reject(new Error('No database'));
        try {
            await runCron();
        } finally {
            Finance.find = find;
        }
    });
});
