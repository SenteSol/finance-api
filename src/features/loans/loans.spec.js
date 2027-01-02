import { expect } from 'chai';

import { BaseTest, mongodbURI } from '../../test/base-test';
import User from '../users/users.model';
import Clients from '../clients/clients.model';
import Loans from './loans.model';
import { user1, user3 } from '../../test/mocks/users';
import { client1, client2 } from '../../test/mocks/clients';
import { loan1 } from '../../test/mocks/loans';

import dayjs from 'dayjs';
const mongoose = require('mongoose');

describe('Test the loans feature', function () {
    let access_token;
    let secondClient;
    let id;
    let firstLoan;
    let loanId;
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
    });

    it('Should get all loans', async () => {
        const response = await BaseTest.get('finance')
            .set('Authorization', `${access_token}`)
            .send({});
        expect(response.status).to.equal(200);
    });

    it('Should get all loans by manager', async () => {
        const response = await BaseTest.get('finance/manager/email')
            .set('Authorization', `${access_token}`)
            .send({});
        expect(response.status).to.equal(200);
    });

    it('Should create a loan', async () => {
        const response = await BaseTest.post('finance')
            .set('Authorization', `${access_token}`)
            .send(loan1);
        expect(response.status).to.equal(201);
    });
    it('Should get a loan by id', async () => {
        const response = await BaseTest.get(`finance/${loanId}`)
            .set('Authorization', `${access_token}`)
            .send({});
        expect(response.status).to.equal(200);
    });
    it('Should edit a loan', async () => {
        const response = await BaseTest.put(`finance/${loanId}`)
            .set('Authorization', `${access_token}`)
            .send({ currency: 'eur' });
        expect(response.status).to.equal(201);
    });
    it('Should save an edited comment without touching the balance', async () => {
        await BaseTest.post(`payment/${loanId}`)
            .set('Authorization', access_token)
            .send({ amount: 400, datePaid: '2020-07-27', currency: 'usd' });
        const before = await Loans.findOne({ loanId });
        await BaseTest.put(`finance/${loanId}`)
            .set('Authorization', access_token)
            .send({ comment: 'Edited' });
        const after = await Loans.findOne({ loanId });
        expect(after.comment).to.equal('Edited');
        expect(after.totalOwed).to.equal(before.totalOwed);
        expect(after.pendingPrinciple).to.equal(before.pendingPrinciple);
        expect(after.dateUpdated).to.equal(before.dateUpdated);
    });
    it('Should recalculate an edited loan and keep payments deducted', async () => {
        const dateDisbursed = dayjs().subtract(65, 'day').format('YYYY-MM-DD');
        await BaseTest.post(`payment/${loanId}`)
            .set('Authorization', access_token)
            .send({ amount: 400, datePaid: '2020-07-27', currency: 'usd' });
        await BaseTest.put(`finance/${loanId}`)
            .set('Authorization', access_token)
            .send({ amount: 1000, rate: 10, dateDisbursed });
        const loan = await Loans.findOne({ loanId });
        expect(loan.amount).to.equal('$1,000.00');
        expect(loan.months).to.equal(2);
        expect(loan.interestAmount).to.equal('$200.00');
        expect(loan.totalOwed).to.equal('$800.00');
        expect(loan.pendingPrinciple).to.equal('$800.00');
        expect(loan.dateUpdated).to.equal(
            dayjs().subtract(5, 'day').format('YYYY-MM-DD')
        );
    });
    it('Should reopen a cleared loan when an edit leaves money owed', async () => {
        await Loans.updateOne(
            { loanId },
            { dateCleared: '2020-08-01', totalOwed: '$0.00' }
        );
        await BaseTest.put(`finance/${loanId}`)
            .set('Authorization', access_token)
            .send({ amount: 1000 });
        expect((await Loans.findOne({ loanId })).dateCleared).to.equal(
            undefined
        );
    });
    it('Should accept a loan with an empty comment', async () => {
        const response = await BaseTest.post('finance')
            .set('Authorization', access_token)
            .send({ ...loan1, comment: '' });
        expect(response.status).to.equal(201);
    });
    it('Should reject a loan disbursed in the future', async () => {
        const dateDisbursed = dayjs().add(2, 'day').format('YYYY-MM-DD');
        const response = await BaseTest.post('finance')
            .set('Authorization', access_token)
            .send({ ...loan1, dateDisbursed });
        expect(response.status).to.equal(400);
    });

    it('Should keep loans where they have always been stored', () => {
        expect(Loans.collection.name).to.equal('finances');
    });
});
