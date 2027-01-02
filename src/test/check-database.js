// Mocha loads this before any test, so before anything connects
// Without the .js, Mocha hides the message behind an import error
import { requireTestDatabase } from './test-database.js';

requireTestDatabase(process.env.MONGODB_URL);
