import { expect } from 'chai';
import dayjs from 'dayjs';
import { BaseTest } from '../../../test/base-test';
import User from '../../users/users.model';
import Clients from '../../clients/clients.model';
import Finance from '../loans.model';
import { user3 } from '../../../test/mocks/users';
import { client1 } from '../../../test/mocks/clients';

const managerEmail = 'owner@example.com';
const daysAgo = (days) => dayjs().subtract(days, 'day').format('YYYY-MM-DD');
const monthsAgo = (months) =>
    dayjs().subtract(months, 'month').format('YYYY-MM-DD');

const clearDatabase = () =>
    Promise.all([User, Clients, Finance].map((m) => m.deleteMany({})));

const createLoan = (loanId, overrides = {}) => ({
    loanId,
    client: 'Acme',
    managerEmail,
    amount: '$1,000.00',
    pendingPrinciple: '$500.00',
    rate: '10%',
    dateDisbursed: monthsAgo(0),
    months: 0,
    interestAmount: '$100.00',
    totalOwed: '$600.00',
    dateUpdated: daysAgo(10),
    ...overrides,
});

// Saved through the model, so with numbers next to the text
const saveWithNumbers = (...loans) => Finance.create(loans);
// Loans from before amounts were stored as numbers
const saveTextOnly = (...loans) => Finance.collection.insertMany(loans);

describe('Loan summary', () => {
    let token;

    const getSummary = async () => {
        const { status, body } = await BaseTest.get('finance/summary').set(
            'Authorization',
            token
        );
        expect(status).to.equal(200);
        return body;
    };

    beforeEach(async () => {
        await clearDatabase();
        const { body } = await BaseTest.post('auth').send({
            ...user3,
            email: managerEmail,
        });
        token = body.token;
    });
    after(clearDatabase);

    it('needs a login', async () => {
        const { status } = await BaseTest.get('finance/summary');
        expect(status).to.equal(401);
    });

    it('is empty without loans', async () => {
        expect(await getSummary()).to.deep.include({
            loans: 0,
            openLoans: 0,
            borrowers: 0,
            owed: 0,
            principal: 0,
            interest: 0,
            lent: { USD: 0, UGX: 0, EUR: 0 },
            lentByYear: [],
            topClients: [],
            nextInterest: [],
            lateLoans: [],
        });
    });

    const ugx = {
        amount: 'UGX 7,000,000.00',
        pendingPrinciple: 'UGX 3,500,000.00',
        interestAmount: 'UGX 350,000.00',
        totalOwed: 'UGX 4,200,000.00',
    };
    const eur = {
        client: 'Beta',
        amount: '€1,000.50',
        pendingPrinciple: '€100.00',
        interestAmount: '€10.00',
        totalOwed: '€110.00',
    };
    const loans = [
        createLoan('usd'),
        createLoan('ugx', ugx),
        createLoan('eur', eur),
        createLoan('cleared', { dateCleared: daysAgo(1) }),
        createLoan('paid', { totalOwed: '$0.00' }),
    ];
    const totals = {
        loans: 5,
        openLoans: 3,
        borrowers: 2,
        owed: 600 + 1200 + 132,
        principal: 500 + 1000 + 120,
        interest: 300 + 100 + 12,
        lent: { USD: 3000, UGX: 2000, EUR: 1200.6 },
    };

    it('adds up amounts stored as numbers, in dollars', async () => {
        await saveWithNumbers(...loans);
        expect(await getSummary()).to.deep.include(totals);
    });

    it('adds up amounts that are only stored as text', async () => {
        await saveTextOnly(...loans);
        expect(await getSummary()).to.deep.include(totals);
    });

    it('adds up a mix of both', async () => {
        await saveWithNumbers(...loans.slice(0, 2));
        await saveTextOnly(...loans.slice(2));
        expect(await getSummary()).to.deep.include(totals);
    });

    it('falls back to the amount lent when the principal is missing', async () => {
        await saveTextOnly(
            createLoan('missing', { pendingPrinciple: undefined }),
            createLoan('empty', { pendingPrinciple: '' })
        );
        expect((await getSummary()).principal).to.equal(2000);
    });

    it("leaves out other lenders' loans", async () => {
        await saveWithNumbers(
            createLoan('other', { managerEmail: 'stranger@example.com' })
        );
        const { loans: count, nextInterest } = await getSummary();
        expect(count).to.equal(0);
        expect(nextInterest).to.have.length(0);
    });

    it('counts older loans under the client they belong to', async () => {
        await Clients.create({
            ...client1,
            managerEmail,
            clientId: 'c1',
            clientName: 'Acme',
        });
        await saveWithNumbers(
            createLoan('old'),
            createLoan('new', { clientId: 'c1' })
        );
        const { borrowers, topClients } = await getSummary();
        expect(borrowers).to.equal(1);
        expect(topClients).to.deep.equal([
            { id: 'c1', client: 'Acme', amount: 200 },
        ]);
    });

    it('lists the five clients who earn the most, apart from namesakes', async () => {
        await saveWithNumbers(
            ...[1, 2, 3, 4, 5, 6].map((n) =>
                createLoan(`loan-${n}`, {
                    client: 'Twin',
                    clientId: `c${n}`,
                    interestAmount: `$${n}.00`,
                })
            ),
            createLoan('free', { interestAmount: '$0.00' })
        );
        const { topClients } = await getSummary();
        expect(topClients.map(({ id }) => id)).to.deep.equal([
            'c6',
            'c5',
            'c4',
            'c3',
            'c2',
        ]);
    });

    it('spreads interest over the months it was earned in', async () => {
        await saveWithNumbers(
            createLoan('a', {
                dateDisbursed: monthsAgo(3),
                months: 3,
                interestAmount: '$300.00',
            }),
            createLoan('b', {
                dateDisbursed: monthsAgo(24),
                months: 24,
                interestAmount: '$2,400.00',
            }),
            createLoan('c', { ...ugx, dateDisbursed: monthsAgo(1), months: 1 }),
            createLoan('d', { months: 0 })
        );
        const { revenue } = await getSummary();
        expect(revenue).to.deep.equal([
            {
                currency: 'USD',
                revenue: [...Array(9).fill(100), 200, 200, 200],
            },
            { currency: 'UGX', revenue: [...Array(11).fill(0), 100] },
            { currency: 'EUR', revenue: Array(12).fill(0) },
        ]);
    });

    it('adds up what was lent each year, up to this year', async () => {
        const thisYear = dayjs().year();
        const inYear = (yearsAgo) => `${thisYear - yearsAgo}-01-01`;
        await saveWithNumbers(
            createLoan('a', { dateDisbursed: inYear(3) }),
            createLoan('b', { ...ugx, dateDisbursed: inYear(3) }),
            createLoan('c', {
                dateDisbursed: inYear(1),
                dateCleared: inYear(0),
            })
        );
        await saveTextOnly(
            createLoan('d', { ...eur, dateDisbursed: inYear(1) })
        );
        const { lentByYear } = await getSummary();
        const nothing = { USD: 0, UGX: 0, EUR: 0 };
        expect(lentByYear).to.deep.equal([
            {
                year: thisYear - 3,
                loans: 2,
                lent: { USD: 1000, UGX: 2000, EUR: 0 },
            },
            { year: thisYear - 2, loans: 0, lent: nothing },
            {
                year: thisYear - 1,
                loans: 2,
                lent: { USD: 1000, UGX: 0, EUR: 1200.6 },
            },
            { year: thisYear, loans: 0, lent: nothing },
        ]);
    });

    it('lists the soonest interest first, without interest-free loans', async () => {
        await saveWithNumbers(
            createLoan('later', { dateUpdated: daysAgo(1) }),
            createLoan('free', { rate: '0%', dateUpdated: daysAgo(29) }),
            createLoan('cleared', {
                dateCleared: daysAgo(1),
                dateUpdated: daysAgo(29),
            }),
            createLoan('small rate', { rate: '0.5%', dateUpdated: daysAgo(5) }),
            createLoan('soon')
        );
        const { nextInterest } = await getSummary();
        expect(nextInterest.map(({ loanId }) => loanId)).to.deep.equal([
            'soon',
            'small rate',
            'later',
        ]);
    });

    it('groups late repayments by how late they are', async () => {
        const plannedLoan = (loanId, daysLate) => {
            const startDate = daysAgo(daysLate + 7);
            return createLoan(loanId, {
                pendingPrinciple: '$1,000.00',
                totalOwed: '$1,000.00',
                interestAmount: '$0.00',
                dateDisbursed: startDate,
                repaymentPlan: {
                    instalments: 1,
                    frequency: 'weekly',
                    startDate,
                    principal: '$1,000.00',
                    interest: '$0.00',
                },
            });
        };
        await saveWithNumbers(
            plannedLoan('a', 30),
            plannedLoan('b', 31),
            plannedLoan('c', 95),
            plannedLoan('on time', -3)
        );
        const { lateLoans, lateAmounts } = await getSummary();
        expect(lateLoans.map(({ loanId }) => loanId)).to.deep.equal([
            'c',
            'b',
            'a',
        ]);
        expect(lateLoans[0]).to.include({
            daysLate: 95,
            amountLate: '$1,000.00',
        });
        expect(lateAmounts).to.deep.equal([
            { from: 1, to: 30, amount: 1000 },
            { from: 31, to: 60, amount: 1000 },
            { from: 61, to: 90, amount: 0 },
            { from: 91, to: null, amount: 1000 },
        ]);
    });
});
