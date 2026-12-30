import { expect } from 'chai';
import dayjs from 'dayjs';
import { BaseTest } from '../../../test/base-test';
import User from '../../users/users.model';
import Clients from '../../clients/clients.model';
import Finance from '../loans.model';
import Payments from '../../payments/payments.model';
import { user3 } from '../../../test/mocks/users';
import { client1 } from '../../../test/mocks/clients';

const managerEmail = 'owner@example.com';
const daysAgo = (days) => dayjs().subtract(days, 'day').format('YYYY-MM-DD');
const clear = () =>
    Promise.all(
        [User, Clients, Finance, Payments].map((m) => m.deleteMany({}))
    );

// Paid back every week, starting some days ago
const createLoan = (loanId, days, overrides = {}) => ({
    loanId,
    client: 'Acme',
    managerEmail,
    amount: '$1,000.00',
    pendingPrinciple: '$1,000.00',
    rate: '0%',
    dateDisbursed: daysAgo(days),
    months: 0,
    interestAmount: '$0.00',
    totalOwed: '$1,000.00',
    dateUpdated: daysAgo(days),
    repaymentPlan: {
        instalments: 4,
        frequency: 'weekly',
        startDate: daysAgo(days),
        principal: '$1,000.00',
        interest: '$0.00',
    },
    ...overrides,
});

describe('Today list', () => {
    let token;

    const getToday = async () =>
        (await BaseTest.get('finance/today').set('Authorization', token)).body;
    const ids = (loans) => loans.map(({ loanId }) => loanId);

    beforeEach(async () => {
        await clear();
        const { body } = await BaseTest.post('auth').send({
            ...user3,
            email: managerEmail,
        });
        token = body.token;
    });
    after(clear);

    it('needs a login', async () => {
        expect((await BaseTest.get('finance/today')).status).to.equal(401);
    });

    it('sorts loans into late, due today and coming up', async () => {
        await Finance.create([
            createLoan('late', 10),
            createLoan('later', 20),
            createLoan('today', 7),
            createLoan('soon', 3),
            createLoan('new', 0),
            createLoan('no plan', 10, { repaymentPlan: undefined }),
            createLoan('closed', 10, { dateCleared: daysAgo(1) }),
            createLoan('written off', 10, { dateWrittenOff: daysAgo(1) }),
            createLoan('other', 10, { managerEmail: 'stranger@example.com' }),
        ]);
        const { late, dueToday, upcoming, toCollect, withoutPlan } =
            await getToday();
        expect(ids(late)).to.deep.equal(['later', 'late']);
        expect(late.map((loan) => loan.amountDue)).to.deep.equal([
            '$500.00',
            '$250.00',
        ]);
        expect(ids(dueToday)).to.deep.equal(['today']);
        expect(dueToday[0]).to.include({
            amountDue: '$250.00',
            nextDueDate: daysAgo(0),
            daysLate: 0,
        });
        expect(ids(upcoming)).to.deep.equal(['soon', 'new']);
        expect(upcoming[0]).to.include({
            amountDue: '$0.00',
            nextDueDate: daysAgo(-4),
        });
        expect(toCollect).to.deep.equal(['$1,000.00']);
        expect(withoutPlan).to.equal(1);
    });

    it('adds up each currency on its own', async () => {
        const plan = (principal) => ({
            instalments: 1,
            frequency: 'weekly',
            startDate: daysAgo(8),
            principal,
            interest: principal.replace(/[\d,]+\.\d+/, '0.00'),
        });
        const inCurrency = (loanId, amount) =>
            createLoan(loanId, 8, {
                amount,
                pendingPrinciple: amount,
                totalOwed: amount,
                repaymentPlan: plan(amount),
            });
        await Finance.create([
            inCurrency('a', '$100.00'),
            inCurrency('b', 'UGX 5,000.00'),
            inCurrency('c', 'UGX 7,000.00'),
        ]);
        const { toCollect } = await getToday();
        expect(toCollect.map((text) => text.replace(/\s/, ' '))).to.deep.equal([
            '$100.00',
            'UGX 12,000.00',
        ]);
    });

    it('includes the interest that falls due today', async () => {
        await Finance.create(
            createLoan('monthly', 30, {
                rate: '10%',
                repaymentPlan: {
                    instalments: 2,
                    frequency: 'monthly',
                    startDate: daysAgo(30),
                    principal: '$1,000.00',
                    interest: '$0.00',
                },
            })
        );
        const { dueToday } = await getToday();
        expect(dueToday[0].amountDue).to.equal('$600.00');
    });

    it('drops a loan once today is paid', async () => {
        await Finance.create(createLoan('today', 7));
        const { status } = await BaseTest.post('payment/today')
            .set('Authorization', token)
            .send({ amount: 250, currency: 'USD', datePaid: daysAgo(0) });
        expect(status).to.equal(201);
        const { dueToday, toCollect } = await getToday();
        expect(dueToday).to.deep.equal([]);
        expect(toCollect).to.deep.equal([]);
    });

    it('comes with how to reach the client', async () => {
        await Clients.create({
            ...client1,
            managerEmail,
            clientId: 'c1',
            clientName: 'Acme',
            clientContactNumber: '0777 123456',
        });
        await Finance.create(createLoan('today', 7));
        const { dueToday } = await getToday();
        expect(dueToday[0]).to.include({
            clientNumber: '0777 123456',
            clientCountry: 'Uganda',
        });
    });
});
