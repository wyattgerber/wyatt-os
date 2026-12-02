// Fake NetSuite data for the tests and the preview. Shapes match what jeb_lookup.js returns.
const SUBSIDIARIES = [
  { id: '1', name: 'Parent Company', fullname: 'Parent Company', parent: null, isinactive: false, iselimination: false },
  { id: '2', name: 'NTS', fullname: 'Parent Company : NTS', parent: '1', isinactive: false, iselimination: false },
  { id: '3', name: 'Creative Transportation - CTI', fullname: 'Parent Company : Creative Transportation - CTI', externalid: 'CTI', parent: '1', isinactive: false, iselimination: false },
  { id: '9', name: 'Elimination', fullname: 'Parent Company : Elimination', parent: '1', isinactive: false, iselimination: true },
];

const PERIODS = [
  { id: '101', periodname: 'Oct 2026', startdate: '2026-10-01', enddate: '2026-10-31', closed: true, alllocked: true, isadjust: false, isinactive: false },
  { id: '102', periodname: 'Nov 2026', startdate: '2026-11-01', enddate: '2026-11-30', closed: false, alllocked: false, isadjust: false, isinactive: false },
  { id: '103', periodname: 'Dec 2026', startdate: '2026-12-01', enddate: '2026-12-31', closed: false, alllocked: false, isadjust: false, isinactive: false },
  { id: '104', periodname: 'Adjust Dec 2026', startdate: '2026-12-01', enddate: '2026-12-31', closed: false, alllocked: false, isadjust: true, isinactive: false },
];

const acct = (id, acctnumber, name, accttype, extra = {}) => ({ id, acctnumber, name: `${acctnumber} ${name}`, accttype, isinactive: false, issummary: false, eliminate: false, includechildren: true, subsidiaries: ['1'], ...extra });
const ACCOUNTS = [
  acct('10', '1040', 'Operating Cash', 'Bank'),
  acct('11', '1210', 'Accounts Receivable', 'AcctRec'),
  acct('12', '1900', 'Intercompany Receivable', 'OthCurrAsset', { eliminate: true }),
  acct('13', '2000', 'Accounts Payable', 'AcctPay'),
  acct('14', '2100', 'Accrued Expenses', 'OthCurrLiab'),
  acct('15', '4000', 'Freight Revenue', 'Income'),
  acct('16', '6100', 'Fuel Expense', 'Expense'),
  acct('17', '6200', 'Old Tolls', 'Expense', { isinactive: true }),
  acct('18', '6000', 'Operating Expenses', 'Expense', { issummary: true }),
  acct('19', '9100', 'Miles', 'Stat'),
  acct('20', '1050', 'CTI Only Cash', 'Bank', { subsidiaries: ['3'], includechildren: false }),
  acct('21', '6300', 'Repairs', 'Expense'),
  acct('22', '6300', 'Repairs (dup)', 'Expense'),
  acct('23', '2900', 'Intercompany Payable', 'OthCurrLiab', { eliminate: true }),
];

const DIMENSIONS = {
  department: [
    { id: '1', name: 'Accounting', fullname: 'Admin : Accounting', externalid: 'D100', isinactive: false },
    { id: '2', name: 'Operations', fullname: 'Operations', externalid: 'D200', isinactive: false },
    { id: '3', name: 'Shop', fullname: 'Operations : Shop', externalid: null, isinactive: false },
    { id: '4', name: 'Shop', fullname: 'Admin : Shop', externalid: null, isinactive: false },
    { id: '5', name: 'Closed Dept', fullname: 'Closed Dept', externalid: null, isinactive: true },
  ],
  class: [
    { id: '1', name: 'Caterpillar', fullname: 'Dedicated : Caterpillar', externalid: 'PC-CAT', isinactive: false },
    { id: '2', name: 'OTR', fullname: 'OTR', externalid: null, isinactive: false },
  ],
  location: [
    { id: '1', name: 'West', fullname: 'West', externalid: null, isinactive: false },
    { id: '2', name: 'Normal', fullname: 'Normal', externalid: 'HQ', isinactive: false },
  ],
  mode: [
    { id: '1', name: 'Truckload', fullname: null, externalid: null, isinactive: false },
    { id: '2', name: 'Brokerage', fullname: null, externalid: null, isinactive: false },
  ],
};

const ENTITIES = [
  { id: '500', entityid: 'C100 Caterpillar Inc', altname: 'Caterpillar Inc', externalid: 'CUST-100', isinactive: false, kind: 'customer' },
  { id: '600', entityid: 'V200 Pilot Fuel', altname: 'Pilot Fuel', externalid: null, isinactive: false, kind: 'vendor' },
  { id: '700', entityid: 'IC-CTI', altname: 'Creative Transportation (IC)', externalid: null, isinactive: false, kind: 'customer' },
];

/** Resolver over the fixtures; `posted` holds external IDs that already exist. */
function fixtureResolver(posted = {}) {
  const calls = { accounts: 0, dimension: 0, entities: 0 };
  return {
    calls,
    subsidiaries: () => SUBSIDIARIES,
    periods: () => PERIODS,
    accounts: (numbers) => { calls.accounts++; const u = numbers.map((n) => n.toUpperCase()); return ACCOUNTS.filter((a) => u.includes(a.acctnumber.toUpperCase())); },
    dimension: (dim) => { calls.dimension++; return DIMENSIONS[dim.key] || []; },
    entities: (keys) => {
      calls.entities++;
      const u = keys.map((k) => k.trim().toUpperCase());
      return ENTITIES.filter((e) => [e.entityid, e.altname, e.externalid].some((v) => v && u.includes(v.toUpperCase())));
    },
    findByExternalId: (id) => posted[id] || null,
  };
}

module.exports = { SUBSIDIARIES, PERIODS, ACCOUNTS, DIMENSIONS, ENTITIES, fixtureResolver };
