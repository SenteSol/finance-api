import mongoose from 'mongoose';
const Schema = mongoose.Schema;

//Create Schema
const UserSchema = new Schema(
    {
        userId: {
            type: String,
            required: true,
        },
        firstName: {
            type: String,
            required: true,
        },
        lastName: {
            type: String,
            required: true,
        },
        email: {
            type: String,
            required: true,
        },
        password: {
            type: String,
            required: true,
        },
    },
    {
        // Keeps the password hash out of every response
        toJSON: {
            transform: (doc, user) => {
                delete user.password;
                return user;
            },
        },
    }
);

let User = mongoose.model('users', UserSchema);

export default User;
