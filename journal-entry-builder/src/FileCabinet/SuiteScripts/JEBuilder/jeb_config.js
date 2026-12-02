/**
 * JE Builder settings. The only file an admin should need to edit between sandbox and production.
 * Items marked CONFIRM are assumptions that have not been checked against the account yet.
 *
 * @NApiVersion 2.1
 * @NModuleScope SameAccount
 */
define([], function () {
  return {
    // File Cabinet folder (internal ID) where each upload's source file is saved and then attached to the JE.
    // Posting is refused until this is set: every JE must carry its source file. CONFIRM: create the folder.
    SOURCE_FOLDER_ID: null,

    // Where the Suitelet reads its page files from (File Cabinet path, no leading slash).
    ASSET_DIR: 'SuiteScripts/JEBuilder/',

    // External IDs stamped on every JE: PREFIX + user JE # (sanitised) or PREFIX + first 32 hex of a content hash.
    EXTERNAL_ID_PREFIX: 'JEB-',

    MAX_LINES: 1000,
    MAX_SOURCE_BYTES: 5 * 1024 * 1024,

    // Line dimensions, in column order. `field` is the journal line field id; `table` is the SuiteQL list table
    // used to resolve names / external IDs to internal IDs. A dimension with field: null is switched off: a
    // non-blank value in its column is an error, so data is never silently dropped.
    DIMENSIONS: [
      { key: 'department', label: 'Department', field: 'department', table: 'department', hierarchical: true },
      { key: 'class', label: 'Profit Center', field: 'class', table: 'classification', hierarchical: true },
      { key: 'location', label: 'Location', field: 'location', table: 'location', hierarchical: true },
      // Field id validated read-only by the Excel add-in; the value table name is CONFIRM.
      { key: 'mode', label: 'Mode', field: 'cseg_appf_mode', table: 'customrecord_cseg_appf_mode', hierarchical: false },
      // CONFIRM: run netsuite-excel/scripts/Probe-Segments.ps1, then set field (cseg_...) and table
      // (customrecord_cseg_...). Until then a Service Type value is an error.
      { key: 'serviceType', label: 'Service Type', field: null, table: null, hierarchical: false },
    ],

    // Which dimensions each account type must have on its line. Types are SuiteQL account.accttype codes.
    // CONFIRM with the controller: these are a starting point, not the company policy.
    REQUIRED_DIMENSIONS: [
      { accountTypes: ['Income', 'OthIncome', 'COGS', 'Expense', 'OthExpense'], require: ['department', 'class', 'location'] },
      // Example once confirmed: { accountTypes: ['Income', 'COGS'], require: ['mode', 'serviceType'] },
    ],

    // Account types that need a customer / vendor in the Name column (NetSuite rejects these lines otherwise).
    NAME_REQUIRED: { AcctRec: 'customer', AcctPay: 'vendor' },

    // Phase 1 posts standard JEs only. Statistical accounts arrive in Phase 2.
    BLOCKED_ACCOUNT_TYPES: { Stat: 'Statistical accounts need a Statistical JE (Phase 2).' },
  };
});
