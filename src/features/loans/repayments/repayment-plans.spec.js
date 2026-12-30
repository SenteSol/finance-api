import { expect } from 'chai';
import dayjs from 'dayjs';
import { BaseTest } from '../../../test/base-test';
import User from '../../users/users.model';
import Finance from '../loans.model';
import { user3 } from '../../../test/mocks/users';

const clearDatabase = () =>
    Promise.all([User, Finance].map((m) => m.deleteMany({})));
const daysAgo = (days) => dayjs().subtract(days, 'day').format('YYYY-MM-DD');

describe('Repayment plans', () => {
    let token;
    const as = (method, url, body) =>
        BaseTest[method](url).set('Authorization', token).send(body);
    const addLoan = (overrides = {}) =>
        as('post', 'finance', {
            client: 'Acme',
            amount: 900,
            currency: 'USD',
            rate: 10,
            dateDisbursed: daysAgo(40),
            ...overrides,
        });
    const plan = { instalments: 3, frequency: 'monthly' };
    const reload = (loanId) => Finance.findOne({ loanId }).lean();

    beforeEach(async () => {
        await clearDatabase();
        const { body } = await BaseTest.post('auth').send({
            ...user3,
            email: 'owner@example.com',
        });
        token = body.token;
    });
    after(clearDatabase);

    it('starts from the day the loan was given', async () => {
        const { body } = await addLoan({ repaymentPlan: plan });
        const { repaymentPlan } = await reload(body.loan.loanId);
        expect(repaymentPlan).to.deep.equal({
            ...plan,
            startDate: daysAgo(40),
            principal: '$900.00',
            interest: '$0.00',
        });
    });

    it('shows the due date and what is late in lists, and the schedule on a loan', async () => {
        const { loanId } = (await addLoan({ repaymentPlan: plan })).body.loan;
        const late = {
            dueDate: daysAgo(-50),
            daysLate: 10,
            amountLate: '$390.00',
        };
        for (const url of [
            'finance',
            'finance/manager/email',
            'finance/manager/email?page=1',
        ]) {
            const { body } = await as('get', url);
            expect((body.items ?? body)[0]).to.deep.include(late);
        }
        const { body } = await as('get', `finance/${loanId}`);
        expect(body).to.deep.include(late);
        expect(body.schedule).to.have.length(3);
    });

    it('leaves loans without a plan as they were', async () => {
        const { loanId } = (await addLoan()).body.loan;
        const { body } = await as('get', `finance/${loanId}`);
        expect(body).to.not.have.any.keys(
            'dueDate',
            'daysLate',
            'repaymentPlan'
        );
        expect(body.schedule).to.deep.equal([]);
    });

    it('sets a plan on the principal left without touching the balance', async () => {
        const { loanId } = (await addLoan()).body.loan;
        await as('post', `payment/${loanId}`, {
            amount: 290,
            datePaid: daysAgo(0),
            currency: 'USD',
        });
        const before = await reload(loanId);
        const response = await as('put', `finance/${loanId}`, {
            repaymentPlan: { ...plan, startDate: daysAgo(0) },
        });
        expect(response.status).to.equal(201);
        const { repaymentPlan, ...after } = await reload(loanId);
        expect(after).to.deep.equal(before);
        expect(repaymentPlan).to.deep.equal({
            ...plan,
            startDate: daysAgo(0),
            principal: '$700.00',
            interest: '$0.00',
        });
    });

    it('makes interest that is already unpaid due first', async () => {
        const { loanId } = (await addLoan()).body.loan;
        await as('put', `finance/${loanId}`, {
            repaymentPlan: { ...plan, startDate: daysAgo(0) },
        });
        const { body } = await as('get', `finance/${loanId}`);
        // $90 already unpaid, and $90 more charged in 20 days
        expect(body.schedule[0]).to.include({
            principal: '$300.00',
            interest: '$180.00',
            status: 'upcoming',
        });
        expect(body.daysLate).to.equal(0);
    });

    it('follows the loan when its amount or start is corrected', async () => {
        const { loanId } = (await addLoan({ repaymentPlan: plan })).body.loan;
        await as('put', `finance/${loanId}`, {
            amount: 600,
            dateDisbursed: daysAgo(20),
        });
        expect((await reload(loanId)).repaymentPlan).to.include({
            startDate: daysAgo(20),
            principal: '$600.00',
        });
    });

    it('rejects plans that make no sense', async () => {
        const { loanId } = (await addLoan()).body.loan;
        for (const repaymentPlan of [
            { instalments: 3 },
            { frequency: 'weekly' },
            { ...plan, instalments: 0 },
            { ...plan, instalments: 521 },
            { ...plan, frequency: 'hourly' },
            { ...plan, startDate: 'someday' },
            { ...plan, startDate: daysAgo(41) },
        ]) {
            const { status } = await as('put', `finance/${loanId}`, {
                repaymentPlan,
            });
            expect(status, JSON.stringify(repaymentPlan)).to.equal(400);
        }
        expect(await reload(loanId)).to.not.have.property('repaymentPlan');
    });

    it('rejects a plan that starts before the loan', async () => {
        const early = { ...plan, startDate: daysAgo(41) };
        expect((await addLoan({ repaymentPlan: early })).status).to.equal(400);
        const { loanId } = (await addLoan()).body.loan;
        const { status } = await as('put', `finance/${loanId}`, {
            repaymentPlan: early,
        });
        expect(status).to.equal(400);
        expect(await reload(loanId)).to.not.have.property('repaymentPlan');
    });

    it('rejects a loan moved to the future', async () => {
        const { loanId } = (await addLoan()).body.loan;
        const { status } = await as('put', `finance/${loanId}`, {
            dateDisbursed: '2999-01-01',
        });
        expect(status).to.equal(400);
        expect((await reload(loanId)).dateDisbursed).to.equal(daysAgo(40));
    });
});
