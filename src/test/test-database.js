const LOCAL_HOSTS = ['localhost', '127.0.0.1'];

const isTestDatabase = (address) => {
    if (!URL.canParse(address)) return false;
    const { protocol, hostname, pathname } = new URL(address);
    return (
        protocol === 'mongodb:' &&
        LOCAL_HOSTS.includes(hostname) &&
        /test/i.test(pathname)
    );
};

// The address is left out of the message, because it can hold a password
export const requireTestDatabase = (address) => {
    if (isTestDatabase(address)) return;
    throw new Error(
        'Tests stopped, because they delete everything in their database. ' +
            'Set MONGODB_URL in config/test.env to a database on localhost ' +
            'with "test" in its name.'
    );
};
