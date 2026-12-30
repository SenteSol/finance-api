import { expect } from 'chai';
import dayjs from 'dayjs';
import { createCaller, openDatabase, startServer } from './server';

const daysAgo = (days) => dayjs().subtract(days, 'day').format('YYYY-MM-DD');
const lender = {
    firstName: 'Ada',
    lastName: 'Lender',
    email: 'ada@example.com',
    password: 'P@ssw0rd',
};
const anyone = createCaller();

const register = async (email) => {
    const { body } = await anyone('POST', 'auth', {
        ...lender,
        email,
        confirmPassword: lender.password,
    });
    return createCaller(body.token);
};

// The steps follow one lender, so each one builds on those before it
describe('A lender using the live server', () => {
    let database;
    let server;
    let asLender;
    let clientId;
    let loanId;

    before(async () => {
        database = await openDatabase();
        // Fell due while the server was down
        await database.collection('finances').insertOne({
            loanId: 'missed-loan',
            client: 'Late Client',
            managerEmail: lender.email,
            amount: '$1,000.00',
            pendingPrinciple: '$1,000.00',
            rate: '10%',
            dateDisbursed: daysAgo(31),
            months: 0,
            interestAmount: '$0.00',
            totalOwed: '$1,000.00',
            dateUpdated: daysAgo(31),
        });
        server = startServer();
        await server.prints('Server running on port');
        await server.prints('Interest charged on');
    });

    after(async () => {
        await server?.stop();
        await database?.dropDatabase();
        await database?.close();
    });

    it('signs up and logs in', async () => {
        await register(lender.email);
        const { status, body } = await anyone('POST', 'auth/login', {
            email: lender.email,
            password: lender.password,
        });
        expect(status).to.equal(201);
        asLender = createCaller(body.token);
        const account = await asLender('GET', 'auth');
        expect(account.body[0]).to.include({ email: lender.email });
        expect(account.body[0]).to.not.have.property('password');
    });

    it('was charged the interest that was missed while it was down', async () => {
        const { body } = await asLender('GET', 'finance/missed-loan');
        expect(JSON.stringify(body)).to.include('"totalOwed":"$1,100.00"');
    });

    it('adds a client and lends them money', async () => {
        const client = await asLender('POST', 'client', {
            clientName: 'Acme',
            clientContactNumber: '+256777777777',
        });
        expect(client.status).to.equal(201);
        ({ clientId } = client.body.client);

        const loan = await asLender('POST', 'finance', {
            clientId,
            amount: 1000,
            currency: 'usd',
            rate: 10,
            dateDisbursed: daysAgo(10),
            repaymentPlan: { instalments: 2, frequency: 'monthly' },
        });
        expect(loan.status).to.equal(201);
        ({ loanId } = loan.body.loan);

        const list = await asLender(
            'GET',
            'finance/manager/email?page=1&search=acme'
        );
        expect(list.body.total).to.equal(1);
        expect(list.body.items[0].loanId).to.equal(loanId);
    });

    it('records a payment, which lowers what is owed', async () => {
        const owed = async () =>
            (await asLender('GET', 'finance/summary')).body.owed;
        const before = await owed();
        const payment = {
            amount: 400,
            currency: 'usd',
            datePaid: daysAgo(0),
        };
        const paid = await asLender('POST', `payment/${loanId}`, payment);
        expect(paid.status).to.equal(201);
        expect(await owed()).to.equal(before - 400);

        const tooMuch = await asLender('POST', `payment/${loanId}`, {
            ...payment,
            amount: 1e6,
        });
        expect(tooMuch.status).to.equal(400);
        const { body } = await asLender(
            'GET',
            `payment/loans/${loanId}?page=1`
        );
        expect(body.total).to.equal(1);
    });

    it('writes the loan off and reopens it', async () => {
        const close = () =>
            asLender('POST', `finance/${loanId}/close`, {
                reason: 'written-off',
            });
        expect((await close()).status).to.equal(200);
        expect((await close()).status).to.equal(400);
        const reopened = await asLender('POST', `finance/${loanId}/reopen`);
        expect(reopened.status).to.equal(200);
        expect(reopened.body.loan).to.not.have.property('dateWrittenOff');
    });

    it('keeps everything private to the lender', async () => {
        expect((await anyone('GET', 'finance')).status).to.equal(401);
        const asStranger = await register('stranger@example.com');
        const theirs = await asStranger('GET', 'finance/manager/email?page=1');
        expect(theirs.body.total).to.equal(0);
        const paid = await asStranger('POST', `payment/${loanId}`, {
            amount: 1,
            currency: 'usd',
            datePaid: daysAgo(0),
        });
        expect(paid.body).to.not.have.property('newPayment');
        const { body } = await asLender(
            'GET',
            `payment/loans/${loanId}?page=1`
        );
        expect(body.total).to.equal(1);
    });

    it('explains requests it cannot answer', async () => {
        expect((await anyone('GET', 'nowhere')).status).to.equal(404);
        const { status, body } = await asLender('POST', 'finance', {});
        expect(status).to.equal(400);
        expect(body).to.have.property('message');
    });
});

describe('A server without its database', () => {
    it('stops, so the host knows the start failed', async () => {
        const server = startServer({
            MONGODB_URL:
                'mongodb://localhost:1/none?serverSelectionTimeoutMS=500',
        });
        expect(await server.exited).to.equal(1);
    });
});
