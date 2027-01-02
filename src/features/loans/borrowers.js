import shortid from 'shortid';
import Clients from '../clients/clients.model';
import Loans from './loans.model';
import { IS_OPEN } from './queries/filters';

// Older loans only hold the client's name. They belong to a client when
// exactly one of the lender's clients has that name.
const findOnlyClientNamed = async (managerEmail, clientName) => {
    const matches = await Clients.find({
        managerEmail,
        clientName: { $eq: clientName },
    }).limit(2);
    return matches.length === 1 ? matches[0] : null;
};

// The client fields to store on a loan, or null for an unknown client id
export const resolveBorrower = async (managerEmail, { clientId, client }) => {
    const found = clientId
        ? await Clients.findOne({ managerEmail, clientId: { $eq: clientId } })
        : await findOnlyClientNamed(managerEmail, client);
    if (found) return { clientId: found.clientId, client: found.clientName };
    return clientId ? null : { clientId: undefined, client };
};

// Adds a client, and returns the fields to store on their loan
export const createBorrower = async (managerEmail, newClient) => {
    const { clientId, clientName } = await Clients.create({
        ...newClient,
        clientId: shortid.generate(),
        managerEmail,
    });
    return { clientId, client: clientName };
};

// Fills in the client id of older loans for the response, without saving it
export const withClientIds = async (loans, managerEmail) => {
    if (loans.every(({ clientId }) => clientId)) return loans;
    const idsByName = new Map();
    for (const client of await Clients.find({ managerEmail })) {
        const { clientName, clientId } = client;
        idsByName.set(
            clientName,
            idsByName.has(clientName) ? undefined : clientId
        );
    }
    loans.forEach((loan) => {
        loan.clientId ??= idsByName.get(loan.client);
    });
    return loans;
};

// The ids of the clients who have an open loan
export const findOpenBorrowerIds = async (managerEmail) => {
    const loans = await withClientIds(
        await Loans.find({ managerEmail, ...IS_OPEN }),
        managerEmail
    );
    return loans.map(({ clientId }) => clientId).filter(Boolean);
};

// Renames a client along with their loans, linking older ones on the way
export const saveClientChanges = async (client, changes) => {
    const { managerEmail, clientId, clientName: oldName } = client;
    const { clientName } = changes;
    if (!clientName || clientName === oldName) {
        return client.set(changes).save();
    }

    const ownsName = await findOnlyClientNamed(managerEmail, oldName);
    await client.set(changes).save();
    const isTheirs = ownsName
        ? { $or: [{ clientId }, { clientId: null, client: oldName }] }
        : { clientId };
    await Loans.updateMany(
        { managerEmail, ...isTheirs },
        { clientId, client: clientName }
    );
    return client;
};
