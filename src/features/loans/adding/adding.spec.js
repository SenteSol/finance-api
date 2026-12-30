import { expect } from 'chai';
import { BaseTest } from '../../../test/base-test';
import User from '../../users/users.model';
import Clients from '../../clients/clients.model';
import Finance from '../loans.model';
import { user3 } from '../../../test/mocks/users';

const managerEmail = 'owner@example.com';
const clear = () =>
    Promise.all([User, Clients, Finance].map((m) => m.deleteMany({})));

describe('Adding loans quickly', () => {
    let token;

    const send = (method, url, body) =>
        BaseTest[method](url).set('Authorization', token).send(body);
    const newClient = {
        clientName: 'Acme',
        clientContactNumber: '0777123456',
    };
    const addLoan = (overrides) =>
        send('post', 'finance', {
            amount: 1000,
            rate: 5,
            currency: 'USD',
            dateDisbursed: '2026-01-01',
            ...overrides,
        });

    beforeEach(async () => {
        await clear();
        const { body } = await BaseTest.post('auth').send({
            ...user3,
            email: managerEmail,
        });
        token = body.token;
    });
    after(clear);

    it('adds a new client along with their loan', async () => {
        const { status, body } = await addLoan({ newClient });
        expect(status).to.equal(201);
        const client = await Clients.findOne({}).lean();
        expect(client).to.include({ ...newClient, managerEmail });
        expect(body.loan).to.include({
            client: 'Acme',
            clientId: client.clientId,
        });
    });

    it('adds no client when the loan is refused', async () => {
        const { status } = await addLoan({
            newClient,
            dateDisbursed: '2999-01-01',
        });
        expect(status).to.equal(400);
        expect(await Clients.countDocuments()).to.equal(0);
    });

    it('needs one client, new or existing', async () => {
        for (const borrower of [
            {},
            { newClient, client: 'Acme' },
            { newClient, clientId: 'c1' },
            { newClient: { clientName: 'Acme' } },
        ]) {
            expect((await addLoan(borrower)).status).to.equal(400);
        }
        expect(await Finance.countDocuments()).to.equal(0);
    });

    it('takes clients with only a name and number, and more later', async () => {
        const first = await send('post', 'client', newClient);
        const second = await send('post', 'client', {
            ...newClient,
            clientName: 'Beta',
            address: '',
            clientContactEmail: '',
        });
        expect([first.status, second.status]).to.deep.equal([201, 201]);
        const { status } = await send(
            'put',
            `client/${first.body.client.clientId}`,
            { city: 'Kampala', country: '' }
        );
        expect(status).to.equal(201);
        expect((await Clients.findOne({ clientName: 'Acme' })).city).to.equal(
            'Kampala'
        );
    });

    it("remembers a lender's usual terms", async () => {
        const getDefaults = async () =>
            (await send('get', 'auth')).body[0].loanDefaults;
        expect(await getDefaults()).to.equal(undefined);

        const terms = {
            rate: 5,
            currency: 'UGX',
            frequency: 'monthly',
            instalments: 3,
        };
        const { status, body } = await send(
            'put',
            'auth/loan-defaults',
            terms
        );
        expect(status).to.equal(200);
        expect(body.loanDefaults).to.deep.equal(terms);
        expect(body).to.not.have.property('password');
        expect(await getDefaults()).to.deep.equal(terms);

        await send('put', 'auth/loan-defaults', { rate: 0, currency: 'USD' });
        expect(await getDefaults()).to.deep.equal({ rate: 0, currency: 'USD' });
    });

    it('refuses terms that a loan could not have', async () => {
        for (const terms of [
            { rate: -1, currency: 'USD' },
            { rate: 5, currency: 'GBP' },
            { rate: 5, currency: 'USD', frequency: 'monthly' },
        ]) {
            const { status } = await send('put', 'auth/loan-defaults', terms);
            expect(status).to.equal(400);
        }
        const { status } = await BaseTest.put('auth/loan-defaults').send({});
        expect(status).to.equal(401);
    });
});
