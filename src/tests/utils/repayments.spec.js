import { expect } from 'chai';
import dayjs from 'dayjs';
import { buildSchedule, summariseRepayment } from '../../utils/repayments';

const daysAgo = (days) => dayjs().subtract(days, 'day').format('YYYY-MM-DD');

// $900 at 10%, paid back in three monthly repayments
const createLoan = (startedDaysAgo, overrides = {}) => ({
    amount: '$900.00',
    pendingPrinciple: '$900.00',
    interestAmount: '$0.00',
    totalOwed: '$900.00',
    rate: '10%',
    months: 0,
    dateDisbursed: daysAgo(startedDaysAgo),
    dateUpdated: daysAgo(startedDaysAgo),
    repaymentPlan: {
        instalments: 3,
        frequency: 'monthly',
        startDate: daysAgo(startedDaysAgo),
        principal: '$900.00',
        interest: '$0.00',
    },
    ...overrides,
});

const statuses = (loan) => buildSchedule(loan).map(({ status }) => status);

describe('Repayment schedules', () => {
    it('is empty without a plan', () => {
        const loan = createLoan(10, { repaymentPlan: undefined });
        expect(buildSchedule(loan)).to.deep.equal([]);
        expect(summariseRepayment(loan)).to.deep.equal({});
    });

    it('splits the principal and adds the interest due by each date', () => {
        expect(buildSchedule(createLoan(0))).to.deep.equal(
            [
                [30, '$300.00', '$90.00', '$390.00'],
                [60, '$300.00', '$60.00', '$360.00'],
                [90, '$300.00', '$30.00', '$330.00'],
            ].map(([days, principal, interest, total], i) => ({
                number: i + 1,
                dueDate: daysAgo(-days),
                principal,
                interest,
                total,
                status: 'upcoming',
            }))
        );
    });

    it('charges interest in the week it falls due', () => {
        const loan = createLoan(0);
        loan.repaymentPlan.frequency = 'weekly';
        loan.repaymentPlan.instalments = 6;
        const schedule = buildSchedule(loan);
        expect(schedule[4].dueDate).to.equal(daysAgo(-35));
        expect(schedule.map(({ interest }) => interest)).to.deep.equal([
            '$0.00',
            '$0.00',
            '$0.00',
            '$0.00',
            '$30.00',
            '$0.00',
        ]);
    });

    it('splits amounts that do not divide evenly without losing cents', () => {
        const loan = createLoan(0, { rate: '0%' });
        loan.repaymentPlan.principal = '$100.00';
        expect(
            buildSchedule(loan).map(({ principal }) => principal)
        ).to.deep.equal(['$33.33', '$33.34', '$33.33']);
    });

    it('is not late on the due date itself', () => {
        const loan = createLoan(30);
        expect(summariseRepayment(loan)).to.deep.equal({
            dueDate: daysAgo(-60),
            daysLate: 0,
            amountLate: '$0.00',
            nextDueDate: daysAgo(0),
            amountDue: '$390.00',
        });
    });

    it('counts unpaid principal and interest from the day after', () => {
        const loan = createLoan(35, {
            totalOwed: '$990.00',
            dateUpdated: daysAgo(5),
            months: 1,
        });
        expect(summariseRepayment(loan)).to.include({
            daysLate: 5,
            amountLate: '$390.00',
        });
        expect(statuses(loan)).to.deep.equal(['late', 'upcoming', 'upcoming']);
    });

    it('counts from the oldest missed repayment, not from paid ones', () => {
        const loan = createLoan(65, {
            pendingPrinciple: '$600.00',
            totalOwed: '$660.00',
            dateUpdated: daysAgo(5),
            months: 2,
        });
        expect(summariseRepayment(loan)).to.include({
            daysLate: 5,
            amountLate: '$360.00',
        });
        expect(statuses(loan)).to.deep.equal(['paid', 'late', 'upcoming']);
    });

    it('is late when only the interest is missing', () => {
        const loan = createLoan(65, {
            pendingPrinciple: '$300.00',
            totalOwed: '$330.00',
            dateUpdated: daysAgo(5),
            months: 2,
        });
        expect(summariseRepayment(loan)).to.include({
            daysLate: 5,
            amountLate: '$30.00',
        });
    });

    it('leaves out interest that is due with a later repayment', () => {
        const loan = createLoan(31, {
            pendingPrinciple: '$500.00',
            totalOwed: '$550.00',
            dateUpdated: daysAgo(1),
            months: 1,
        });
        loan.repaymentPlan = {
            ...loan.repaymentPlan,
            frequency: 'weekly',
            instalments: 9,
        };
        expect(summariseRepayment(loan).daysLate).to.equal(0);
        expect(statuses(loan).slice(0, 5)).to.deep.equal([
            'paid',
            'paid',
            'paid',
            'paid',
            'upcoming',
        ]);
    });

    it('counts everything as late once the last date has passed', () => {
        const loan = createLoan(130, {
            pendingPrinciple: '$300.00',
            totalOwed: '$360.00',
            dateUpdated: daysAgo(10),
            months: 4,
        });
        expect(summariseRepayment(loan)).to.include({
            daysLate: 40,
            amountLate: '$360.00',
        });
    });

    it('is never late once it is cleared', () => {
        const loan = createLoan(130, {
            pendingPrinciple: '$0.00',
            totalOwed: '$0.00',
            dateCleared: daysAgo(1),
        });
        expect(summariseRepayment(loan).daysLate).to.equal(0);
        expect(statuses(loan)).to.deep.equal(['paid', 'paid', 'paid']);
    });

    it('marks repayments made ahead of time as paid', () => {
        const loan = createLoan(10, {
            pendingPrinciple: '$300.00',
            totalOwed: '$300.00',
        });
        expect(statuses(loan)).to.deep.equal(['paid', 'paid', 'upcoming']);
    });
});
