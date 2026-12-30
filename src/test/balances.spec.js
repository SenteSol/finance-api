import { expect } from 'chai';
import dayjs from 'dayjs';
import { BaseTest } from './base-test';
import User from '../features/users/users.model';
import Clients from '../features/clients/clients.model';
import Finance from '../features/loans/loans.model';
import Payments from '../features/payments/payments.model';
import { accrueInterest } from '../jobs/interest/interest';
import { user3 } from './mocks/users';
import { client1, client2 } from './mocks/clients';

const clearDatabase = () =>
    Promise.all(
        [User, Clients, Finance, Payments].map((m) => m.deleteMany({}))
    );

const daysAgo = (days) => dayjs().subtract(days, 'day').format('YYYY-MM-DD');

const register = async (email) =>
    (await BaseTest.post('auth').send({ ...user3, email })).body.token;

describe('Balances and client links', () => {
    let token;

    const as = (method, url, body, auth = token) =>
        BaseTest[method](url).set('Authorization', auth).send(body);

    const addLoan = async (overrides = {}) => {
        const { body } = await as('post', 'finance', {
            client: 'Acme',
            amount: 1000,
            currency: 'USD',
            rate: 10,
            dateDisbursed: daysAgo(10),
            ...overrides,
        });
        return body.loan;
    };
    const pay = (loanId, amount, datePaid = daysAgo(0)) =>
        as('post', `payment/${loanId}`, { amount, datePaid, currency: 'USD' });
    const reload = (loanId) => Finance.findOne({ loanId }).lean();
    const addClient = async (client = client1, auth = token) =>
        (await as('post', 'client', client, auth)).body.client;

    beforeEach(async () => {
        await clearDatabase();
        token = await register('owner@example.com');
    });
    after(clearDatabase);

    describe('Interest and payments', () => {
        it('keeps the interest date when a payment is made', async () => {
            const { loanId, dateUpdated } = await addLoan();
            await pay(loanId, 100);
            expect((await reload(loanId)).dateUpdated).to.equal(dateUpdated);
        });

        it('charges interest that fell due before taking a payment', async () => {
            const { loanId } = await addLoan();
            await Finance.updateOne({ loanId }, { dateUpdated: daysAgo(30) });
            await pay(loanId, 100);
            const loan = await reload(loanId);
            expect(loan.interestAmount).to.equal('$100.00');
            expect(loan.totalOwed).to.equal('$1,000.00');
            expect(loan.dateUpdated).to.equal(daysAgo(0));
            expect(await accrueInterest()).to.equal(0);
        });

        it('takes a payment dated before the due date first', async () => {
            const { loanId } = await addLoan();
            await Finance.updateOne({ loanId }, { dateUpdated: daysAgo(30) });
            await pay(loanId, 500, daysAgo(1));
            await accrueInterest();
            expect((await reload(loanId)).totalOwed).to.equal('$550.00');
        });

        it('does not charge ahead for a payment dated in the future', async () => {
            const { loanId } = await addLoan();
            await pay(loanId, 100, dayjs().add(90, 'day').format('YYYY-MM-DD'));
            expect((await reload(loanId)).totalOwed).to.equal('$900.00');
        });

        it('never turns unpaid interest into principal', async () => {
            const { loanId } = await addLoan();
            await Finance.updateOne(
                { loanId },
                { pendingPrinciple: '$500.00', totalOwed: '$550.00' }
            );
            await pay(loanId, 10);
            const loan = await reload(loanId);
            expect(loan.totalOwed).to.equal('$540.00');
            expect(loan.pendingPrinciple).to.equal('$500.00');
        });

        it('rejects a payment without a real date', async () => {
            const { loanId } = await addLoan();
            const { status } = await pay(loanId, 100, 'someday');
            expect(status).to.equal(400);
            expect((await reload(loanId)).totalOwed).to.equal('$1,000.00');
        });
    });

    describe('Deleting a payment', () => {
        const remove = (paymentId) => as('delete', `payment/${paymentId}`);

        it('puts the money back on the loan', async () => {
            const { loanId } = await addLoan();
            const { paymentId } = (await pay(loanId, 400)).body.newPayment;
            expect((await remove(paymentId)).status).to.equal(204);
            const loan = await reload(loanId);
            expect(loan.totalOwed).to.equal('$1,000.00');
            expect(loan.pendingPrinciple).to.equal('$1,000.00');
            expect(await Payments.countDocuments()).to.equal(0);
        });

        it('reopens a loan that the payment had cleared', async () => {
            const { loanId } = await addLoan();
            const { paymentId } = (await pay(loanId, 1000)).body.newPayment;
            expect((await reload(loanId)).dateCleared).to.equal(daysAgo(0));
            await remove(paymentId);
            const loan = await reload(loanId);
            expect(loan).to.not.have.property('dateCleared');
            expect(loan).to.not.have.property('comment');
            expect(loan.totalOwed).to.equal('$1,000.00');
        });

        it('restores only the principal that the payment covered', async () => {
            const { loanId } = await addLoan();
            await Finance.updateOne(
                { loanId },
                { pendingPrinciple: '$500.00', totalOwed: '$550.00' }
            );
            const { paymentId } = (await pay(loanId, 100)).body.newPayment;
            expect((await reload(loanId)).pendingPrinciple).to.equal('$450.00');
            await remove(paymentId);
            const loan = await reload(loanId);
            expect(loan.pendingPrinciple).to.equal('$500.00');
            expect(loan.totalOwed).to.equal('$550.00');
        });

        it('handles payments saved before principal was recorded', async () => {
            const { loanId } = await addLoan();
            const { paymentId } = (await pay(loanId, 400)).body.newPayment;
            await Payments.updateOne(
                { paymentId },
                { $unset: { principalPaid: 1 } }
            );
            await remove(paymentId);
            expect((await reload(loanId)).pendingPrinciple).to.equal(
                '$1,000.00'
            );
        });

        it('gives the money back once when deleted twice at once', async () => {
            const { loanId } = await addLoan();
            const { paymentId } = (await pay(loanId, 400)).body.newPayment;
            await Promise.all([1, 2, 3].map(() => remove(paymentId)));
            expect((await reload(loanId)).totalOwed).to.equal('$1,000.00');
        });
    });

    it('keeps the payment when the loan cannot be updated', async () => {
        const { loanId } = await addLoan();
        const { paymentId } = (await pay(loanId, 400)).body.newPayment;
        const { updateOne } = Finance;
        Finance.updateOne = async () => ({ matchedCount: 0 });
        try {
            const deleted = await as('delete', `payment/${paymentId}`);
            const added = await pay(loanId, 100);
            expect([deleted.status, added.status]).to.deep.equal([409, 409]);
        } finally {
            Finance.updateOne = updateOne;
        }
        const payments = await Payments.find().lean();
        expect(payments.map((p) => p.paymentId)).to.deep.equal([paymentId]);
        expect((await reload(loanId)).totalOwed).to.equal('$600.00');
    });

    it('never loses a payment when several arrive at once', async () => {
        const { loanId } = await addLoan();
        const results = await Promise.all(
            [1, 2, 3].map(() => pay(loanId, 100))
        );
        const saved = results.filter(({ status }) => status === 201).length;
        expect(await Payments.countDocuments()).to.equal(saved);
        expect((await reload(loanId)).totalOwed).to.equal(
            `$${(1000 - saved * 100).toFixed(2).replace(/^1000/, '1,000')}`
        );
    });

    describe('Loans linked to clients', () => {
        it("stores the client's id and name", async () => {
            const { clientId, clientName } = await addClient();
            const loan = await addLoan({ client: undefined, clientId });
            expect(loan).to.include({ clientId, client: clientName });
        });

        it('rejects a client that belongs to another lender', async () => {
            const stranger = await register('stranger@example.com');
            const { clientId } = await addClient(client1, stranger);
            const { status } = await as('post', 'finance', {
                clientId,
                amount: 1000,
                currency: 'USD',
                rate: 10,
                dateDisbursed: daysAgo(10),
            });
            expect(status).to.equal(400);
        });

        it('renames linked and older loans along with the client', async () => {
            const { clientId, clientName } = await addClient();
            const linked = await addLoan({ client: undefined, clientId });
            const older = await addLoan({ client: clientName });
            await Finance.updateOne(
                { loanId: older.loanId },
                { $unset: { clientId: 1 } }
            );
            const other = await addLoan({ client: 'Somebody else' });
            await as('put', `client/${clientId}`, { clientName: 'New name' });
            for (const { loanId } of [linked, older]) {
                expect(await reload(loanId)).to.include({
                    clientId,
                    client: 'New name',
                });
            }
            expect((await reload(other.loanId)).client).to.equal(
                'Somebody else'
            );
        });

        it('keeps clients who share a name apart', async () => {
            const first = await addClient();
            const second = await addClient({
                ...client2,
                clientName: client1.clientName,
            });
            const loan = await addLoan({
                client: undefined,
                clientId: second.clientId,
            });
            const unclear = await addLoan({ client: client1.clientName });
            expect(unclear).to.not.have.property('clientId');
            await as('put', `client/${first.clientId}`, { clientName: 'Else' });
            for (const { loanId } of [loan, unclear]) {
                expect((await reload(loanId)).client).to.equal(
                    client1.clientName
                );
            }
        });

        it('shows the link of older loans without saving anything', async () => {
            const { clientId, clientName } = await addClient();
            const { loanId } = await addLoan({ client: clientName });
            await Finance.updateOne({ loanId }, { $unset: { clientId: 1 } });
            for (const url of ['finance', 'finance/manager/email']) {
                const { body } = await as('get', url);
                expect(body[0].clientId).to.equal(clientId);
            }
            const { body } = await as('get', `finance/${loanId}`);
            expect(body.clientId).to.equal(clientId);
            expect(await reload(loanId)).to.not.have.property('clientId');
        });

        it('moves a loan to another client', async () => {
            const first = await addClient();
            const second = await addClient(client2);
            const { loanId } = await addLoan({
                client: undefined,
                clientId: first.clientId,
            });
            await as('put', `finance/${loanId}`, { clientId: second.clientId });
            expect(await reload(loanId)).to.include({
                clientId: second.clientId,
                client: second.clientName,
                totalOwed: '$1,000.00',
            });
        });
    });

    it('lets two lenders register the same borrower', async () => {
        const stranger = await register('stranger@example.com');
        await addClient(client1, stranger);
        expect((await as('post', 'client', client1)).status).to.equal(201);
        expect((await as('post', 'client', client1)).status).to.equal(400);
    });
});
