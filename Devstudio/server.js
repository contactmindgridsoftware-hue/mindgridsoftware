const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 4173;
const ROOT = __dirname;

// Load single control key from js/config.js (1 = restrict, anything else = allow)
require(path.join(ROOT, 'js', 'config.js'));
const FILE_KEY =
  globalThis.__STUDIO_CONFIG && globalThis.__STUDIO_CONFIG.RESTRICT_INSPECT !== undefined
    ? globalThis.__STUDIO_CONFIG.RESTRICT_INSPECT
    : 0;
const EFFECTIVE_KEY = process.env.RESTRICT_INSPECT !== undefined ? process.env.RESTRICT_INSPECT : FILE_KEY;
const RESTRICT_MODE = String(EFFECTIVE_KEY) === '1';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.sql': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

function minifyCss(css) {
  let out = '';
  let inSingle = false;
  let inDouble = false;
  let inComment = false;
  for (let i = 0; i < css.length; i++) {
    const ch = css[i];
    const next = css[i + 1];
    if (inComment) {
      if (ch === '*' && next === '/') {
        inComment = false;
        i++;
      }
      continue;
    }
    if (!inSingle && !inDouble && ch === '/' && next === '*') {
      inComment = true;
      i++;
      continue;
    }
    if (ch === "'" && !inDouble && css[i - 1] !== '\\') inSingle = !inSingle;
    else if (ch === '"' && !inSingle && css[i - 1] !== '\\') inDouble = !inDouble;
    out += ch;
  }
  return out
    .replace(/\r?\n/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s*([{}:;,])\s*/g, '$1')
    .replace(/;}/g, '}')
    .trim();
}

function xorEncode(str, keyBuf) {
  const src = Buffer.from(str, 'utf8');
  const out = Buffer.allocUnsafe(src.length);
  for (let i = 0; i < src.length; i++) {
    out[i] = src[i] ^ keyBuf[i % keyBuf.length];
  }
  return out.toString('base64');
}

function buildProtectedArtifacts() {
  const indexHtml = fs.readFileSync(path.join(ROOT, 'devstudio.html'), 'utf8');
  const cssRaw = fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8');
  const cssMin = minifyCss(cssRaw);

  const titleMatch = indexHtml.match(/<title>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? titleMatch[1] : 'SQL & Oracle Query Studio';

  const bodyMatch = indexHtml.match(/<body>([\s\S]*?)<\/body>/i);
  const rawBody = bodyMatch ? bodyMatch[1] : '';

  const scriptRegex = /<script\b[^>]*\bsrc="([^"]+)"[^>]*><\/script>/gi;
  const scriptPaths = [];
  let m;
  while ((m = scriptRegex.exec(rawBody)) !== null) {
    scriptPaths.push(m[1].split('?')[0]);
  }

  const bodyHtml = rawBody
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .trim();

  const modules = scriptPaths.map((rel) => {
    const abs = path.join(ROOT, rel);
    return fs.readFileSync(abs, 'utf8');
  });

  const payloadJson = JSON.stringify({ c: cssMin, h: bodyHtml, m: modules });
  const keyBuf = crypto.randomBytes(32);
  const keyArray = Array.from(keyBuf);
  const encoded = xorEncode(payloadJson, keyBuf);

  const shellHtml =
    '<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8" />' +
    '<meta name="viewport" content="width=device-width, initial-scale=1.0" />' +
    '<title>' + title + '</title></head>' +
    '<body><div id="__app_mount"></div><script src="/assets/runtime.js?v=37"></script></body></html>';

  const runtimeJs =
    '(function(){' +
    'try{var s=document.currentScript;if(s&&s.parentNode)s.parentNode.removeChild(s);}catch(_){}' +
    'var k=' + JSON.stringify(keyArray) + ',' +
    'b=' + JSON.stringify(encoded) + ',' +
    'r=atob(b),u=new Uint8Array(r.length);' +
    'for(var i=0;i<r.length;i++)u[i]=r.charCodeAt(i)^k[i%k.length];' +
    'var p=JSON.parse(new TextDecoder("utf-8").decode(u));' +
    'var st=document.createElement("style");st.textContent=p.c;document.head.appendChild(st);' +
    'var mt=document.getElementById("__app_mount");if(mt)mt.outerHTML=p.h;' +
    'for(var j=0;j<p.m.length;j++){(0,eval)(p.m[j]);}' +
    '})();';

  return { shellHtml, runtimeJs };
}

let cachedProtected = RESTRICT_MODE ? buildProtectedArtifacts() : null;

const server = http.createServer((req, res) => {
  const reqPath = (req.url || '/').split('?')[0];
  const safeFilePath = path.resolve(ROOT, '.' + reqPath);
  const insideRoot = safeFilePath === ROOT || safeFilePath.startsWith(ROOT + path.sep);
  const normRel = insideRoot ? '/' + path.relative(ROOT, safeFilePath).replace(/\\/g, '/').toLowerCase() : '';

  if (RESTRICT_MODE) {
    if (reqPath === '/assets/runtime.js') {
      res.writeHead(200, {
        'Content-Type': 'application/javascript; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff'
      });
      res.end(cachedProtected.runtimeJs);
      return;
    }

    if (
      !insideRoot ||
      normRel === '/styles.css' ||
      normRel.startsWith('/js/') ||
      normRel === '/server.js' ||
      normRel === '/package.json' ||
      normRel.startsWith('/.')
    ) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }

    if (reqPath !== '/' && normRel !== '/devstudio.html' && normRel !== '/index.html') {
      fs.stat(safeFilePath, (err, stat) => {
        if (!err && stat.isFile()) {
          const ext = path.extname(safeFilePath).toLowerCase();
          res.writeHead(200, {
            'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
            'Cache-Control': 'no-store'
          });
          fs.createReadStream(safeFilePath).pipe(res);
        } else {
          res.writeHead(200, {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-store',
            'X-Content-Type-Options': 'nosniff'
          });
          res.end(cachedProtected.shellHtml);
        }
      });
      return;
    }

    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff'
    });
    res.end(cachedProtected.shellHtml);
    return;
  }

  // Allow mode (RESTRICT_INSPECT !== 1): keep js/config.js synced if overridden via env
  if (normRel === '/js/config.js' && process.env.RESTRICT_INSPECT !== undefined) {
    res.writeHead(200, {
      'Content-Type': 'application/javascript; charset=utf-8',
      'Cache-Control': 'no-store'
    });
    res.end(
      '(function(r){r.__STUDIO_CONFIG={RESTRICT_INSPECT:' +
        JSON.stringify(EFFECTIVE_KEY) +
        '};})(typeof window!=="undefined"?window:globalThis);'
    );
    return;
  }

  let filePath = !insideRoot || reqPath === '/' ? path.join(ROOT, 'devstudio.html') : safeFilePath;
  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) {
      filePath = path.join(ROOT, 'devstudio.html');
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
  });
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`SQL & Oracle Query Studio running at http://127.0.0.1:${PORT} (${RESTRICT_MODE ? 'restricted' : 'allowed'} mode)`);
});
