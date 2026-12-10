// The real payments client, except that asking to cancel a paid booking and the admin's decision run through
// the real server code (see fakePayments.js). For screen tests that otherwise want an unreachable server:
//   jest.mock('../paymentsClient', () => require('../testing/partialPayments'));
const real = jest.requireActual('../paymentsClient');
const fake = require('./fakePayments');

module.exports = { ...real, requestCancel: fake.requestCancel, decideCancel: fake.decideCancel };
