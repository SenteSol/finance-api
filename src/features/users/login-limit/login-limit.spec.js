import { expect } from 'chai';
import { BaseTest } from '../../../test/base-test';
import User from '../users.model';
import { MAX_ATTEMPTS } from './login-limit';
import { user3 } from '../../../test/mocks/users';

describe('Login limit', () => {
    const login = (email, password = user3.password) =>
        BaseTest.post('auth/login').send({ email, password });

    const failTimes = async (email, times) => {
        for (let i = 0; i < times; i++) {
            expect((await login(email, 'wrong')).status).to.equal(400);
        }
    };

    const register = (email) =>
        BaseTest.post('auth').send({ ...user3, email });

    beforeEach(() => User.deleteMany({}));
    after(() => User.deleteMany({}));

    it('stops guesses after ten wrong passwords', async () => {
        await register('guessed@example.com');
        await register('other@example.com');
        await failTimes('guessed@example.com', MAX_ATTEMPTS);

        const { status, body } = await login('Guessed@example.com');
        expect(status).to.equal(429);
        expect(body.message).to.match(/too many attempts.*15 minutes/i);
        expect((await login('other@example.com')).status).to.equal(201);
    });

    it('lets someone in who remembers their password in time', async () => {
        await register('forgetful@example.com');
        await failTimes('forgetful@example.com', MAX_ATTEMPTS - 1);
        expect((await login('forgetful@example.com')).status).to.equal(201);
    });
});
