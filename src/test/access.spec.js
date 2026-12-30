import { expect } from 'chai';
import { BaseTest } from './base-test';
import User from '../features/users/users.model';
import Clients from '../features/clients/clients.model';
import Finance from '../features/loans/loans.model';
import Payments from '../features/payments/payments.model';
import { user3 } from './mocks/users';
import { client1 } from './mocks/clients';
import { loan1 } from './mocks/loans';
import { payment1 } from './mocks/payments';

const clearDatabase = () =>
    Promise.all(
        [User, Clients, Finance, Payments].map((m) => m.deleteMany({}))
    );

const register = async (email) => {
    const { body } = await BaseTest.post('auth').send({ ...user3, email });
    return body.token;
};

describe('Access control', () => {
    let owner;
    let stranger;
    let clientId;
    let loanId;
    let paymentId;

    const as = (token, method, url, body) =>
        BaseTest[method](url).set('Authorization', token).send(body);

    beforeEach(async () => {
        await clearDatabase();
        owner = await register('owner@example.com');
        stranger = await register('stranger@example.com');
        clientId = (await as(owner, 'post', 'client', client1)).body.client
            .clientId;
        loanId = (await as(owner, 'post', 'finance', loan1)).body.loan.loanId;
        paymentId = (await as(owner, 'post', `payment/${loanId}`, payment1))
            .body.newPayment.paymentId;
    });
    after(clearDatabase);

    ['auth', 'client', 'finance', 'payment'].forEach((url) => {
        it(`rejects anonymous requests to /${url}`, async () => {
            expect((await BaseTest.get(url)).status).to.equal(401);
        });
    });

    it('never returns password hashes', async () => {
        const created = await BaseTest.post('auth').send({
            ...user3,
            email: 'new@example.com',
        });
        expect(created.body.user).to.not.have.property('password');
        const { body } = await as(owner, 'get', 'auth');
        expect(body.map(({ email }) => email)).to.deep.equal([
            'owner@example.com',
        ]);
        expect(body[0]).to.not.have.property('password');
    });

    it('lists records for their owner only', async () => {
        for (const url of ['client', 'finance', 'payment']) {
            expect((await as(owner, 'get', url)).body).to.have.length(1);
            expect((await as(stranger, 'get', url)).body).to.have.property(
                'message'
            );
        }
    });

    it('hides single records from other managers', async () => {
        const urls = [
            `client/${clientId}`,
            `finance/${loanId}`,
            `payment/${paymentId}`,
            `payment/loans/${loanId}`,
        ];
        for (const url of urls) {
            const { body } = await as(stranger, 'get', url);
            expect(Object.keys(body)).to.deep.equal(['message']);
        }
    });

    it('stops other managers changing or deleting records', async () => {
        await as(stranger, 'put', `client/${clientId}`, { city: 'Nowhere' });
        await as(stranger, 'put', `finance/${loanId}`, { comment: 'Mine' });
        await as(stranger, 'post', `payment/${loanId}`, payment1);
        await as(stranger, 'delete', `payment/${paymentId}`);
        await as(stranger, 'delete', `finance/${loanId}`);
        await as(stranger, 'delete', `client/${clientId}`);

        expect((await Clients.findOne({ clientId })).city).to.equal('Kampala');
        expect((await Finance.findOne({ loanId })).comment).to.equal(undefined);
        expect(await Payments.countDocuments({ loanId })).to.equal(1);
    });

    it('answers when a payment does not exist', async () => {
        const { status, body } = await as(owner, 'get', 'payment/missing');
        expect(status).to.equal(200);
        expect(body.message).to.equal('This payment does not exist');
    });

    it('returns a 500 instead of hanging when the database fails', async () => {
        const { find } = Finance;
        Finance.find = () => {
            throw new Error('database down');
        };
        try {
            const { status, body } = await as(owner, 'get', 'finance');
            expect(status).to.equal(500);
            expect(body.message).to.equal('Something went wrong');
        } finally {
            Finance.find = find;
        }
    });
});
