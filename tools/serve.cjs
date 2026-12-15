/*
 * 静态页面服务器（盘符无关 / 零依赖 / 自动版本号）
 * ---------------------------------------------------------------
 * 用途：替代 `python -m http.server 8099`，监听 0.0.0.0:8099。
 * 关键能力：返回 index.html 时，自动给所有本地 js/css 引用注入
 *   `?v=<该文件最后修改时间的整数>`。改了任何 js 文件，mtime 变化，
 *   版本号自动更新，浏览器必定重新拉取最新代码 —— 永远不用手动升版本号。
 *
 * 启动：node tools/serve.cjs [port]     默认 8099
 * 依赖：仅 Node 内置模块，无需 npm install。
 * 路径：以 __dirname 的父目录（项目根）为 web 根，跟硬盘插哪个盘符无关。
 */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');           // 项目根目录（盘符由实际挂载决定）
const PORT = parseInt(process.argv[2], 10) || 8099;
const HOST = '0.0.0.0';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js':   'application/javascript; charset=utf-8',
  '.css':  'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png':  'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.gif':  'image/gif', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
  '.wasm': 'application/wasm', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf',
  '.txt':  'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8'
};

// 文件版本号 = mtime 毫秒（13 位整数）。文件一改，值必变。
function fileVersion(relPath) {
  try {
    const st = fs.statSync(path.join(ROOT, relPath));
    return String(Math.floor(st.mtimeMs));
  } catch (_) {
    return '0'; // 文件不存在时不注入
  }
}

// 给 index.html 里的本地 <script src> / <link href> 自动注入/刷新 ?v=
function injectVersions(html) {
  return html.replace(
    /(<(?:script|link)\b[^>]*?\b(?:src|href)\s*=\s*["'])([^"']+?\.(?:js|css))(\?v=[^"']*)?(["'])/gi,
    (full, head, url, _oldVer, tail) => {
      // 跳过外链（http/https///data:）
      if (/^(?:https?:)?\/\//i.test(url) || /^data:/i.test(url)) return full;
      const rel = url.replace(/^\.?\//, '');
      const ver = fileVersion(rel);
      // 文件不存在时保持原样，避免注入 ?v=0 影响兜底
      if (ver === '0') return full;
      return head + url + '?v=' + ver + tail;
    }
  );
}

const server = http.createServer((req, res) => {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  } catch (_) {
    res.writeHead(400); res.end('bad request'); return;
  }
  if (pathname === '/' || pathname.endsWith('/')) pathname += 'index.html';

  // 防目录穿越：规范化后必须仍在 ROOT 内
  const full = path.normalize(path.join(ROOT, pathname.replace(/^\/+/, '')));
  if (full !== ROOT && !full.startsWith(ROOT + path.sep)) {
    res.writeHead(403); res.end('forbidden'); return;
  }

  fs.readFile(full, (err, buf) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('404 Not Found');
      return;
    }
    const ext = path.extname(full).toLowerCase();
    const headers = {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache',            // 双保险：即使版本号逻辑漏了也不缓存旧代码
      'Access-Control-Allow-Origin': '*'
    };
    if (ext === '.html') {
      let body = buf.toString('utf8');
      if (path.basename(full).toLowerCase() === 'index.html') body = injectVersions(body);
      res.writeHead(200, headers);
      res.end(body);
    } else {
      res.writeHead(200, headers);
      res.end(buf);
    }
  });
});

server.listen(PORT, HOST, () => {
  console.log('TD static server (auto-version) listening on http://' + HOST + ':' + PORT);
  console.log('web root: ' + ROOT);
});
