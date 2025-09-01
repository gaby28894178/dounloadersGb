const express = require('express');
const ytdl = require('@distube/ytdl-core');
const YTDlpWrap = require('yt-dlp-wrap').default;
const ytpl = require('ytpl');
const playdl = require('play-dl');
const ffmpeg = require('fluent-ffmpeg');
const ffmpegStatic = require('ffmpeg-static');
const path = require('path');
const fs = require('fs');
const cors = require('cors');
const http = require('http');

// Sistema de logging silencioso
const SILENT_MODE = true; // Cambiar a false para ver todos los logs

const logger = {
    log: (...args) => {
        if (!SILENT_MODE) console.log(...args);
    },
    error: (...args) => {
        if (!SILENT_MODE) console.error(...args);
    },
    info: (...args) => {
        // Solo mostrar información importante
        console.log(...args);
    },
    warn: (...args) => {
        if (!SILENT_MODE) console.warn(...args);
    }
};

// Inicializar yt-dlp como fallback
const ytDlp = new YTDlpWrap();

// Deshabilitar archivos de debug de ytdl-core
if (ytdl.cache) {
    if (ytdl.cache.sig) {
        ytdl.cache.sig.set = () => {};
    }
    if (ytdl.cache.info) {
        ytdl.cache.info.set = () => {};
    }
    if (ytdl.cache.cookie) {
        ytdl.cache.cookie.set = () => {};
    }
}

// Interceptar y prevenir escritura de archivos HTML de debug
const originalWriteFileSync = fs.writeFileSync;
fs.writeFileSync = function(filename, data, options) {
    // Bloquear archivos HTML con nombres numéricos (archivos de debug de ytdl)
    if (typeof filename === 'string' && filename.includes('-watch.html')) {
        logger.log('Bloqueando creación de archivo de debug:', filename);
        return;
    }
    return originalWriteFileSync.call(this, filename, data, options);
};

const originalWriteFile = fs.writeFile;
fs.writeFile = function(filename, data, options, callback) {
    if (typeof options === 'function') {
        callback = options;
        options = {};
    }
    // Bloquear archivos HTML con nombres numéricos (archivos de debug de ytdl)
    if (typeof filename === 'string' && filename.includes('-watch.html')) {
        logger.log('Bloqueando creación de archivo de debug:', filename);
        if (callback) callback();
        return;
    }
    return originalWriteFile.call(this, filename, data, options, callback);
};

// Function to detect if URL is playlist or individual video
function isPlaylist(url) {
    return url.includes('list=') && url.includes('watch?');
}

// Function to get video info with play-dl (for individual videos)
async function getVideoInfoWithPlayDl(url) {
    try {
        logger.log('Using play-dl for individual video...');
        
        // Limpiar URL removiendo parámetros de playlist
        const cleanUrl = url.split('&list=')[0].split('?list=')[0];
        logger.log('URL limpia para play-dl:', cleanUrl);
        
        const videoInfo = await playdl.video_info(cleanUrl);
        
        return {
            title: videoInfo.video_details.title,
            duration: videoInfo.video_details.durationInSec,
            author: videoInfo.video_details.channel?.name || 'Unknown',
            views: videoInfo.video_details.views || 0,
            thumbnail: videoInfo.video_details.thumbnails[0]?.url || null,
            videoId: videoInfo.video_details.id
        };
        
    } catch (error) {
        logger.error('Error with play-dl:', error);
        throw error;
    }
}

// Function to get playlist info with ytdl-core (for playlists)
async function getPlaylistInfoWithYtdl(url) {
    try {
        logger.log('Using ytdl-core for playlist...');
        
        const info = await ytdl.getInfo(url);
        const videoDetails = info.videoDetails;

        return {
            title: videoDetails.title,
            videoCount: 1,
            videos: [{
                title: videoDetails.title,
                duration: parseInt(videoDetails.lengthSeconds),
                author: videoDetails.author?.name,
                views: parseInt(videoDetails.viewCount) || 0,
                thumbnail: videoDetails.thumbnails?.[0]?.url,
                videoId: videoDetails.videoId
            }]
        };
        
    } catch (error) {
        logger.error('Error with ytdl-core:', error);
        throw error;
    }
}

// Función para eliminar archivos HTML temporales con números
function cleanupTempHtmlFiles() {
    try {
        const files = fs.readdirSync(__dirname);
        const htmlFiles = files.filter(file => {
            // Buscar archivos que coincidan con el patrón: números-watch.html
            return /^\d+-watch\.html$/.test(file);
        });
        
        htmlFiles.forEach(file => {
            try {
                fs.unlinkSync(path.join(__dirname, file));
                console.log(`Archivo temporal eliminado: ${file}`);
            } catch (error) {
                console.error(`Error al eliminar ${file}:`, error.message);
            }
        });
        
        if (htmlFiles.length > 0) {
            console.log(`Se eliminaron ${htmlFiles.length} archivos HTML temporales`);
        }
    } catch (error) {
        console.error('Error al limpiar archivos temporales:', error.message);
    }
}

// Ejecutar limpieza al iniciar el servidor
cleanupTempHtmlFiles();

// Ejecutar limpieza cada 5 minutos
setInterval(cleanupTempHtmlFiles, 5 * 60 * 1000);

// Sistema anti-bloqueo avanzado con proxies
const USER_AGENTS = [
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Safari/537.36',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:121.0) Gecko/20100101 Firefox/121.0',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:121.0) Gecko/20100101 Firefox/121.0'
];

// Proxies públicos rotativos (usar con precaución)
const PROXY_LIST = [
    null, // Sin proxy
    'http://proxy1.example.com:8080',
    'http://proxy2.example.com:8080',
    // Añadir más proxies según disponibilidad
];

// Headers adicionales para simular navegador real
const REFERERS = [
    'https://www.google.com/',
    'https://www.youtube.com/',
    'https://www.google.com/search?q=youtube',
    'https://duckduckgo.com/'
];

const ACCEPT_ENCODINGS = [
    'gzip, deflate, br',
    'gzip, deflate',
    'br, gzip, deflate'
];

// Cookies de sesión en formato nuevo para ytdl-core
const SESSION_COOKIES = [
    [
        { name: 'VISITOR_INFO1_LIVE', value: 'dQw4w9WgXcQ', domain: '.youtube.com' },
        { name: 'CONSENT', value: 'YES+cb.20210328-17-p0.en+FX+667', domain: '.youtube.com' },
        { name: 'YSC', value: 'DjI0NjY4NzY4Ng', domain: '.youtube.com' }
    ],
    [
        { name: 'VISITOR_INFO1_LIVE', value: 'Ktnq8NvyeVI', domain: '.youtube.com' },
        { name: 'CONSENT', value: 'YES+cb.20210328-17-p0.en+FX+667', domain: '.youtube.com' },
        { name: 'YSC', value: '8xLKqNvyeVI', domain: '.youtube.com' }
    ],
    [
        { name: 'VISITOR_INFO1_LIVE', value: '9WgXcQdQw4w', domain: '.youtube.com' },
        { name: 'CONSENT', value: 'YES+cb.20210328-17-p0.en+FX+667', domain: '.youtube.com' },
        { name: 'YSC', value: 'XcQdQw49WgX', domain: '.youtube.com' }
    ]
];

let lastRequestTime = 0;
const MIN_REQUEST_DELAY = 8000; // Aumentado a 8 segundos para videos individuales
let requestCount = 0;
const MAX_REQUESTS_PER_MINUTE = 6; // Reducido para ser más conservador

// Función para obtener User-Agent aleatorio
function getRandomUserAgent() {
    return USER_AGENTS[Math.floor(Math.random() * USER_AGENTS.length)];
}

// Función para obtener cookies aleatorias
function getRandomCookies() {
    return SESSION_COOKIES[Math.floor(Math.random() * SESSION_COOKIES.length)];
}

// Función para obtener proxy aleatorio
function getRandomProxy() {
    return PROXY_LIST[Math.floor(Math.random() * PROXY_LIST.length)];
}

// Función para obtener referer aleatorio
function getRandomReferer() {
    return REFERERS[Math.floor(Math.random() * REFERERS.length)];
}

// Función para obtener accept-encoding aleatorio
function getRandomAcceptEncoding() {
    return ACCEPT_ENCODINGS[Math.floor(Math.random() * ACCEPT_ENCODINGS.length)];
}

// Función para delay aleatorio más largo para videos individuales
function randomDelay(min = 5000, max = 15000) {
    return new Promise(resolve => {
        const delay = Math.floor(Math.random() * (max - min + 1)) + min;
        setTimeout(resolve, delay);
    });
}

// Función para delay específico para videos individuales (más largo)
function randomDelayForVideo(min = 8000, max = 20000) {
    return new Promise(resolve => {
        const delay = Math.floor(Math.random() * (max - min + 1)) + min;
        setTimeout(resolve, delay);
    });
}

// Función para esperar entre solicitudes con límite por minuto
async function waitForRateLimit() {
    const now = Date.now();
    const timeSinceLastRequest = now - lastRequestTime;
    
    // Resetear contador cada minuto
    if (now - lastRequestTime > 60000) {
        requestCount = 0;
    }
    
    // Verificar límite de solicitudes por minuto
    if (requestCount >= MAX_REQUESTS_PER_MINUTE) {
        logger.warn('Límite de solicitudes alcanzado, esperando 1 minuto...');
        await new Promise(resolve => setTimeout(resolve, 60000));
        requestCount = 0;
    }
    
    if (timeSinceLastRequest < MIN_REQUEST_DELAY) {
        await new Promise(resolve => setTimeout(resolve, MIN_REQUEST_DELAY - timeSinceLastRequest));
    }
    
    lastRequestTime = Date.now();
    requestCount++;
}

// Función para reintentar con diferentes estrategias anti-bloqueo
async function retryWithBackoff(fn, maxRetries = 3, isVideo = false) {
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
        try {
            await waitForRateLimit();
            if (isVideo) {
                await randomDelayForVideo(); // Delay más largo para videos
            } else {
                await randomDelay();
            }
            return await fn();
        } catch (error) {
            console.log(`Intento ${attempt}/${maxRetries} falló:`, error.message);
            
            if (attempt === maxRetries) {
                throw error;
            }
            
            // Delay exponencial más agresivo para videos individuales
            const baseDelay = isVideo ? Math.pow(4, attempt) * 3000 : Math.pow(3, attempt) * 2000;
            const jitter = Math.random() * (isVideo ? 5000 : 3000);
            console.log(`Esperando ${Math.round((baseDelay + jitter) / 1000)} segundos antes del siguiente intento...`);
            await new Promise(resolve => setTimeout(resolve, baseDelay + jitter));
        }
    }
}

// Función híbrida que usa ytdl-core primero y yt-dlp como fallback
async function getVideoInfoHybrid(url) {
    console.log('Intentando obtener información con ytdl-core...');
    
    try {
        // Intentar con ytdl-core primero
        return await retryWithBackoff(async () => {
            return await ytdl.getInfo(url, {
                cookies: getRandomCookies(),
                requestOptions: {
                    headers: {
                        'User-Agent': getRandomUserAgent(),
                        'Accept-Language': 'en-US,en;q=0.9,es;q=0.8',
                        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,image/apng,*/*;q=0.8',
                        'Accept-Encoding': getRandomAcceptEncoding(),
                        'Referer': getRandomReferer(),
                        'Cache-Control': 'no-cache',
                        'Pragma': 'no-cache',
                        'Sec-Fetch-Dest': 'document',
                        'Sec-Fetch-Mode': 'navigate',
                        'Sec-Fetch-Site': 'none',
                        'Upgrade-Insecure-Requests': '1'
                    }
                }
            });
        }, 3, true); // Solo 3 intentos con ytdl-core
    } catch (ytdlError) {
        console.log('ytdl-core falló, intentando con yt-dlp...', ytdlError.message);
        
        try {
            // Fallback a yt-dlp
            const ytdlpInfo = await ytDlp.getVideoInfo(url);
            
            // Convertir formato de yt-dlp a formato compatible con ytdl-core
            return {
                videoDetails: {
                    title: ytdlpInfo.title || 'Título no disponible',
                    lengthSeconds: ytdlpInfo.duration || 0,
                    author: { name: ytdlpInfo.uploader || 'Autor desconocido' },
                    viewCount: ytdlpInfo.view_count || 0,
                    thumbnails: ytdlpInfo.thumbnails ? [{ url: ytdlpInfo.thumbnails[0]?.url }] : []
                }
            };
        } catch (ytdlpError) {
            console.error('Ambos métodos fallaron:', { ytdlError: ytdlError.message, ytdlpError: ytdlpError.message });
            throw new Error(`No se pudo obtener información del video. ytdl-core: ${ytdlError.message}. yt-dlp: ${ytdlpError.message}`);
        }
    }
}

// Función específica para obtener información de videos individuales con máxima protección
async function getVideoInfoWithMaxProtection(url) {
    return await getVideoInfoHybrid(url);
}

// Función para crear stream de audio con máxima protección
function createAudioStreamWithMaxProtection(url) {
    return ytdl(url, {
        filter: 'audioonly',
        quality: 'highestaudio',
        cookies: getRandomCookies(),
        requestOptions: {
            headers: {
                'User-Agent': getRandomUserAgent(),
                'Accept-Language': 'en-US,en;q=0.9,es;q=0.8',
                'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,image/apng,*/*;q=0.8',
                'Accept-Encoding': getRandomAcceptEncoding(),
                'Referer': getRandomReferer(),
                'Cache-Control': 'no-cache',
                'Pragma': 'no-cache'
            }
        }
    });
}

// Función para crear stream de video con máxima protección
function createVideoStreamWithMaxProtection(url) {
    return ytdl(url, {
        filter: 'videoandaudio',
        quality: 'highest',
        cookies: getRandomCookies(),
        requestOptions: {
            headers: {
                'User-Agent': getRandomUserAgent(),
                'Accept-Language': 'en-US,en;q=0.9,es;q=0.8',
                'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,image/apng,*/*;q=0.8',
                'Accept-Encoding': getRandomAcceptEncoding(),
                'Referer': getRandomReferer(),
                'Cache-Control': 'no-cache',
                'Pragma': 'no-cache'
            }
        }
    });
}

const app = express();
const server = http.createServer(app);
const PORT = process.env.PORT || 3000;

// Estado global de descargas
const downloadQueue = new Map();
const activeDownloads = new Map();

// Configurar ffmpeg
ffmpeg.setFfmpegPath(ffmpegStatic);

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static('public'));

// Crear directorio de descargas si no existe
const downloadsDir = path.join(__dirname, 'downloads');
if (!fs.existsSync(downloadsDir)) {
    fs.mkdirSync(downloadsDir);
}

// Ruta principal
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Ruta para obtener información del video
app.post('/video-info', async (req, res) => {
    try {
        const { url } = req.body;
        
        if (!ytdl.validateURL(url)) {
            return res.status(400).json({ error: 'URL de YouTube inválida' });
        }

        const info = await getVideoInfoHybrid(url);
        const videoDetails = {
            title: info.videoDetails.title,
            author: info.videoDetails.author.name,
            lengthSeconds: info.videoDetails.lengthSeconds,
            viewCount: info.videoDetails.viewCount,
            thumbnail: info.videoDetails.thumbnails[0].url
        };

        res.json(videoDetails);
    } catch (error) {
        logger.error('Error obteniendo información del video:', error);
        res.status(500).json({ error: 'Error al obtener información del video' });
    }
});

// Ruta para descargar video en MP4
app.post('/download-video', async (req, res) => {
    try {
        const { url } = req.body;
        
        if (!ytdl.validateURL(url)) {
            return res.status(400).json({ error: 'URL de YouTube inválida' });
        }

        const info = await getVideoInfoHybrid(url);
        const title = info.videoDetails.title.replace(/[^\w\s]/gi, '').replace(/\s+/g, '_');
        const filename = `${title}.mp4`;
        const filepath = path.join(downloadsDir, filename);

        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
        res.setHeader('Content-Type', 'video/mp4');

        const videoStream = ytdl(url, { 
            quality: 'highest',
            filter: 'audioandvideo',
            requestOptions: {
                headers: {
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
                }
            }
        });

        videoStream.pipe(res);

        videoStream.on('error', (error) => {
            logger.error('Error en el stream de video:', error);
            if (!res.headersSent) {
                res.status(500).json({ error: 'Error al descargar el video' });
            }
        });

    } catch (error) {
        console.error('Error descargando video:', error);
        if (!res.headersSent) {
            res.status(500).json({ error: 'Error al descargar el video' });
        }
    }
});

// Ruta para descargar audio en MP3
app.post('/download-audio', async (req, res) => {
    try {
        const { url } = req.body;
        
        if (!ytdl.validateURL(url)) {
            return res.status(400).json({ error: 'URL de YouTube inválida' });
        }

        const info = await getVideoInfoHybrid(url);
        const title = info.videoDetails.title.replace(/[^\w\s]/gi, '').replace(/\s+/g, '_');
        const filename = `${title}.mp3`;

        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
        res.setHeader('Content-Type', 'audio/mpeg');

        const audioStream = ytdl(url, {
            quality: 'highestaudio',
            filter: 'audioonly',
            requestOptions: {
                headers: {
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
                }
            }
        });

        ffmpeg(audioStream)
            .audioBitrate(128)
            .format('mp3')
            .on('error', (error) => {
                logger.error('Error en conversión FFmpeg:', error);
                if (!res.headersSent) {
                    res.status(500).json({ error: 'Error al convertir el audio' });
                }
            })
            .pipe(res, { end: true });

    } catch (error) {
        logger.error('Error descargando audio:', error);
        if (!res.headersSent) {
            res.status(500).json({ error: 'Error al descargar el audio' });
        }
    }
});

// Ruta para obtener información de playlist
app.get('/playlist-info', async (req, res) => {
    try {
        const { url } = req.query;
        logger.log('Solicitud de información para URL:', url);
        
        if (!url) {
            return res.status(400).json({ error: 'URL es requerida' });
        }

        // Validar que sea una URL de YouTube
        if (!url || (!url.includes('youtube.com') && !url.includes('youtu.be'))) {
            return res.status(400).json({ error: 'URL de YouTube inválida' });
        }

        let responseData;

        if (isPlaylist(url)) {
            // Usar ytdl-core para playlists (que funciona)
            responseData = await getPlaylistInfoWithYtdl(url);
        } else {
            // Usar play-dl para videos individuales
            const videoInfo = await getVideoInfoWithPlayDl(url);
            
            responseData = {
                title: videoInfo.title,
                videoCount: 1,
                videos: [videoInfo]
            };
        }

        res.json(responseData);

    } catch (error) {
        logger.error('Error en /playlist-info:', error);
        
        let errorMessage = 'Error al obtener información';
        
        if (error.message.includes('Private') || error.message.includes('unavailable')) {
            errorMessage = 'El video es privado o no está disponible';
        } else if (error.message.includes('Age restricted')) {
            errorMessage = 'El video tiene restricción de edad';
        } else if (error.message.includes('429') || error.message.includes('too many')) {
            errorMessage = 'YouTube está bloqueando solicitudes. Espera unos minutos.';
        } else if (error.message.includes('Sign in to confirm')) {
            errorMessage = 'YouTube requiere verificación. No se puede descargar.';
        }
        
        res.status(500).json({ error: errorMessage });
    }
});

// Rutas para manejo de descargas sin Socket.IO
app.post('/cancel-all-downloads', (req, res) => {
    logger.log('Solicitud de cancelación de todas las descargas');
    
    // Cancelar todas las descargas activas
    activeDownloads.forEach((download, downloadId) => {
        if (download.ffmpegProcess) {
            download.ffmpegProcess.kill('SIGTERM');
        }
        if (download.stream) {
            download.stream.destroy();
        }
    });
    
    // Limpiar todas las estructuras de datos
    activeDownloads.clear();
    downloadQueue.clear();
    
    logger.log('Todas las descargas canceladas y cola limpiada');
    res.json({ success: true, message: 'Todas las descargas canceladas' });
});

app.post('/clear-completed', (req, res) => {
    logger.log('Solicitud de limpieza de elementos completados');
    
    // Eliminar elementos completados y con error del servidor
    const completedItems = Array.from(downloadQueue.values()).filter(item => 
        item.status === 'completed' || item.status === 'error'
    );
    
    completedItems.forEach(item => {
        downloadQueue.delete(item.id);
    });
    
    logger.log(`${completedItems.length} elementos completados eliminados de la cola`);
    res.json({ success: true, message: `${completedItems.length} elementos eliminados` });
});

app.get('/download-queue', (req, res) => {
    res.json(Array.from(downloadQueue.values()));
});

app.get('/download-status/:id', (req, res) => {
    const downloadId = req.params.id;
    const download = downloadQueue.get(downloadId);
    if (download) {
        res.json(download);
    } else {
        res.status(404).json({ error: 'Descarga no encontrada' });
    }
});

app.post('/cancel-download/:id', (req, res) => {
    const downloadId = req.params.id;
    const download = activeDownloads.get(downloadId);
    
    if (download) {
        if (download.ffmpegProcess) {
            download.ffmpegProcess.kill('SIGTERM');
        }
        if (download.stream) {
            download.stream.destroy();
        }
        activeDownloads.delete(downloadId);
        
        const downloadItem = downloadQueue.get(downloadId);
        if (downloadItem) {
            downloadItem.status = 'cancelled';
            downloadItem.completedAt = Date.now();
            downloadQueue.set(downloadId, downloadItem);
        }
        
        logger.log(`Descarga ${downloadId} cancelada`);
        res.json({ success: true, message: 'Descarga cancelada' });
    } else {
        res.status(404).json({ error: 'Descarga no encontrada o ya completada' });
    }
});

app.post('/pause-download/:id', (req, res) => {
    const downloadId = req.params.id;
    const download = activeDownloads.get(downloadId);
    
    if (download) {
        // Nota: La pausa real requiere implementación más compleja
        // Por ahora solo marcamos como pausado
        const downloadItem = downloadQueue.get(downloadId);
        if (downloadItem) {
            downloadItem.status = 'paused';
            downloadQueue.set(downloadId, downloadItem);
        }
        
        logger.log(`Descarga ${downloadId} pausada`);
        res.json({ success: true, message: 'Descarga pausada' });
    } else {
        res.status(404).json({ error: 'Descarga no encontrada' });
    }
});

app.post('/resume-download/:id', (req, res) => {
    const downloadId = req.params.id;
    const downloadItem = downloadQueue.get(downloadId);
    
    if (downloadItem && downloadItem.status === 'paused') {
        downloadItem.status = 'downloading';
        downloadQueue.set(downloadId, downloadItem);
        
        logger.log(`Descarga ${downloadId} reanudada`);
        res.json({ success: true, message: 'Descarga reanudada' });
    } else {
        res.status(404).json({ error: 'Descarga no encontrada o no está pausada' });
     }
 });

// Función para descargar con play-dl
async function downloadWithPlayDl(downloadItem) {
    try {
        // Verificar que tenemos una URL válida
        if (!downloadItem.url) {
            throw new Error('URL no definida en downloadItem');
        }
        
        console.log('URL a descargar:', downloadItem.url);
        
        // Limpiar la URL removiendo parámetros de tiempo que pueden causar problemas
        let cleanUrl = downloadItem.url;
        console.log('URL original antes de limpiar:', cleanUrl);
        
        if (cleanUrl && cleanUrl.includes('&t=')) {
            cleanUrl = cleanUrl.split('&t=')[0];
        }
        if (cleanUrl && cleanUrl.includes('?t=')) {
            cleanUrl = cleanUrl.split('?t=')[0];
        }
        
        console.log('URL limpia:', cleanUrl);
        
        // Verificar que la URL limpia no sea undefined o vacía
        if (!cleanUrl || cleanUrl.trim() === '') {
            throw new Error(`URL limpia es inválida: ${cleanUrl}`);
        }
        
        const outputPath = path.join(__dirname, 'downloads');
        if (!fs.existsSync(outputPath)) {
            fs.mkdirSync(outputPath, { recursive: true });
        }

        const safeTitle = downloadItem.title.replace(/[^a-z0-9]/gi, '_').toLowerCase();
        const extension = downloadItem.format === 'mp3' ? 'mp3' : 'mp4';
        const filename = `${safeTitle}_${downloadItem.id}.${extension}`;
        const filepath = path.join(outputPath, filename);

        logger.log('Iniciando descarga con play-dl...');
        logger.log('Archivo destino:', filepath);

        // Obtener información del video primero
        logger.log('Llamando a playdl.video_info con URL:', cleanUrl);
        const videoInfo = await playdl.video_info(cleanUrl);
        logger.log('Video info obtenida exitosamente:', videoInfo.video_details.title);
        
        // Verificar que el video sea compatible con play-dl
        if (!videoInfo || !videoInfo.video_details) {
            throw new Error('Video no compatible con play-dl o información incompleta');
        }
        
        if (downloadItem.format === 'mp3') {
            // Descargar audio - usar URL original directamente
            logger.log('Llamando a playdl.stream para audio con URL original:', downloadItem.url);
            const stream = await playdl.stream(downloadItem.url, {
                quality: 2 // mejor calidad de audio
            });
            
            const writeStream = fs.createWriteStream(filepath);
            stream.stream.pipe(writeStream);
            
            return new Promise((resolve, reject) => {
                writeStream.on('finish', () => {
                    logger.log('Descarga de audio completada:', filepath);
                    resolve(filepath);
                });
                writeStream.on('error', (error) => {
                    logger.error('Error en writeStream audio:', error);
                    reject(error);
                });
                stream.stream.on('error', (error) => {
                    logger.error('Error en stream audio:', error);
                    reject(error);
                });
            });
            
        } else {
            // Descargar video - usar URL original directamente
            logger.log('Llamando a playdl.stream para video con URL original:', downloadItem.url);
            const stream = await playdl.stream(downloadItem.url, {
                quality: 1 // mejor calidad de video
            });
            
            const writeStream = fs.createWriteStream(filepath);
            stream.stream.pipe(writeStream);
            
            return new Promise((resolve, reject) => {
                writeStream.on('finish', () => {
                    logger.log('Descarga de video completada:', filepath);
                    resolve(filepath);
                });
                writeStream.on('error', (error) => {
                    logger.error('Error en writeStream video:', error);
                    reject(error);
                });
                stream.stream.on('error', (error) => {
                    logger.error('Error en stream video:', error);
                    reject(error);
                });
            });
        }
        
    } catch (error) {
        logger.error('Error en downloadWithPlayDl:', error);
        logger.error('downloadItem:', JSON.stringify(downloadItem, null, 2));
        
        // Si el error es de URL inválida o video no compatible, intentar con yt-dlp
        if (error.message.includes('Invalid URL') || 
            error.message.includes('Video no compatible') ||
            error.code === 'ERR_INVALID_URL') {
            logger.log('Video no compatible con play-dl, intentando con yt-dlp como fallback...');
            return await downloadWithYtDlp(downloadItem);
        }
        
        throw error;
    }
}

// Función de fallback usando yt-dlp cuando play-dl falla
async function downloadWithYtDlp(downloadItem) {
    try {
        console.log('Iniciando descarga con yt-dlp para:', downloadItem.title);
        
        const outputDir = path.join(__dirname, 'downloads');
        if (!fs.existsSync(outputDir)) {
            fs.mkdirSync(outputDir, { recursive: true });
        }
        
        const sanitizedTitle = downloadItem.title.replace(/[<>:"/\\|?*]/g, '_');
        const extension = downloadItem.format === 'audio' ? 'mp3' : 'mp4';
        const outputPath = path.join(outputDir, `${sanitizedTitle}.${extension}`);
        
        // Configurar opciones para yt-dlp
        const options = [
            downloadItem.url,
            '-o', outputPath.replace(/\.[^.]+$/, '.%(ext)s'),
            '--no-playlist'
        ];
        
        if (downloadItem.format === 'audio') {
            options.push('-x', '--audio-format', 'mp3', '--audio-quality', '0');
        } else {
            options.push('-f', 'best[height<=720]');
        }
        
        console.log('Ejecutando yt-dlp con opciones:', options);
        
        // Ejecutar yt-dlp
        const result = await ytDlp.execPromise(options);
        
        console.log('Descarga completada con yt-dlp:', result);
        
        // Emitir evento de descarga completada
        io.emit('downloadCompleted', {
            id: downloadItem.id,
            title: downloadItem.title,
            outputPath: outputPath
        });
        
        return { success: true, outputPath };
        
    } catch (error) {
        logger.error('Error en downloadWithYtDlp:', error);
        
        // Emitir evento de error
        io.emit('downloadError', {
            id: downloadItem.id,
            title: downloadItem.title,
            error: error.message
        });
        
        throw error;
    }
}

// Ruta para descargar playlist completa con enfoque dual
app.post('/download-playlist', async (req, res) => {
    try {
        const { url, format } = req.body;
        
        if (!url) {
            return res.status(400).json({ error: 'URL es requerida' });
        }
        
        let videos = [];
        
        // Detectar si es un Mix (no soportado por ytpl)
        const isMix = url.includes('&list=RD') || url.includes('?list=RD');
        
        if (isPlaylist(url) && !isMix) {
            // Usar ytdl-core para playlists normales con fallback a yt-dlp
            console.log('Procesando playlist con ytdl-core...');
            try {
                const playlist = await ytpl(url);
                videos = playlist.items.map(item => ({
                    title: item.title,
                    url: item.shortUrl,
                    thumbnail: item.thumbnails[0]?.url,
                    isPlaylist: true
                }));
            } catch (ytplError) {
                console.log('ytpl falló, intentando extraer playlist con yt-dlp...', ytplError.message);
                try {
                    // Usar yt-dlp para extraer información de playlist
                    const playlistInfo = await ytDlp.getVideoInfo(url);
                    
                    if (playlistInfo.entries && playlistInfo.entries.length > 0) {
                        // Es una playlist con múltiples videos
                        videos = playlistInfo.entries.map(entry => ({
                            title: entry.title || 'Título no disponible',
                            url: entry.webpage_url || `https://www.youtube.com/watch?v=${entry.id}`,
                            thumbnail: entry.thumbnail || null,
                            isPlaylist: true
                        }));
                    } else {
                        // Es un video individual
                        videos = [{
                            title: playlistInfo.title || 'Título no disponible',
                            url: url,
                            thumbnail: playlistInfo.thumbnail || null,
                            isPlaylist: false
                        }];
                    }
                } catch (ytdlpError) {
                    console.error('Ambos métodos fallaron para playlist:', { ytplError: ytplError.message, ytdlpError: ytdlpError.message });
                    // Como último recurso, tratar como video individual
                    console.log('Tratando como video individual...');
                    const videoInfo = await getVideoInfoWithPlayDl(url);
                    videos = [{
                        title: videoInfo.title,
                        url: url,
                        thumbnail: videoInfo.thumbnail,
                        isPlaylist: false
                    }];
                }
            }
        } else {
            // Usar play-dl para videos individuales y Mixes
            console.log(isMix ? 'Procesando Mix como video individual con play-dl...' : 'Procesando video individual con play-dl...');
            const videoInfo = await getVideoInfoWithPlayDl(url);
            videos = [{
                title: videoInfo.title,
                url: url,
                thumbnail: videoInfo.thumbnail,
                isPlaylist: false
            }];
        }
        
        // Añadir videos a la cola de descarga
        const playlistId = Date.now().toString();
        videos.forEach((video, index) => {
            const downloadId = `${playlistId}_${index}`;
            downloadQueue.set(downloadId, {
                id: downloadId,
                title: video.title,
                url: video.url,
                format: format,
                status: 'pending',
                progress: 0,
                thumbnail: video.thumbnail,
                isPlaylist: video.isPlaylist
            });
        });
        
        // Notificar a todos los clientes
        io.emit('downloadQueue', Array.from(downloadQueue.values()));
        
        // Iniciar procesamiento de la cola
        processDownloadQueue();
        
        res.json({ 
            success: true, 
            message: `${videos.length} video(s) añadido(s) a la cola de descarga`,
            playlistId: playlistId
        });
        
    } catch (error) {
        logger.error('Error al procesar playlist:', error);
        
        let errorMessage = 'Error al procesar la playlist';
        
        if (error.message.includes('Private') || error.message.includes('unavailable')) {
            errorMessage = 'El video es privado o no está disponible';
        } else if (error.message.includes('Age restricted')) {
            errorMessage = 'El video tiene restricción de edad';
        } else if (error.message.includes('429') || error.message.includes('too many')) {
            errorMessage = 'YouTube está bloqueando solicitudes. Espera unos minutos.';
        } else if (error.message.includes('Sign in to confirm')) {
            errorMessage = 'YouTube requiere verificación. No se puede descargar.';
        }
        
        res.status(500).json({ error: errorMessage });
    }
});

// Función para limpiar elementos completados automáticamente
function cleanupCompletedDownloads() {
    const now = Date.now();
    const completedItems = Array.from(downloadQueue.values()).filter(item => 
        (item.status === 'completed' || item.status === 'error') && 
        item.completedAt && 
        (now - item.completedAt) > 300000 // 5 minutos
    );
    
    completedItems.forEach(item => {
        downloadQueue.delete(item.id);
    });
    
    if (completedItems.length > 0) {
        console.log(`Limpieza automática: ${completedItems.length} elementos eliminados de la cola`);
        io.emit('downloadQueue', Array.from(downloadQueue.values()));
    }
}

// Ejecutar limpieza automática cada 2 minutos
setInterval(cleanupCompletedDownloads, 2 * 60 * 1000);

// Función para procesar la cola de descargas
async function processDownloadQueue() {
    const pendingDownloads = Array.from(downloadQueue.values()).filter(d => d.status === 'pending');
    
    for (const download of pendingDownloads.slice(0, 2)) { // Máximo 2 descargas simultáneas
        if (!activeDownloads.has(download.id)) {
            downloadVideo(download);
        }
    }
}

// Función para descargar un video individual con progreso (enfoque dual)
async function downloadVideo(downloadItem) {
    try {
        downloadItem.status = 'downloading';
        downloadQueue.set(downloadItem.id, downloadItem);
        io.emit('downloadQueue', Array.from(downloadQueue.values()));
        
        // Usar enfoque dual: play-dl para videos individuales, ytdl-core para playlists
        if (!downloadItem.isPlaylist) {
            // Usar play-dl para videos individuales
            console.log(`Descargando video individual con play-dl: ${downloadItem.title}`);
            await downloadWithPlayDl(downloadItem);
            
            // Marcar como completado
            downloadItem.status = 'completed';
            downloadItem.progress = 100;
            downloadItem.completedAt = Date.now();
            downloadQueue.set(downloadItem.id, downloadItem);
            activeDownloads.delete(downloadItem.id);
            io.emit('downloadCompleted', downloadItem.id);
            io.emit('downloadQueue', Array.from(downloadQueue.values()));
            processDownloadQueue();
            
        } else {
            // Usar ytdl-core para videos de playlist con fallback a yt-dlp
            console.log(`Descargando video de playlist con ytdl-core: ${downloadItem.title}`);
            
            let info;
            try {
                info = await getVideoInfoWithMaxProtection(downloadItem.url);
            } catch (ytdlError) {
                logger.log('ytdl-core falló, usando yt-dlp como fallback...', ytdlError.message);
                
                // Si ytdl-core falla (especialmente con errores de parsing), usar yt-dlp
                if (ytdlError.message.includes('parsing watch.html') || 
                    ytdlError.message.includes('YouTube made a change') ||
                    ytdlError.message.includes('API-Error')) {
                    
                    await downloadWithYtDlp(downloadItem);
                    
                    // Marcar como completado
                    downloadItem.status = 'completed';
                    downloadItem.progress = 100;
                    downloadItem.completedAt = Date.now();
                    downloadQueue.set(downloadItem.id, downloadItem);
                    activeDownloads.delete(downloadItem.id);
                    processDownloadQueue();
                    return;
                }
                
                // Si no es un error de parsing, relanzar el error
                throw ytdlError;
            }
            
            const sanitizedTitle = info.videoDetails.title.replace(/[<>:"/\\|?*]/g, '_');
            const extension = downloadItem.format === 'mp3' ? 'mp3' : 'mp4';
            const outputPath = path.join(downloadsDir, `${sanitizedTitle}.${extension}`);
            
            if (downloadItem.format === 'mp3') {
                // Descarga de audio
                const audioStream = createAudioStreamWithMaxProtection(downloadItem.url);
                
                activeDownloads.set(downloadItem.id, { stream: audioStream });
                
                const ffmpegProcess = ffmpeg(audioStream)
                    .audioBitrate(128)
                    .format('mp3')
                    .on('progress', (progress) => {
                        downloadItem.progress = Math.round(progress.percent || 0);
                        downloadQueue.set(downloadItem.id, downloadItem);
                    })
                    .on('end', () => {
                        downloadItem.status = 'completed';
                        downloadItem.progress = 100;
                        downloadItem.completedAt = Date.now();
                        downloadQueue.set(downloadItem.id, downloadItem);
                        activeDownloads.delete(downloadItem.id);
                        processDownloadQueue(); // Procesar siguiente en cola
                    })
                    .on('error', (error) => {
                        logger.error('Error en descarga:', error);
                        downloadItem.status = 'error';
                        downloadItem.completedAt = Date.now();
                        downloadQueue.set(downloadItem.id, downloadItem);
                        activeDownloads.delete(downloadItem.id);
                        processDownloadQueue();
                    })
                    .save(outputPath);
                    
                activeDownloads.get(downloadItem.id).ffmpegProcess = ffmpegProcess;
                
            } else {
                // Descarga de video
                const videoStream = createVideoStreamWithMaxProtection(downloadItem.url);
                
                activeDownloads.set(downloadItem.id, { stream: videoStream });
                
                const writeStream = fs.createWriteStream(outputPath);
                let downloadedBytes = 0;
                const totalBytes = parseInt(info.videoDetails.lengthSeconds) * 1000000; // Estimación
                
                videoStream.on('data', (chunk) => {
                    downloadedBytes += chunk.length;
                    const progress = Math.round((downloadedBytes / totalBytes) * 100);
                    downloadItem.progress = Math.min(progress, 99);
                    downloadQueue.set(downloadItem.id, downloadItem);
                });
                
                videoStream.on('end', () => {
                    downloadItem.status = 'completed';
                    downloadItem.progress = 100;
                    downloadItem.completedAt = Date.now();
                    downloadQueue.set(downloadItem.id, downloadItem);
                    activeDownloads.delete(downloadItem.id);
                    processDownloadQueue();
                });
                
                videoStream.on('error', (error) => {
                    logger.error('Error en descarga:', error);
                    downloadItem.status = 'error';
                    downloadItem.completedAt = Date.now();
                    downloadQueue.set(downloadItem.id, downloadItem);
                    activeDownloads.delete(downloadItem.id);
                    processDownloadQueue();
                });
                
                videoStream.pipe(writeStream);
            }
        }
        
    } catch (error) {
        logger.error('Error al iniciar descarga:', error);
        downloadItem.status = 'error';
        downloadItem.completedAt = Date.now();
        downloadQueue.set(downloadItem.id, downloadItem);
        activeDownloads.delete(downloadItem.id);
        processDownloadQueue();
    }
}

// Iniciar servidor
server.listen(PORT, () => {
    logger.info(`Servidor ejecutándose en http://localhost:${PORT}`);
});

module.exports = app;