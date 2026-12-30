import { expect } from 'chai';
import { BaseTest } from '../../test/base-test';
import User from '../../features/users/users.model';
import Clients from '../../features/clients/clients.model';
import Finance from '../../features/loans/loans.model';
import Payments from '../../features/payments/payments.model';
import { user3 } from '../../test/mocks/users';
import { client1 } from '../../test/mocks/clients';

const clearDatabase = () =>
    Promise.all(
        [User, Clients, Finance, Payments].map((m) => m.deleteMany({}))
    );

const managerEmail = 'owner@example.com';
const numbers = Array.from({ length: 12 }, (_, i) => i + 1);

const createClient = (n, overrides = {}) => ({
    ...client1,
    clientId: `client-${n}`,
    clientName: `Client ${n}`,
    clientContactEmail: `client${n}@example.com`,
    managerEmail,
    ...overrides,
});

const createLoan = (n, overrides = {}) => ({
    loanId: `loan-${n}`,
    client: `Client ${n}`,
    managerEmail,
    amount: '$1,000.00',
    rate: '10%',
    dateDisbursed: '2026-01-01',
    months: 0,
    interestAmount: '$0.00',
    totalOwed: '$1,000.00',
    dateUpdated: '2026-01-01',
    ...overrides,
});

const createPayment = (n) => ({
    loanId: 'loan-1',
    paymentId: `payment-${n}`,
    amountPaid: '10',
    previousPendingAmount: '$1,000.00',
    amountPending: '$990.00',
    datePaid: '2026-01-02',
});

describe('Lists one page at a time', () => {
    let token;

    const get = (url, query) =>
        BaseTest.get(url).set('Authorization', token).query(query);

    beforeEach(async () => {
        await clearDatabase();
        const { body } = await BaseTest.post('auth').send({
            ...user3,
            email: managerEmail,
        });
        token = body.token;
        const other = { managerEmail: 'stranger@example.com' };
        await Clients.insertMany([
            ...numbers.map((n) => createClient(n)),
            createClient(99, other),
        ]);
        await Finance.insertMany([
            ...numbers.map((n) => createLoan(n)),
            createLoan(99, other),
        ]);
        await Payments.insertMany(numbers.map(createPayment));
    });
    after(clearDatabase);

    [
        ['client/manager/email', 'clientId', 'client'],
        ['finance/manager/email', 'loanId', 'loan'],
        ['payment/loans/loan-1', 'paymentId', 'payment'],
    ].forEach(([url, id, name]) => {
        it(`pages through ${name}s, newest first`, async () => {
            const first = await get(url, { page: 1, limit: 5 });
            const last = await get(url, { page: 3, limit: 5 });
            expect(first.body.total).to.equal(12);
            expect(first.body.items.map((item) => item[id])).to.deep.equal(
                [12, 11, 10, 9, 8].map((n) => `${name}-${n}`)
            );
            expect(last.body.items.map((item) => item[id])).to.deep.equal(
                [2, 1].map((n) => `${name}-${n}`)
            );
        });

        it(`still sends every ${name} when no page is asked for`, async () => {
            expect((await get(url)).body).to.have.length(12);
        });

        it(`answers with an empty page past the last ${name}`, async () => {
            const { body } = await get(url, { page: 9 });
            expect(body).to.deep.equal({ items: [], total: 12 });
        });
    });

    it('rejects pages that make no sense', async () => {
        for (const query of [
            { page: 0 },
            { page: 'two' },
            { page: 1, limit: 101 },
            { page: 1, search: 'x'.repeat(101) },
            { search: 'no page' },
        ]) {
            const { status } = await get('client/manager/email', query);
            expect(status, JSON.stringify(query)).to.equal(400);
        }
    });

    it("hides payments of another lender's loan", async () => {
        await Payments.create({ ...createPayment(99), loanId: 'loan-99' });
        const { body } = await get('payment/loans/loan-99', { page: 1 });
        expect(body).to.deep.equal({ items: [], total: 0 });
    });

    it('fills in the client of older loans', async () => {
        const { body } = await get('finance/manager/email', { page: 1 });
        expect(body.items[0].clientId).to.equal('client-12');
    });

    describe('Filters', () => {
        const names = async (url, query) => {
            const { body } = await get(url, { page: 1, limit: 100, ...query });
            expect(body.total).to.equal(body.items.length);
            return body.items.map((item) => item.loanId ?? item.clientId);
        };
        const loans = (query) => names('finance/manager/email', query);
        const clients = (query) => names('client/manager/email', query);
        const plan = (startDate) => ({
            instalments: 1,
            frequency: 'monthly',
            startDate,
            principal: '$1,000.00',
            interest: '$0.00',
        });

        beforeEach(async () => {
            await Finance.deleteMany({ managerEmail });
            await Finance.insertMany([
                createLoan(1, { repaymentPlan: plan('2020-01-01') }),
                createLoan(2, {
                    comment: 'Sewing machines',
                    repaymentPlan: plan('2999-01-01'),
                }),
                createLoan(3, {
                    clientId: 'client-3',
                    amount: 'UGX 5,000.00',
                    totalOwed: 'UGX 0.50',
                }),
                createLoan(4, { amount: '€10.00', totalOwed: '€0.00' }),
                createLoan(5, {
                    dateCleared: '2026-02-01',
                    totalOwed: '$0.00',
                    repaymentPlan: plan('2020-01-01'),
                }),
            ]);
        });

        it('finds loans that are open, late or cleared', async () => {
            expect(await loans({ status: 'open' })).to.deep.equal([
                'loan-3',
                'loan-2',
                'loan-1',
            ]);
            expect(await loans({ status: 'late' })).to.deep.equal(['loan-1']);
            expect(await loans({ status: 'cleared' })).to.deep.equal([
                'loan-5',
                'loan-4',
            ]);
        });

        it('finds loans by currency, together with other filters', async () => {
            expect(await loans({ currency: 'UGX' })).to.deep.equal(['loan-3']);
            expect(await loans({ currency: 'EUR' })).to.deep.equal(['loan-4']);
            expect(
                await loans({
                    currency: 'USD',
                    status: 'open',
                    search: 'sewing',
                })
            ).to.deep.equal(['loan-2']);
        });

        it('finds loans by the year they were given', async () => {
            await Finance.create([
                createLoan(20, { dateDisbursed: '2019-12-31' }),
                createLoan(21, {
                    dateDisbursed: '2019-01-01',
                    dateCleared: '2020-01-01',
                }),
                createLoan(22, { dateDisbursed: '2020-01-01' }),
            ]);
            expect(await loans({ year: '2019' })).to.have.members([
                'loan-20',
                'loan-21',
            ]);
            expect(await loans({ year: '2019', status: 'open' })).to.deep.equal(
                ['loan-20']
            );
        });

        it('finds clients with and without open loans', async () => {
            expect(await clients({ loans: 'open' })).to.deep.equal([
                'client-3',
                'client-2',
                'client-1',
            ]);
            expect(await clients({ loans: 'none' })).to.have.length(9);
        });

        it('rejects filters it does not know', async () => {
            for (const [url, query] of [
                ['finance/manager/email', { page: 1, status: 'lost' }],
                ['finance/manager/email', { page: 1, currency: 'GBP' }],
                ['finance/manager/email', { page: 1, year: '20' }],
                ['finance/manager/email', { page: 1, year: '.*20' }],
                ['client/manager/email', { page: 1, loans: 'some' }],
                ['client/manager/email', { page: 1, status: 'open' }],
            ]) {
                expect((await get(url, query)).status).to.equal(400);
            }
        });
    });

    describe('Search', () => {
        const search = async (url, text) =>
            (await get(url, { page: 1, search: text })).body;

        it('finds clients by every word, in any order or case', async () => {
            await Clients.create(
                createClient(20, { clientName: 'Acme Tools', city: 'Gulu' })
            );
            const { items, total } = await search(
                'client/manager/email',
                ' gulu  ACME '
            );
            expect(total).to.equal(1);
            expect(items[0].clientName).to.equal('Acme Tools');
        });

        it('finds loans by client, comment, amount or date', async () => {
            await Finance.create(
                createLoan(20, {
                    client: 'Acme',
                    comment: 'Generator stock',
                    amount: '$7,500.00',
                    dateDisbursed: '2025-03-04',
                })
            );
            for (const text of ['acme', 'generator', '$7,500', '2025-03']) {
                const { items } = await search('finance/manager/email', text);
                expect(items.map(({ loanId }) => loanId)).to.deep.equal([
                    'loan-20',
                ]);
            }
        });

        it('treats symbols as plain text', async () => {
            const { total } = await search('client/manager/email', '.*');
            expect(total).to.equal(0);
        });

        it('ignores an empty search', async () => {
            expect((await search('client/manager/email', ' ')).total).to.equal(
                12
            );
        });
    });
});
