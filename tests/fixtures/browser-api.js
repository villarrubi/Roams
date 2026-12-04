import { makeVerifier } from '../../backend/admin-password.js';
import { startServer } from '../../backend/server.js';

startServer(':memory:', await makeVerifier(process.env.ROAMS_E2E_PASSWORD));
