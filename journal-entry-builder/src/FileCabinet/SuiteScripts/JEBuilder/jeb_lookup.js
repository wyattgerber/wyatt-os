/**
 * JE Builder lookups: the NetSuite side of the resolver used by jeb_core.checkEntry. Read-only SuiteQL.
 * User-typed keys only ever reach SQL as bound parameters. Everything is fetched once per request.
 *
 * Column names marked CONFIRM have not been run against the account yet (see README, "Unverified").
 *
 * @NApiVersion 2.1
 * @NModuleScope SameAccount
 */
define(['N/query'], function (query) {
  'use strict';

  const T = (v) => v === 'T' || v === true;
  const CHUNK = 500; // bound parameters per IN list

  function run(sql, params) {
    return query.runSuiteQL({ query: sql, params: params || [] }).asMappedResults();
  }

  function runChunked(sqlFor, values) {
    const out = [];
    for (let i = 0; i < values.length; i += CHUNK) {
      const part = values.slice(i, i + CHUNK);
      const { sql, params } = sqlFor(part.map(() => '?').join(', '), part);
      out.push(...run(sql, params));
    }
    return out;
  }

  function createResolver() {
    const memo = {};
    const once = (k, fn) => (k in memo ? memo[k] : (memo[k] = fn()));

    return {
      subsidiaries: () => once('subs', () => run(
        'SELECT id, name, fullname, parent, isinactive, iselimination FROM subsidiary ORDER BY fullname'
      ).map((r) => ({ id: String(r.id), name: r.name, fullname: r.fullname, parent: r.parent == null ? null : String(r.parent), isinactive: T(r.isinactive), iselimination: T(r.iselimination) }))),

      // Monthly and adjustment periods only. Dates as ISO text so they compare as strings.
      periods: () => once('periods', () => run(
        "SELECT id, periodname, TO_CHAR(startdate, 'YYYY-MM-DD') AS startdate, TO_CHAR(enddate, 'YYYY-MM-DD') AS enddate, " +
        'closed, alllocked, isadjust, isinactive FROM accountingperiod ' +
        "WHERE isquarter = 'F' AND isyear = 'F' ORDER BY startdate, isadjust, id"
      ).map((r) => ({ id: String(r.id), periodname: r.periodname, startdate: r.startdate, enddate: r.enddate, closed: T(r.closed), alllocked: T(r.alllocked), isadjust: T(r.isadjust), isinactive: T(r.isinactive) }))),

      // CONFIRM: account.eliminate, account.includechildren, and the accountsubsidiarymap table.
      accounts: (numbers) => {
        const upper = numbers.map((n) => String(n).toUpperCase());
        const rows = runChunked((ph, vals) => ({
          sql: 'SELECT id, acctnumber, accountsearchdisplayname AS name, accttype, isinactive, issummary, eliminate, includechildren ' +
               `FROM account WHERE UPPER(acctnumber) IN (${ph})`,
          params: vals,
        }), upper);
        const ids = rows.map((r) => String(r.id));
        const map = {};
        if (ids.length) {
          runChunked((ph, vals) => ({ sql: `SELECT account, subsidiary FROM accountsubsidiarymap WHERE account IN (${ph})`, params: vals }), ids)
            .forEach((m) => { (map[String(m.account)] = map[String(m.account)] || []).push(String(m.subsidiary)); });
        }
        return rows.map((r) => ({
          id: String(r.id), acctnumber: r.acctnumber, name: r.name, accttype: r.accttype,
          isinactive: T(r.isinactive), issummary: T(r.issummary), eliminate: T(r.eliminate), includechildren: T(r.includechildren),
          subsidiaries: map[String(r.id)] || [],
        }));
      },

      // Whole value list of one dimension (these lists are short). Custom segment value records have no fullname.
      dimension: (dim) => once('dim:' + dim.key, () => {
        if (!/^[a-z_][a-z0-9_]*$/i.test(dim.table)) throw new Error('Bad dimension table in jeb_config.js: ' + dim.table);
        const cols = dim.hierarchical ? 'id, name, fullname, externalid, isinactive' : 'id, name, externalid, isinactive';
        return run(`SELECT ${cols} FROM ${dim.table}`).map((r) => ({ id: String(r.id), name: r.name, fullname: r.fullname || null, externalid: r.externalid || null, isinactive: T(r.isinactive) }));
      }),

      // Customers and vendors whose ID, name or external ID is one of the keys. CONFIRM: customer.altname / vendor.altname.
      entities: (keys) => {
        const upper = keys.map((k) => String(k).trim().toUpperCase());
        const pick = (table, kind) => runChunked((ph, vals) => ({
          sql: `SELECT id, entityid, altname, externalid, isinactive FROM ${table} ` +
               `WHERE UPPER(entityid) IN (${ph}) OR UPPER(altname) IN (${ph}) OR UPPER(externalid) IN (${ph})`,
          params: vals.concat(vals, vals),
        }), upper).map((r) => ({ id: String(r.id), entityid: r.entityid, altname: r.altname, externalid: r.externalid || null, isinactive: T(r.isinactive), kind }));
        return pick('customer', 'customer').concat(pick('vendor', 'vendor'));
      },

      // Any transaction already carrying this external ID. CONFIRM: transaction.externalid.
      findByExternalId: (externalId) => {
        const r = run('SELECT id, tranid FROM transaction WHERE externalid = ?', [externalId]);
        return r.length ? { id: String(r[0].id), tranid: r[0].tranid } : null;
      },
    };
  }

  return { createResolver };
});
