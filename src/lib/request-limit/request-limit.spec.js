import { expect } from 'chai';
import { BaseTest } from '../../test/base-test';
import User from '../../features/users/users.model';
import { REQUESTS_PER_MINUTE } from './request-limit';
import { user3 } from '../../test/mocks/users';

describe('Request limit', () => {
    const register = async (email) =>
        (await BaseTest.post('auth').send({ ...user3, email })).body.token;
    const getUser = (token) => BaseTest.get('auth').set('Authorization', token);

    beforeEach(() => User.deleteMany({}));
    after(() => User.deleteMany({}));

    it('counts requests for each lender on their own', async () => {
        const busy = await register('busy@example.com');
        const calm = await register('calm@example.com');
        const first = await getUser(busy);
        expect(first.status).to.equal(200);
        expect(first.headers['ratelimit-limit']).to.equal(
            String(REQUESTS_PER_MINUTE)
        );
        const remaining = async (token) =>
            Number((await getUser(token)).headers['ratelimit-remaining']);
        expect(await remaining(busy)).to.equal(REQUESTS_PER_MINUTE - 2);
        expect(await remaining(calm)).to.equal(REQUESTS_PER_MINUTE - 1);
    });
});
