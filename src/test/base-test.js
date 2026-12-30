import supertest from 'supertest';

import app from '..';

const env = process.env;

export const mongodbURI = `${env.MONGODB_URL}`;

const version = '/';

export class BaseTest {
    static appInstance = supertest(app);

    static get = (url) => {
        return BaseTest.appInstance.get(`${version}${url}`);
    };

    static post = (url) => {
        return BaseTest.appInstance.post(`${version}${url}`);
    };

    static put = (url) => {
        return BaseTest.appInstance.put(`${version}${url}`);
    };

    static delete = (url) => {
        return BaseTest.appInstance.delete(`${version}${url}`);
    };
}
