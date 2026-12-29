import Clients from '../models/Clients';
import shortid from 'shortid';

class ClientController {
    static async getAllClients(req, res) {
        const clients = await Clients.find({
            managerEmail: req.user.email,
        }).sort({ _id: -1 });
        if (clients.length === 0) {
            return res.status(200).json({
                message: 'There are no clients in the system',
            });
        }
        res.json(clients);
    }

    static async getClient(req, res) {
        const { id } = req.params;
        const client = await Clients.findOne({
            clientId: id,
            managerEmail: req.user.email,
        });
        if (!client) {
            return res.status(400).json({
                message: `There are no clients who exist with id: ${id}`,
            });
        }
        res.json(client);
    }

    static async getClientByManager(req, res) {
        const { email: managerEmail } = req.user;
        const clients = await Clients.find({ managerEmail }).sort({
            _id: -1,
        });
        res.json(clients);
    }

    static async addClient(req, res) {
        const { email: managerEmail } = req.user;
        const {
            clientName,
            address,
            city,
            country,
            clientContactEmail,
            clientContactNumber,
        } = req.body;
        const existingClient = await Clients.findOne({ clientContactEmail });
        if (existingClient) {
            return res.status(400).json({
                message: `The email: ${clientContactEmail} has been registered, please use a different email or confirm it is a new client`,
            });
        }
        const clientId = shortid.generate();
        const newClient = new Clients({
            clientId,
            clientName,
            address,
            managerEmail,
            city,
            country,
            clientContactEmail,
            clientContactNumber,
        });

        const client = await newClient.save();
        return res
            .status(201)
            .json({ client, message: 'You have  added a client' });
    }

    static async updateClient(req, res) {
        const { id } = req.params;
        const client = await Clients.findOne({
            clientId: id,
            managerEmail: req.user.email,
        });
        if (!client) {
            return res.status(400).json({
                message: `There are no clients with id: ${id}`,
            });
        }

        await client.set(req.body).save();
        return res.status(201).json({
            checkExistingClient: client,
            message: 'You have  updated the client',
        });
    }

    static async deleteClient(req, res) {
        const { id } = req.params;
        const client = await Clients.findOne({
            clientId: id,
            managerEmail: req.user.email,
        });
        if (!client) {
            return res.status(400).json({
                message: `There are no clients with id: ${id}`,
            });
        }
        await client.deleteOne();
        return res.status(204).json({});
    }
}

export default ClientController;
