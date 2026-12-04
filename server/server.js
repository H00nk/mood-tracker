// Практична №14 (варіант 3): найпростіший локальний сервер на Node.js.
// Використано вбудований модуль http - без жодних зовнішніх залежностей (npm install не потрібен).
//
// Що робить сервер:
//   1) GET /api/mood-entries          - усі демо-записи настрою (JSON);
//   2) GET /api/mood-entries?limit=N  - останні N записів за датою (query-параметр);
//   3) GET /api/mood-entries/:id      - один запис або 404 із JSON-повідомленням;
//   4) усе інше - статичні файли застосунку з теки ../mood-tracker (index.html, css, js).
// Застосунок і API роздає один сервер на одному порту, тому браузер бачить один origin
// і CORS для роботи на http://localhost:3000 не потрібен.
//
// Запуск: у теці server виконати  npm start  (або  node server.js).

'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT) || 3000;
const STATIC_DIR = path.resolve(__dirname, '..', 'mood-tracker');   // клієнтська частина
const DATA_FILE = path.join(__dirname, 'data', 'mood-entries.json');

// Локальні дані: читаємо файл один раз при старті. Форма запису така сама, як у
// практичних 6, 9 і 11: { id, date, mood (1-5), note }.
const moodEntries = JSON.parse(fs.readFileSync(DATA_FILE, 'utf-8'));

// Типи вмісту для статичних файлів (за розширенням).
const MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.ico': 'image/x-icon',
    '.txt': 'text/plain; charset=utf-8'
};

// Практична №15 (безпека). CORS: раніше стояло Access-Control-Allow-Origin: '*', тобто API
// записів настрою (особисті дані) міг читати скрипт із будь-якого сайту, відкритого в браузері
// на цьому ж комп'ютері. Тепер дозволено лише сторінки з localhost / 127.0.0.1 (будь-який порт,
// щоб працював Live Server), а Vary: Origin не дає кешу віддати відповідь іншому origin.
const LOCAL_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/;

function corsHeaders(req) {
    const origin = req.headers.origin;
    return origin && LOCAL_ORIGIN.test(origin)
        ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' }
        : { Vary: 'Origin' };
}

// Надсилає відповідь. Для HEAD тіло не передається, але заголовки (зокрема довжина) ті самі.
function send(req, res, status, contentType, body, extraHeaders = {}) {
    const payload = Buffer.from(body);
    res.writeHead(status, {
        'Content-Type': contentType,
        'Content-Length': payload.length,
        'X-Content-Type-Options': 'nosniff',   // браузер не «вгадує» тип і не виконує JSON/текст як скрипт
        ...extraHeaders
    });
    res.end(req.method === 'HEAD' ? undefined : payload);
}

// Відповідь у форматі JSON: правильний Content-Type і статус-код (200, 400, 404, ...).
// CORS-заголовки додаються лише для дозволених локальних origin (див. corsHeaders вище).
function sendJson(req, res, status, payload, extraHeaders = {}) {
    send(req, res, status, 'application/json; charset=utf-8', JSON.stringify(payload), {
        ...corsHeaders(req),
        'Cache-Control': 'no-store',
        ...extraHeaders
    });
}

// Записи за зростанням дати (за однакової дати - за id).
const sortedEntries = () => [...moodEntries]
    .sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);

// GET /api/mood-entries[?limit=N] - весь список або останні N записів.
function handleList(req, res, url) {
    const limit = url.searchParams.get('limit');
    if (limit === null) {
        return sendJson(req, res, 200, sortedEntries());
    }
    // limit має бути додатним цілим числом; інакше 400 (а не мовчки «весь список»).
    if (!/^[1-9]\d*$/.test(limit)) {
        return sendJson(req, res, 400, { error: 'Параметр limit має бути додатним цілим числом' });
    }
    sendJson(req, res, 200, sortedEntries().slice(-Number(limit)));
}

// GET /api/mood-entries/:id - один запис або 404.
function handleOne(req, res, rawId) {
    const entry = /^[1-9]\d*$/.test(rawId)
        ? moodEntries.find(item => item.id === Number(rawId))
        : undefined;
    if (!entry) {
        return sendJson(req, res, 404, { error: `Запис з id «${rawId}» не знайдено` });
    }
    sendJson(req, res, 200, entry);
}

// Роздача статичних файлів із теки застосунку.
async function serveStatic(req, res, pathname) {
    let relative;
    try {
        relative = decodeURIComponent(pathname);
    } catch {
        return sendJson(req, res, 400, { error: 'Некоректна адреса' });
    }
    if (relative.includes('\0')) {
        return sendJson(req, res, 400, { error: 'Некоректна адреса' });
    }
    if (relative.endsWith('/')) relative += 'index.html';       // '/' -> index.html

    // path.join прибирає '..' із шляху; далі перевіряємо, що результат не вийшов за межі теки.
    const filePath = path.join(STATIC_DIR, relative);
    if (filePath !== STATIC_DIR && !filePath.startsWith(STATIC_DIR + path.sep)) {
        return sendJson(req, res, 403, { error: 'Доступ заборонено' });
    }

    try {
        const stat = await fs.promises.stat(filePath);
        if (!stat.isFile()) throw Object.assign(new Error('not a file'), { code: 'ENOENT' });
        const body = await fs.promises.readFile(filePath);
        const type = MIME_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
        send(req, res, 200, type, body);
    } catch (error) {
        if (error.code === 'ENOENT' || error.code === 'ENOTDIR') {
            return sendJson(req, res, 404, { error: 'Не знайдено' });
        }
        throw error;                                              // решту обробить catch у сервері (500)
    }
}

const server = http.createServer(async (req, res) => {
    // Журнал у консоль: метод, адреса й код відповіді (видно, що запит дійшов до сервера).
    res.on('finish', () => console.log(`${req.method} ${req.url} -> ${res.statusCode}`));

    try {
        const url = new URL(req.url, 'http://localhost');
        const { pathname } = url;

        if (req.method === 'OPTIONS') {
            res.writeHead(204, {
                ...corsHeaders(req),
                'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS'
            });
            return res.end();
        }
        if (req.method !== 'GET' && req.method !== 'HEAD') {
            return sendJson(req, res, 405, { error: 'Метод не підтримується' }, { Allow: 'GET, HEAD, OPTIONS' });
        }

        if (pathname === '/api/mood-entries') return handleList(req, res, url);

        const one = pathname.match(/^\/api\/mood-entries\/([^/]+)$/);
        if (one) return handleOne(req, res, one[1]);

        if (pathname === '/api' || pathname.startsWith('/api/')) {
            return sendJson(req, res, 404, { error: 'Ендпоінт не знайдено' });
        }

        await serveStatic(req, res, pathname);
    } catch (error) {
        console.error(error);
        if (!res.headersSent) {
            sendJson(req, res, 500, { error: 'Внутрішня помилка сервера' });
        } else {
            res.end();
        }
    }
});

server.on('error', error => {
    if (error.code === 'EADDRINUSE') {
        console.error(`Порт ${PORT} уже зайнятий. Закрийте іншу програму або запустіть з іншим портом: PORT=3001 node server.js`);
    } else {
        console.error(error);
    }
    process.exit(1);
});

// Файл можна підключити в тестах (require), не запускаючи прослуховування порту.
if (require.main === module) {
    server.listen(PORT, () => console.log(`Сервер запущено на http://localhost:${PORT}`));
}

module.exports = server;
