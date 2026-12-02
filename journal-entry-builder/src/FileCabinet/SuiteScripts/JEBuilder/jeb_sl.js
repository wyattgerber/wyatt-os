/**
 * JE Builder Suitelet.
 *   GET   the page (paste / drop -> preview grid -> checks -> post), inside the normal NetSuite frame.
 *   POST  JSON { action: 'check' | 'post', header, table, source } -> JSON.
 *         'check' never writes. 'post' re-runs every check in the same request and posts only if all pass.
 *
 * Runs as the signed-in user's role (do not set "Execute As Role"), so NetSuite's own permissions apply and
 * the JE's Created By is the real person.
 *
 * @NApiVersion 2.1
 * @NScriptType Suitelet
 * @NModuleScope SameAccount
 */
define(['N/ui/serverWidget', 'N/file', 'N/runtime', 'N/crypto', 'N/encode', 'N/log', './jeb_core', './jeb_lookup', './jeb_post', './jeb_config'],
  function (serverWidget, file, runtime, crypto, encode, log, core, lookup, jebPost, config) {
    'use strict';

    const MAX_BODY = 8 * 1024 * 1024; // the source file travels base64 with the post

    function sha256Hex(text) {
      const h = crypto.createHash({ algorithm: crypto.HashAlg.SHA256 });
      h.update({ input: text, inputEncoding: encode.Encoding.UTF_8 });
      return h.digest({ outputEncoding: encode.Encoding.HEX });
    }

    // Univers LT Pro (Nussbaum design system), licensed for internal use: uploaded to the File Cabinet, never to the repo.
    // Missing files are skipped and the page falls back to Arial Narrow / Helvetica Neue.
    const FONTS = [
      ['Univers LT Pro Cond', 'UniversLTPro-Condensed.ttf', 400], ['Univers LT Pro Cond', 'UniversLTPro-BoldCond.ttf', 700],
      ['Univers LT Pro', 'UniversLTPro-45Light.ttf', 300], ['Univers LT Pro', 'UniversLTPro-55Roman.ttf', 400], ['Univers LT Pro', 'UniversLTPro-65Bold.ttf', 700],
    ];
    function fontFaces() {
      const rules = [];
      for (const [family, name, weight] of FONTS) {
        try {
          const f = file.load({ id: config.ASSET_DIR + 'fonts/' + name });
          if (f.url) rules.push(`@font-face{font-family:"${family}";src:url("${f.url}") format("truetype");font-weight:${weight};font-style:normal;font-display:swap}`);
        } catch (e) { /* not uploaded: fallback fonts */ }
      }
      return rules.length ? `<style>${rules.join('')}</style>` : '';
    }

    function asset(name) {
      return file.load({ id: config.ASSET_DIR + name }).getContents();
    }

    function currentUser() {
      const u = runtime.getCurrentUser();
      return { id: String(u.id), name: u.name, email: u.email };
    }

    function header(headers, name) {
      const k = Object.keys(headers || {}).find((x) => x.toLowerCase() === name.toLowerCase());
      return k ? headers[k] : undefined;
    }

    function sendJson(response, status, body) {
      response.setHeader({ name: 'Content-Type', value: 'application/json; charset=utf-8' });
      response.setHeader({ name: 'Cache-Control', value: 'no-store' });
      // Suitelets cannot set the HTTP status; the page reads `status` from the body.
      response.write(JSON.stringify(Object.assign({ status }, body)));
    }

    function page(context) {
      const resolver = lookup.createResolver();
      const boot = {
        user: currentUser().name,
        columns: core.columnSpec(config),
        subsidiaries: resolver.subsidiaries().filter((s) => !s.isinactive && !s.iselimination).map((s) => ({ id: s.id, name: s.fullname || s.name })),
        periods: resolver.periods().filter((p) => !p.isinactive).map((p) => ({ id: p.id, name: p.periodname, start: p.startdate, end: p.enddate, closed: p.closed || p.alllocked, adjust: p.isadjust })),
        maxLines: config.MAX_LINES,
        maxSourceBytes: config.MAX_SOURCE_BYTES,
        postReady: !!config.SOURCE_FOLDER_ID,
      };
      const html = core.renderPage(asset('jeb_page.html'), [asset('jeb_parse.js'), asset('jeb_page.js')], boot, fontFaces());
      const form = serverWidget.createForm({ title: 'Journal Entry Builder' });
      form.addField({ id: 'custpage_jeb', type: serverWidget.FieldType.INLINEHTML, label: ' ' }).defaultValue = html;
      context.response.writePage(form);
    }

    function api(context) {
      const req = context.request;
      // Custom header: a cross-site form cannot send it, so this blocks CSRF posts riding on the NetSuite session.
      if (header(req.headers, 'X-JEB') !== '1') return sendJson(context.response, 403, { error: 'Forbidden.' });
      const raw = req.body || '';
      if (raw.length > MAX_BODY) return sendJson(context.response, 413, { error: 'The upload is too large.' });
      let body;
      try { body = JSON.parse(raw); } catch (e) { return sendJson(context.response, 400, { error: 'Bad request.' }); }
      const action = body && body.action;
      if (action !== 'check' && action !== 'post') return sendJson(context.response, 400, { error: 'Unknown action.' });

      const user = currentUser();
      try {
        const input = core.normalizeInput(body, config);
        const result = core.checkEntry(input, lookup.createResolver(), { config, hash: sha256Hex });
        if (action === 'check' || !result.ok) return sendJson(context.response, 200, { result, posted: null });
        const posted = jebPost.postEntry(result, body.source, user);
        return sendJson(context.response, 200, { result, posted });
      } catch (e) {
        if (e instanceof core.BadInput || e instanceof jebPost.PostError) return sendJson(context.response, 400, { error: e.message });
        log.error('JE Builder: unexpected error', { action, user: user.email, name: e.name, message: e.message, stack: e.stack });
        return sendJson(context.response, 500, { error: 'Something went wrong in JE Builder. Nothing was posted. Details are in the script log.' });
      }
    }

    function onRequest(context) {
      if (context.request.method === 'GET') return page(context);
      if (context.request.method === 'POST') return api(context);
      return sendJson(context.response, 405, { error: 'Method not allowed.' });
    }

    return { onRequest };
  });
