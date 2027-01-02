import { expect } from 'chai';

import { BaseTest, mongodbURI } from '../../test/base-test';
import User from '../users/users.model';
import Clients from '../clients/clients.model';
import Loans from '../loans/loans.model';
import { user1, user3 } from '../../test/mocks/users';
import { client1, client2 } from '../../test/mocks/clients';
import { loan1 } from '../../test/mocks/loans';
import { payment1, payment2 } from '../../test/mocks/payments';

import { parseAmount } from '../../lib/money/money';
const mongoose = require('mongoose');

describe('Test the payments feature', function () {
    let access_token;
    let secondClient;
    let id;
    let firstLoan;
    let loanId;
    let firstPayment;
    let paymentId;
    before('connect', function () {
        return mongoose.createConnection(mongodbURI);
    });

    afterEach(async function () {
        await User.deleteMany({});
        await Clients.deleteMany({});
        await Loans.deleteMany({});
    });

    beforeEach(async function () {
        const { userId, firstName, lastName, email, password } = user1;
        const newUser = new User({
            userId,
            firstName,
            lastName,
            email,
            password,
        });
        await newUser.save();

        const response = await BaseTest.post('auth/login').send({
            email: 'nserekopaul@gmail.com',
            password: 'P@ssw0rd',
        });
        access_token = response.body.token;
        secondClient = await BaseTest.post('client')
            .set('Authorization', `${access_token}`)
            .send(client2);
        firstLoan = await BaseTest.post('finance')
            .set('Authorization', `${access_token}`)
            .send(loan1);
        id = secondClient.body.client.clientId;
        loanId = firstLoan.body.loan.loanId;
        firstPayment = await BaseTest.post(`payment/${loanId}`)
            .set('Authorization', `${access_token}`)
            .send(payment1);
        paymentId = firstPayment.body.newPayment.paymentId;
    });

    it('Should get all payments', async () => {
        const response = await BaseTest.get('payment')
            .set('Authorization', `${access_token}`)
            .send({});
        expect(response.status).to.equal(200);
    });

    it('Should get all payments for a loan', async () => {
        const response = await BaseTest.get(`payment/loans/${loanId}`)
            .set('Authorization', `${access_token}`)
            .send({});
        expect(response.status).to.equal(200);
    });

    it('Should get a single payment', async () => {
        const response = await BaseTest.get(`payment/${paymentId}`)
            .set('Authorization', `${access_token}`)
            .send({});
        expect(response.status).to.equal(200);
    });

    it('Should add a payment', async () => {
        const response = await BaseTest.post(`payment/${loanId}`)
            .set('Authorization', `${access_token}`)
            .send(payment2);
        expect(response.status).to.equal(201);
    });

    it('Should clear the loan once everything is paid', async () => {
        const { totalOwed } = await Loans.findOne({ loanId });
        const response = await BaseTest.post(`payment/${loanId}`)
            .set('Authorization', access_token)
            .send({
                amount: parseAmount(totalOwed),
                datePaid: '2020-08-01',
                currency: 'USD',
            });
        expect(response.status).to.equal(201);
        const loan = await Loans.findOne({ loanId });
        expect(loan.totalOwed).to.equal('$0.00');
        expect(loan.dateCleared).to.equal('2020-08-01');
    });

    it('Should reject a payment in a different currency', async () => {
        const before = await Loans.findOne({ loanId });
        const response = await BaseTest.post(`payment/${loanId}`)
            .set('Authorization', access_token)
            .send({ ...payment1, currency: 'EUR' });
        expect(response.status).to.equal(400);
        expect((await Loans.findOne({ loanId })).totalOwed).to.equal(
            before.totalOwed
        );
    });

    it('Should reject payments that are not positive', async () => {
        const response = await BaseTest.post(`payment/${loanId}`)
            .set('Authorization', access_token)
            .send({ ...payment1, amount: -5 });
        expect(response.status).to.equal(400);
    });

    describe('Requests it refuses', () => {
        const pay = (changes, to = loanId) =>
            BaseTest.post(`payment/${to}`)
                .set('Authorization', access_token)
                .send({ ...payment1, ...changes });

        const expectRefusal = ({ status, body }, expected, message) => {
            expect(status).to.equal(expected);
            expect(body).to.deep.equal({ message });
        };

        it('Should refuse a date that makes no sense before anything else', async () => {
            expectRefusal(
                await pay({ datePaid: 'someday' }, 'unknown'),
                400,
                'Invalid date, please check the provided date'
            );
        });

        it('Should not find a loan that does not exist', async () => {
            expectRefusal(
                await pay({}, 'unknown'),
                200,
                'There are no loans disbursed with this id'
            );
        });

        it('Should refuse a closed loan before checking the currency', async () => {
            await Loans.updateOne({ loanId }, { dateCleared: '2020-08-01' });
            expectRefusal(
                await pay({ currency: 'EUR' }),
                400,
                'This loan is closed, reopen it to add a payment'
            );
        });

        it('Should refuse another currency before checking the amount', async () => {
            expectRefusal(
                await pay({ currency: 'EUR', amount: 1e9 }),
                400,
                'This loan is in USD, please pay in the same currency'
            );
        });

        it('Should refuse more than is owed', async () => {
            await Loans.updateOne(
                { loanId },
                {
                    totalOwed: '$50.00',
                    dateUpdated: new Date().toISOString().slice(0, 10),
                }
            );
            expectRefusal(
                await pay({ amount: 51 }),
                400,
                'You cannot pay more than is owed, maximum payment is 50'
            );
        });

        it('Should not find a payment that does not exist', async () => {
            for (const method of ['get', 'delete']) {
                expectRefusal(
                    await BaseTest[method]('payment/unknown').set(
                        'Authorization',
                        access_token
                    ),
                    200,
                    'This payment does not exist'
                );
            }
        });
    });
});
