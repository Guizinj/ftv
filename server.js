// Servidor opcional para visualizar. Também é possível abrir index.html diretamente.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const root = __dirname;
const port = Number(process.env.PORT || 4173);
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8' };
http.createServer((req, res) => {
  let pathname;
  try { pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); } catch { res.writeHead(400).end('Requisição inválida.'); return; }
  const filename = pathname === '/' ? 'index.html' : pathname.slice(1);
  if (!['index.html', 'assets/css/styles.css', 'assets/js/app.js', 'assets/js/engine.js', 'assets/js/football-engine.js', 'assets/js/football-ui.js'].includes(filename)) { res.writeHead(404).end('Arquivo não encontrado.'); return; }
  fs.readFile(path.join(root, filename), (error, data) => {
    if (error) { res.writeHead(404).end('Arquivo não encontrado.'); return; }
    res.writeHead(200, { 'Content-Type': types[path.extname(filename)], 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' }); res.end(data);
  });
}).listen(port, '127.0.0.1', () => console.log(`Feras Futevôlei disponível em http://127.0.0.1:${port}`));
