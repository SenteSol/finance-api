import { spawn } from 'child_process';
import mongoose from 'mongoose';

const PORT = 5056;
export const ADDRESS = `http://localhost:${PORT}`;

// A database of its own, next to the one the other tests wipe
const databaseUrl = () => {
    const url = new URL(process.env.MONGODB_URL);
    url.pathname += 'E2e';
    return url.href;
};

// Runs the app in a process of its own, the way it runs when it is live
export const startServer = (env = {}) => {
    const server = spawn(
        process.execPath,
        ['node_modules/@babel/node/bin/babel-node.js', 'src/index.js'],
        {
            env: {
                ...process.env,
                NODE_ENV: 'production',
                PORT,
                MONGODB_URL: databaseUrl(),
                ...env,
            },
            // A group, so that stopping it also stops what babel-node starts
            detached: true,
        }
    );
    let output = '';
    const waiting = new Set();
    const collect = (chunk) => {
        output += chunk;
        waiting.forEach((check) => check());
    };
    server.stdout.on('data', collect);
    server.stderr.on('data', collect);
    const exited = new Promise((resolve) => server.on('exit', resolve));

    return {
        exited,
        // Resolves once the server has written the text
        prints: (text) =>
            new Promise((resolve, reject) => {
                const check = () => {
                    if (!output.includes(text)) return;
                    waiting.delete(check);
                    resolve();
                };
                waiting.add(check);
                check();
                exited.then(() =>
                    reject(new Error(`The server stopped:\n${output}`))
                );
            }),
        stop: () => {
            if (server.exitCode === null) process.kill(-server.pid);
            return exited;
        },
    };
};

export const openDatabase = async () => {
    const connection = await mongoose
        .createConnection(databaseUrl())
        .asPromise();
    await connection.dropDatabase();
    return connection;
};

// Sends requests as one lender, or as nobody without a token
export const createCaller = (token) => async (method, path, body) => {
    const response = await fetch(`${ADDRESS}/${path}`, {
        method,
        headers: {
            'Content-Type': 'application/json',
            ...(token && { Authorization: token }),
        },
        body: body && JSON.stringify(body),
    });
    // Requests without a login are refused in plain text
    const isJson = response.headers.get('content-type')?.includes('json');
    const answer = isJson ? await response.json() : await response.text();
    return { status: response.status, body: answer };
};
