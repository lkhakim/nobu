(function () {
  var SECRET_KEY = 'nobu_client_secret';

  function loadSecret() {
    try { return localStorage.getItem(SECRET_KEY) || ''; } catch (e) { return ''; }
  }

  function saveSecret(val) {
    try { localStorage.setItem(SECRET_KEY, val); } catch (e) {}
  }

  var clientSecret = loadSecret();

  function addSecretUI() {
    var div = document.createElement('div');
    div.id = 'nobu-secret-bar';
    div.innerHTML =
      '<style>' +
      '#nobu-secret-bar{position:fixed;bottom:12px;right:12px;z-index:9999;display:flex;align-items:center;gap:8px;background:#1a1a2e;color:#fff;padding:8px 14px;border-radius:8px;font-size:13px;box-shadow:0 2px 12px rgba(0,0,0,.3);font-family:monospace}' +
      '#nobu-secret-bar input{background:#16213e;color:#fff;border:1px solid #0f3460;border-radius:4px;padding:4px 8px;font-family:monospace;font-size:12px;width:200px}' +
      '#nobu-secret-bar .ns-label{color:#aaa}' +
      '#nobu-secret-bar .ns-save{background:#00e676;color:#003300;border:none;border-radius:4px;padding:4px 10px;cursor:pointer;font-weight:600;font-size:12px}' +
      '#nobu-secret-bar .ns-status{color:#00e676;font-size:11px}' +
      '</style>' +
      '<span class="ns-label">Client Secret</span>' +
      '<input id="ns-input" type="password" value="' + clientSecret + '" placeholder="client-secret">' +
      '<button class="ns-save" id="ns-save">Set</button>' +
      '<span class="ns-status" id="ns-status">' + (clientSecret ? 'ready' : 'not set') + '</span>';
    document.body.appendChild(div);

    document.getElementById('ns-save').addEventListener('click', function () {
      clientSecret = document.getElementById('ns-input').value;
      saveSecret(clientSecret);
      document.getElementById('ns-status').textContent = clientSecret ? 'ready' : 'not set';
    });
  }

  function pad(n) { return n.toString(16).padStart(2, '0'); }

  async function computeHmac(method, url, token, bodyStr, ts, secret) {
    var minified = '';
    if (bodyStr) {
      try { minified = JSON.stringify(JSON.parse(bodyStr)); } catch (e) { minified = bodyStr; }
    }
    var hashBuf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(minified));
    var hashArr = Array.from(new Uint8Array(hashBuf));
    var bodyHash = hashArr.map(function (b) { return pad(b); }).join('').toLowerCase();
    var stringToSign = method + ':' + url + ':' + token + ':' + bodyHash + ':' + ts;
    var key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-512' }, false, ['sign']);
    var sigBuf = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(stringToSign));
    return btoa(String.fromCharCode.apply(null, new Uint8Array(sigBuf)));
  }

  function extractRelativeUrl(fullUrl) {
    try {
      var u = new URL(fullUrl);
      return u.pathname + u.search;
    } catch (e) { return fullUrl; }
  }

  var origBundle = window.SwaggerUIBundle;
  function nobuBundle(opts) {
    var origInterceptor = opts.requestInterceptor;

    opts.requestInterceptor = function (req) {
      if (!clientSecret) {
        console.warn('[Nobu] No client secret set — X-SIGNATURE will not be auto-generated');
        return origInterceptor ? origInterceptor(req) : req;
      }

      var method = req.method;
      var url = extractRelativeUrl(req.url);
      var body = req.body || '';
      var token = (req.headers['Authorization'] || '').replace('Bearer ', '');
      var ts = req.headers['X-TIMESTAMP'];

      if (method && url && ts) {
        return computeHmac(method, url, token, body, ts, clientSecret).then(function (sig) {
          req.headers['X-SIGNATURE'] = sig;
          console.log('[Nobu] X-SIGNATURE auto-generated');
          return origInterceptor ? origInterceptor(req) : req;
        });
      }

      return origInterceptor ? origInterceptor(req) : req;
    };

    return origBundle(opts);
  }

  // Copy static properties from original (presets, plugins, etc.)
  for (var key in origBundle) {
    if (origBundle.hasOwnProperty(key)) {
      nobuBundle[key] = origBundle[key];
    }
  }
  // Also copy non-enumerable properties
  var staticKeys = ['presets', 'plugins'];
  for (var i = 0; i < staticKeys.length; i++) {
    if (origBundle[staticKeys[i]] !== undefined) {
      nobuBundle[staticKeys[i]] = origBundle[staticKeys[i]];
    }
  }

  window.SwaggerUIBundle = nobuBundle;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', addSecretUI);
  } else {
    addSecretUI();
  }
})();
