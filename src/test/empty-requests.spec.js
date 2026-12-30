import { expect } from 'chai';
import { BaseTest } from './base-test';
import User from '../features/users/users.model';
import { user3 } from './mocks/users';

describe('Requests without a body', () => {
    let token;

    before(async () => {
        await User.deleteMany({});
        ({ token } = (await BaseTest.post('auth').send(user3)).body);
    });
    after(() => User.deleteMany({}));

    ['auth', 'auth/login', 'client', 'finance', 'payment/loan-1'].forEach(
        (url) =>
            it(`says what is missing from ${url}`, async () => {
                const { status, body } = await BaseTest.post(url).set(
                    'Authorization',
                    token
                );
                expect(status).to.equal(400);
                expect(body.message).to.equal('Validation failed');
                expect(body.validation.body.message).to.match(
                    /is required|must contain at least one of/
                );
            })
    );
});
