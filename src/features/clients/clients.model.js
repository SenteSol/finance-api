import mongoose from 'mongoose';
const Schema = mongoose.Schema;

//Create Schema
// A name and number are enough to start with
const ClientSchema = new Schema({
    clientId: {
        type: String,
        required: true,
    },
    clientName: {
        type: String,
        required: true,
    },
    address: {
        type: String,
        required: false,
    },
    managerEmail: {
        type: String,
        required: true,
    },
    city: {
        type: String,
        required: false,
    },
    country: {
        type: String,
        required: false,
    },
    clientContactEmail: {
        type: String,
        required: false,
    },
    clientContactNumber: {
        type: String,
        required: true,
    },
});

let Clients = mongoose.model('client', ClientSchema);

export default Clients;
