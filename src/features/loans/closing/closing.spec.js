import { expect } from 'chai';
import dayjs from 'dayjs';
import { BaseTest } from '../../../test/base-test';
import User from '../../users/users.model';
import Finance from '../loans.model';
import Payments from '../../payments/payments.model';
import { accrueInterest } from '../../../jobs/interest/interest';
import { user3 } from '../../../test/mocks/users';

const managerEmail = 'owner@example.com';
const daysAgo = (days) => dayjs().subtract(days, 'day').format('YYYY-MM-DD');
const clear = () =>
    Promise.all([User, Finance, Payments].map((m) => m.deleteMany({})));

describe('Closing loans', () => {
    let token;

    const send = (method, url, body) =>
        BaseTest[method](url).set('Authorization', token).send(body);
    const close = (reason, id = 'loan-1') =>
        send('post', `finance/${id}/close`, { reason });
    const reopen = () => send('post', 'finance/loan-1/reopen');
    const pay = () =>
        send('post', 'payment/loan-1', {
            amount: 100,
            currency: 'USD',
            datePaid: daysAgo(0),
        });
    const reload = () => Finance.findOne({ loanId: 'loan-1' }).lean();
    const summary = async () => (await send('get', 'finance/summary')).body;
    const idsWith = async (status) => {
        const { body } = await send(
            'get',
            `finance/manager/email?page=1&status=${status}`
        );
        return body.items.map(({ loanId }) => loanId);
    };

    beforeEach(async () => {
        await clear();
        const { body } = await BaseTest.post('auth').send({
            ...user3,
            email: managerEmail,
        });
        token = body.token;
        await Finance.create({
            loanId: 'loan-1',
            client: 'Acme',
            managerEmail,
            amount: '$1,000.00',
            pendingPrinciple: '$1,000.00',
            rate: '10%',
            dateDisbursed: daysAgo(40),
            months: 0,
            interestAmount: '$0.00',
            totalOwed: '$1,000.00',
            dateUpdated: daysAgo(40),
            repaymentPlan: {
                instalments: 1,
                frequency: 'weekly',
                startDate: daysAgo(40),
                principal: '$1,000.00',
                interest: '$0.00',
            },
        });
    });
    after(clear);

    it('writes off a loan, so that it is no longer expected', async () => {
        const { status, body } = await close('written-off');
        expect(status).to.equal(200);
        expect(body.loan).to.include({
            dateWrittenOff: daysAgo(0),
            totalOwed: '$1,000.00',
            daysLate: 0,
        });
        expect(await summary()).to.include({ owed: 0, openLoans: 0 });
        expect(await accrueInterest()).to.equal(0);
        expect(await idsWith('written-off')).to.deep.equal(['loan-1']);
        for (const status of ['open', 'late', 'cleared']) {
            expect(await idsWith(status)).to.deep.equal([]);
        }
    });

    it('closes a loan that was settled for less', async () => {
        await close('settled');
        const loan = await reload();
        expect(loan.dateCleared).to.equal(daysAgo(0));
        expect(loan).to.not.have.property('dateWrittenOff');
        expect(await summary()).to.include({ owed: 0, openLoans: 0 });
        expect(await accrueInterest()).to.equal(0);
        expect(await idsWith('cleared')).to.deep.equal(['loan-1']);
        expect(await idsWith('written-off')).to.deep.equal([]);
    });

    it('takes no payments on a closed loan', async () => {
        for (const reason of ['written-off', 'settled']) {
            await close(reason);
            const { status, body } = await pay();
            expect(status).to.equal(400);
            expect(body.message).to.match(/closed/);
            await reopen();
        }
        expect(await Payments.countDocuments()).to.equal(0);
    });

    it('reopens a loan, with the interest since then', async () => {
        await close('written-off');
        expect((await reopen()).status).to.equal(200);
        const loan = await reload();
        expect(loan).to.not.have.property('dateWrittenOff');
        expect(loan).to.not.have.property('dateCleared');
        expect(await accrueInterest()).to.equal(1);
        expect((await reload()).totalOwed).to.equal('$1,100.00');
    });

    it('refuses what makes no sense', async () => {
        expect((await reopen()).status).to.equal(400);
        expect((await close('forgotten')).status).to.equal(400);
        await close('settled');
        expect((await close('written-off')).status).to.equal(400);
        await Finance.updateOne({}, { totalOwed: '$0.00' });
        expect((await reopen()).status).to.equal(400);
    });

    it("leaves other lenders' loans alone", async () => {
        await Finance.updateOne({}, { managerEmail: 'stranger@example.com' });
        expect((await close('settled')).body.message).to.match(/no loans/);
        expect(await reload()).to.not.have.property('dateCleared');
    });

    it('says whether a loan has payments, and deletes them along with it', async () => {
        const get = async () => (await send('get', 'finance/loan-1')).body;
        expect((await get()).hasPayments).to.equal(false);
        await pay();
        expect((await get()).hasPayments).to.equal(true);
        await Payments.collection.insertOne({ loanId: 'other' });
        expect((await send('delete', 'finance/loan-1')).status).to.equal(204);
        expect(await Payments.distinct('loanId')).to.deep.equal(['other']);
    });

    it('asks to try again when the loan changed in the meantime', async () => {
        const { updateOne } = Finance;
        Finance.updateOne = async () => ({ matchedCount: 0 });
        try {
            expect((await close('settled')).status).to.equal(409);
        } finally {
            Finance.updateOne = updateOne;
        }
        expect(await reload()).to.not.have.property('dateCleared');
    });

    it('cannot reopen a loan that does not exist', async () => {
        const { body } = await send('post', 'finance/nothing/reopen');
        expect(body).to.not.have.property('loan');
        expect(body).to.have.property('message');
    });
});
