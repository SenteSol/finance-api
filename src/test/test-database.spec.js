import { expect } from 'chai';

import { requireTestDatabase } from './test-database';

describe('Test the test database check', () => {
    [
        'mongodb://localhost:27017/financeTest',
        'mongodb://127.0.0.1:27017/test',
        'mongodb://user:password@localhost:27017/financialServicesTest?authSource=admin',
    ].forEach((url) => {
        it(`Should accept ${url}`, () => {
            expect(() => requireTestDatabase(url)).to.not.throw();
        });
    });

    [
        ['a live database', 'mongodb+srv://cluster0.example.net/production'],
        ['a hosted test database', 'mongodb+srv://cluster0.example.net/test'],
        ['a local development database', 'mongodb://localhost:27017/finance'],
        ['no database name', 'mongodb://localhost:27017'],
        [
            'test only in the options',
            'mongodb://localhost/finance?appName=test',
        ],
        ['another server next to localhost', 'mongodb://localhost,db.net/test'],
        ['a server that starts like localhost', 'mongodb://localhost.net/test'],
        ['an address that makes no sense', 'test'],
        ['a missing address', undefined],
    ].forEach(([reason, url]) => {
        it(`Should refuse ${reason}`, () => {
            expect(() => requireTestDatabase(url)).to.throw('Tests stopped');
        });
    });

    it('Should not show the password when it refuses', () => {
        expect(() =>
            requireTestDatabase('mongodb://user:hunter2@db.net/production')
        )
            .to.throw()
            .with.property('message')
            .that.does.not.include('hunter2');
    });
});
