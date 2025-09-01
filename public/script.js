class YouTubeDownloader {
    constructor() {
        this.initializeElements();
        this.bindEvents();
        this.setupPolling();
    }

    initializeElements() {
        // Elementos principales
        this.urlInput = document.getElementById('urlInput');
        this.formatRadios = document.querySelectorAll('input[name="format"]');
        this.typeRadios = document.querySelectorAll('input[name="downloadType"]');
        this.getInfoBtn = document.getElementById('getInfoBtn');
        this.downloadBtn = document.getElementById('downloadBtn');
        
        // Debug: verificar que los elementos existen
        console.log('Elementos encontrados:');
        console.log('urlInput:', this.urlInput);
        console.log('getInfoBtn:', this.getInfoBtn);
        console.log('downloadBtn:', this.downloadBtn);
        
        // Contenedores de información
        this.videoInfoContainer = document.getElementById('videoInfo');
        this.playlistInfoContainer = document.getElementById('playlistInfo');
        
        // Progreso y errores
        this.progressContainer = document.getElementById('progressContainer');
        this.progressFill = document.getElementById('progressFill');
        this.progressText = document.getElementById('progressText');
        this.errorMessage = document.getElementById('errorMessage');
        
        // Cola de descargas
        this.downloadQueueContainer = document.getElementById('downloadQueueContainer');
        this.downloadQueue = document.getElementById('downloadQueue');
        this.clearCompletedBtn = document.getElementById('clearCompletedBtn');
        this.clearAllBtn = document.getElementById('clearAllBtn');
        this.pauseAllBtn = document.getElementById('pauseAllBtn');
    }

    bindEvents() {
        if (this.getInfoBtn) this.getInfoBtn.addEventListener('click', () => this.getVideoInfo());
        if (this.downloadBtn) this.downloadBtn.addEventListener('click', () => this.startDownload());
        if (this.clearCompletedBtn) this.clearCompletedBtn.addEventListener('click', () => this.clearCompleted());
        if (this.clearAllBtn) this.clearAllBtn.addEventListener('click', () => this.clearAll());
        if (this.pauseAllBtn) this.pauseAllBtn.addEventListener('click', () => this.pauseAll());
        
        // Validación en tiempo real de URL
        if (this.urlInput) {
            this.urlInput.addEventListener('input', () => this.validateUrl());
            
            // Enter para obtener información
            this.urlInput.addEventListener('keypress', (e) => {
                if (e.key === 'Enter') {
                    this.getVideoInfo();
                }
            });
        }
    }

    setupPolling() {
        // Polling cada 2 segundos para actualizar el estado de las descargas
        this.pollingInterval = setInterval(() => {
            this.updateDownloadQueueFromServer();
        }, 2000);
    }

    async updateDownloadQueueFromServer() {
        try {
            const response = await fetch('/download-queue');
            const queue = await response.json();
            this.updateDownloadQueue(queue);
        } catch (error) {
            console.error('Error al obtener cola de descargas:', error);
        }
    }

    validateUrl() {
        const url = this.urlInput.value.trim();
        const isValid = this.isValidYouTubeUrl(url);
        
        this.getInfoBtn.disabled = !isValid;
        
        if (url && !isValid) {
            this.showError('Por favor, ingresa una URL válida de YouTube');
        } else {
            this.hideError();
        }
    }

    isValidYouTubeUrl(url) {
        const patterns = [
            /^(https?\:\/\/)?(www\.)?(youtube\.com|youtu\.be)\/.+/,
            /^(https?\:\/\/)?(www\.)?youtube\.com\/watch\?v=.+/,
            /^(https?\:\/\/)?(www\.)?youtube\.com\/playlist\?list=.+/,
            /^(https?\:\/\/)?(www\.)?youtu\.be\/.+/
        ];
        
        const isValid = patterns.some(pattern => pattern.test(url));
        
        // Verificar específicamente si es video individual
        const isSingleVideo = url.includes('youtube.com/watch') || url.includes('youtu.be/');
        const hasPlaylist = url.includes('list=');
        
        if (isSingleVideo && !hasPlaylist) {
            console.log('Es un video individual - aplicar precauciones adicionales');
        }
        
        return isValid;
    }

    async getVideoInfo() {
        const url = this.urlInput.value.trim();
        console.log('Obteniendo información para URL:', url);
        
        if (!this.isValidYouTubeUrl(url)) {
            this.showError('Por favor, ingresa una URL válida de YouTube');
            return;
        }

        this.getInfoBtn.disabled = true;
        this.getInfoBtn.textContent = 'Obteniendo información...';
        this.hideError();

        try {
            console.log('Enviando solicitud al servidor...');
            
            // Añadir timestamp único para evitar cache
            const timestamp = new Date().getTime();
            const response = await fetch(`/playlist-info?url=${encodeURIComponent(url)}&t=${timestamp}`);
            
            console.log('Respuesta recibida:', response.status);
            
            if (response.status === 429) {
                // Manejo específico del error 429
                throw new Error('TOO_MANY_REQUESTS');
            }
            
            const data = await response.json();
            console.log('Datos recibidos:', data);

            if (!response.ok) {
                throw new Error(data.error || 'Error al obtener información');
            }

            this.displayVideoInfo(data);
            this.downloadBtn.disabled = false;

        } catch (error) {
            console.error('Error:', error);
            let errorMessage = 'Error al obtener información del video/playlist';
            
            // Manejo específico de errores
            if (error.message === 'TOO_MANY_REQUESTS') {
                errorMessage = 'YouTube está bloqueando las solicitudes. Intenta de nuevo en 5-10 minutos o usa una URL diferente.';
            } else if (error.message.includes('Sign in to confirm') || error.message.includes('bot')) {
                errorMessage = 'YouTube detectó actividad automatizada. Espera unos minutos.';
            } else if (error.message.includes('Video unavailable') || error.message.includes('private')) {
                errorMessage = 'El video no está disponible o es privado.';
            } else if (error.message.includes('age-restricted')) {
                errorMessage = 'Video con restricción de edad.';
            } else if (error.message.includes('network') || error.message.includes('timeout')) {
                errorMessage = 'Error de conexión. Verifica tu internet.';
            }
            
            this.showError(errorMessage);
        } finally {
            this.getInfoBtn.disabled = false;
            this.getInfoBtn.textContent = 'Obtener Información';
        }
    }

    async getVideoInfoWithRetry(url, maxRetries = 3) {
        let retries = 0;
        
        while (retries < maxRetries) {
            try {
                const response = await fetch(`/playlist-info?url=${encodeURIComponent(url)}`);
                
                if (response.status === 429) {
                    retries++;
                    const delay = Math.pow(2, retries) * 1000; // Retraso exponencial
                    console.log(`Intento ${retries}/${maxRetries}. Esperando ${delay}ms...`);
                    await new Promise(resolve => setTimeout(resolve, delay));
                    continue;
                }
                
                return await response.json();
                
            } catch (error) {
                retries++;
                if (retries >= maxRetries) throw error;
                
                const delay = Math.pow(2, retries) * 1000;
                await new Promise(resolve => setTimeout(resolve, delay));
            }
        }
        
        throw new Error('Demasiados intentos fallidos');
    }

    displayVideoInfo(data) {
        if (data.videoCount === 1) {
            // Video individual - añadir advertencia si es necesario
            this.videoInfoContainer.style.display = 'block';
            this.playlistInfoContainer.style.display = 'none';
            
            const video = data.videos[0];
            document.getElementById('videoTitle').textContent = video.title;
            document.getElementById('videoDuration').textContent = this.formatDuration(video.duration);
            
            if (video.author) {
                document.getElementById('videoAuthor').textContent = video.author;
            }
            
            if (video.views) {
                document.getElementById('videoViews').textContent = video.views.toLocaleString();
            }
            
            if (video.thumbnail) {
                document.getElementById('thumbnail').src = video.thumbnail;
            }
            
            // Añadir advertencia para videos individuales que pueden ser bloqueados
            const warningDiv = document.createElement('div');
            warningDiv.className = 'video-warning';
            warningDiv.style.cssText = `
                background-color: #fff3cd;
                color: #856404;
                padding: 10px;
                border-radius: 5px;
                border: 1px solid #ffeaa7;
                margin: 10px 0;
                font-size: 14px;
            `;
            warningDiv.innerHTML = '⚠️ Los videos individuales pueden ser bloqueados por YouTube. Si falla, intenta con una playlist.';
            
            // Insertar advertencia después del título
            const titleElement = document.getElementById('videoTitle');
            if (titleElement && !document.querySelector('.video-warning')) {
                titleElement.parentNode.insertBefore(warningDiv, titleElement.nextSibling);
            }
        } else {
            // Playlist
            this.videoInfoContainer.style.display = 'none';
            this.playlistInfoContainer.style.display = 'block';
            
            document.getElementById('playlistTitle').textContent = data.title;
            document.getElementById('videoCount').textContent = `${data.videoCount} videos`;
            
            const videosList = document.getElementById('videoList');
            videosList.innerHTML = '';
            
            data.videos.slice(0, 5).forEach(video => {
                const videoItem = document.createElement('div');
                videoItem.className = 'playlist-video-item';
                videoItem.innerHTML = `
                    <img src="${video.thumbnail || '/placeholder.jpg'}" alt="Thumbnail" class="playlist-video-thumbnail">
                    <div class="playlist-video-info">
                        <div class="playlist-video-title">${video.title}</div>
                        <div class="playlist-video-duration">${this.formatDuration(video.duration)}</div>
                    </div>
                `;
                videosList.appendChild(videoItem);
            });
            
            if (data.videoCount > 5) {
                const moreItem = document.createElement('div');
                moreItem.className = 'playlist-more';
                moreItem.textContent = `... y ${data.videoCount - 5} videos más`;
                videosList.appendChild(moreItem);
            }
        }
    }

    formatDuration(seconds) {
        if (!seconds) return 'N/A';
        const hours = Math.floor(seconds / 3600);
        const minutes = Math.floor((seconds % 3600) / 60);
        const secs = seconds % 60;
        
        if (hours > 0) {
            return `${hours}:${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
        }
        return `${minutes}:${secs.toString().padStart(2, '0')}`;
    }

    async startDownload() {
        const url = this.urlInput.value.trim();
        const format = document.querySelector('input[name="format"]:checked').value;
        const type = document.querySelector('input[name="downloadType"]:checked').value;

        if (!url) {
            this.showError('Por favor, ingresa una URL');
            return;
        }

        this.downloadBtn.disabled = true;
        this.downloadBtn.textContent = 'Iniciando descarga...';
        this.hideError();
        
        // Mostrar progreso inmediatamente
        this.downloadQueueContainer.style.display = 'block';
        this.showSuccess('Iniciando descarga, por favor espera...');

        try {
            // Añadir timestamp para evitar cache
            const timestamp = new Date().getTime();
            const response = await fetch('/download-playlist', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ url, format, type, timestamp })
            });

            if (response.status === 429) {
                throw new Error('TOO_MANY_REQUESTS');
            }

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.error || 'Error al iniciar descarga');
            }

            this.showSuccess(data.message);

        } catch (error) {
            console.error('Error:', error);
            let errorMessage = 'Error al iniciar la descarga';
            
            // Manejo específico de errores mejorado
            if (error.message === 'TOO_MANY_REQUESTS') {
                errorMessage = 'YouTube está bloqueando las descargas. Intenta de nuevo en 5-10 minutos.';
            } else if (error.message.includes('Sign in to confirm') || error.message.includes('bot')) {
                errorMessage = 'YouTube detectó actividad automatizada. Espera unos minutos antes de intentar de nuevo.';
            } else if (error.message.includes('Video unavailable') || error.message.includes('private')) {
                errorMessage = 'El video no está disponible o es privado y no se puede descargar.';
            } else if (error.message.includes('age-restricted')) {
                errorMessage = 'El video tiene restricción de edad y no se puede descargar.';
            } else if (error.message.includes('network') || error.message.includes('timeout')) {
                errorMessage = 'Error de conexión. Verifica tu internet e intenta de nuevo.';
            } else if (error.message.includes('URL de YouTube inválida')) {
                errorMessage = 'La URL ingresada no es válida.';
            }
            
            this.showError(errorMessage);
        } finally {
            this.downloadBtn.disabled = false;
            this.downloadBtn.textContent = 'Descargar';
        }
    }

    async startDownloadWithRetry(url, format, type, maxRetries = 2) {
        let retries = 0;
        
        while (retries < maxRetries) {
            try {
                const response = await fetch('/download-playlist', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({ url, format, type })
                });
                
                if (response.status === 429) {
                    retries++;
                    const delay = Math.pow(2, retries) * 2000; // Retraso más largo para descargas
                    console.log(`Reintentando descarga ${retries}/${maxRetries}. Esperando ${delay}ms...`);
                    this.showSuccess(`Reintentando en ${delay/1000} segundos...`);
                    await new Promise(resolve => setTimeout(resolve, delay));
                    continue;
                }
                
                return await response.json();
                
            } catch (error) {
                retries++;
                if (retries >= maxRetries) throw error;
                
                const delay = Math.pow(2, retries) * 2000;
                this.showSuccess(`Error temporal, reintentando en ${delay/1000} segundos...`);
                await new Promise(resolve => setTimeout(resolve, delay));
            }
        }
        
        throw new Error('Demasiados intentos fallidos en la descarga');
    }

    updateDownloadQueue(queue) {
        if (queue.length === 0) {
            this.downloadQueue.innerHTML = '<div class="queue-empty">No hay descargas en cola</div>';
            return;
        }

        this.downloadQueue.innerHTML = '';
        
        queue.forEach(item => {
            const downloadItem = this.createDownloadItem(item);
            this.downloadQueue.appendChild(downloadItem);
        });
    }

    createDownloadItem(item) {
        const div = document.createElement('div');
        div.className = `download-item ${item.status}`;
        div.id = `download-${item.id}`;
        
        const statusText = {
            'pending': 'En cola',
            'downloading': 'Descargando...',
            'paused': 'Pausado',
            'completed': 'Completado',
            'error': 'Error'
        };

        div.innerHTML = `
            <img src="${item.thumbnail || '/placeholder.jpg'}" alt="Thumbnail" class="download-thumbnail">
            <div class="download-info">
                <div class="download-title">${item.title}</div>
                <div class="download-status">
                    ${statusText[item.status]}
                    <span class="download-format ${item.format}">${item.format.toUpperCase()}</span>
                </div>
                <div class="download-progress">
                    <div class="download-progress-fill" style="width: ${item.progress}%"></div>
                </div>
                <div class="download-work-progress" style="display: ${item.status === 'downloading' || item.status === 'paused' ? 'block' : 'none'}">
                    <div class="download-work-progress-fill ${item.status === 'paused' ? 'paused' : ''}"></div>
                </div>
            </div>
            <div class="download-controls">
                ${item.status === 'downloading' ? 
                    `<button class="btn-control pause" onclick="youtubeDownloader.pauseDownload('${item.id}')">Pausar</button>
                     <button class="btn-control cancel" onclick="youtubeDownloader.cancelDownload('${item.id}')">Cancelar</button>` : 
                    item.status === 'paused' ?
                    `<button class="btn-control resume" onclick="youtubeDownloader.resumeDownload('${item.id}')">Continuar</button>
                     <button class="btn-control cancel" onclick="youtubeDownloader.cancelDownload('${item.id}')">Cancelar</button>` :
                    item.status === 'pending' ?
                    `<button class="btn-control cancel" onclick="youtubeDownloader.cancelDownload('${item.id}')">Cancelar</button>` : 
                    ''}
            </div>
        `;
        
        return div;
    }

    updateDownloadProgress(downloadId, progress) {
        const downloadItem = document.getElementById(`download-${downloadId}`);
        if (downloadItem) {
            const progressFill = downloadItem.querySelector('.download-progress-fill');
            if (progressFill) {
                progressFill.style.width = `${progress}%`;
            }
            
            // Mostrar barra de trabajo si está descargando
            const workProgress = downloadItem.querySelector('.download-work-progress');
            const workProgressFill = downloadItem.querySelector('.download-work-progress-fill');
            if (workProgress && workProgressFill) {
                workProgress.style.display = 'block';
                workProgressFill.classList.remove('paused');
            }
        }
    }

    markDownloadCompleted(downloadId) {
        const downloadItem = document.getElementById(`download-${downloadId}`);
        if (downloadItem) {
            downloadItem.className = 'download-item completed';
            const statusElement = downloadItem.querySelector('.download-status');
            if (statusElement) {
                const formatSpan = statusElement.querySelector('.download-format');
                statusElement.innerHTML = `Completado ${formatSpan ? formatSpan.outerHTML : ''}`;
            }
            const controls = downloadItem.querySelector('.download-controls');
            if (controls) {
                controls.innerHTML = '';
            }
            
            // Ocultar barra de trabajo cuando se complete
            const workProgress = downloadItem.querySelector('.download-work-progress');
            if (workProgress) {
                workProgress.style.display = 'none';
            }
        }
    }

    markDownloadError(downloadId, error) {
        const downloadItem = document.getElementById(`download-${downloadId}`);
        if (downloadItem) {
            downloadItem.className = 'download-item error';
            const statusElement = downloadItem.querySelector('.download-status');
            if (statusElement) {
                const formatSpan = statusElement.querySelector('.download-format');
                statusElement.innerHTML = `Error: ${error} ${formatSpan ? formatSpan.outerHTML : ''}`;
            }
            
            // Ocultar barra de trabajo cuando hay error
            const workProgress = downloadItem.querySelector('.download-work-progress');
            if (workProgress) {
                workProgress.style.display = 'none';
            }
        }
    }

    removeDownloadFromQueue(downloadId) {
        const downloadItem = document.getElementById(`download-${downloadId}`);
        if (downloadItem) {
            downloadItem.remove();
        }
    }

    async cancelDownload(downloadId) {
        try {
            const response = await fetch(`/cancel-download/${downloadId}`, {
                method: 'POST'
            });
            if (response.ok) {
                this.updateDownloadQueueFromServer();
            }
        } catch (error) {
            console.error('Error al cancelar descarga:', error);
        }
        // Resetear el input cuando se cancela una descarga
        this.urlInput.value = '';
        // Ocultar información de video/playlist
        this.videoInfoContainer.style.display = 'none';
        this.playlistInfoContainer.style.display = 'none';
        // Habilitar el botón de descarga
        this.downloadBtn.disabled = false;
        this.downloadBtn.textContent = 'Descargar';
    }

    async pauseDownload(downloadId) {
        try {
            const response = await fetch(`/pause-download/${downloadId}`, {
                method: 'POST'
            });
            if (response.ok) {
                this.updateDownloadQueueFromServer();
            }
        } catch (error) {
            console.error('Error al pausar descarga:', error);
        }
        
        // Actualizar barra de trabajo a estado pausado
        const downloadItem = document.getElementById(`download-${downloadId}`);
        if (downloadItem) {
            const workProgressFill = downloadItem.querySelector('.download-work-progress-fill');
            if (workProgressFill) {
                workProgressFill.classList.add('paused');
            }
        }
        
        this.showSuccess('Descarga pausada');
    }

    async resumeDownload(downloadId) {
        try {
            const response = await fetch(`/resume-download/${downloadId}`, {
                method: 'POST'
            });
            if (response.ok) {
                this.updateDownloadQueueFromServer();
            }
        } catch (error) {
            console.error('Error al reanudar descarga:', error);
        }
        
        // Actualizar barra de trabajo a estado activo
        const downloadItem = document.getElementById(`download-${downloadId}`);
        if (downloadItem) {
            const workProgress = downloadItem.querySelector('.download-work-progress');
            const workProgressFill = downloadItem.querySelector('.download-work-progress-fill');
            if (workProgress && workProgressFill) {
                workProgress.style.display = 'block';
                workProgressFill.classList.remove('paused');
            }
        }
        
        this.showSuccess('Descarga reanudada');
    }

    async clearCompleted() {
        try {
            const response = await fetch('/clear-completed', {
                method: 'POST'
            });
            if (response.ok) {
                this.updateDownloadQueueFromServer();
            }
        } catch (error) {
            console.error('Error al limpiar completados:', error);
        }
        
        this.showSuccess('Elementos completados eliminados');
    }

    async clearAll() {
        // Confirmar antes de limpiar todo
        if (confirm('¿Estás seguro de que quieres cancelar todas las descargas y limpiar la cola?')) {
            try {
                const response = await fetch('/cancel-all-downloads', {
                    method: 'POST'
                });
                if (response.ok) {
                    this.downloadQueue.innerHTML = '<div class="queue-empty">No hay descargas en cola</div>';
                    this.downloadQueueContainer.style.display = 'none';
                    this.updateDownloadQueueFromServer();
                }
            } catch (error) {
                console.error('Error al cancelar todas las descargas:', error);
            }
            this.showSuccess('Todas las descargas canceladas y cola limpiada');
        }
    }

    pauseAll() {
        // Implementar pausa de todas las descargas
        this.showError('Función de pausa en desarrollo');
    }

    showError(message) {
        // Crear span rojo prominente para errores
        this.errorMessage.innerHTML = `
            <span style="
                color: #dc3545;
                background-color: #f8d7da;
                border: 2px solid #dc3545;
                padding: 12px 20px;
                border-radius: 8px;
                font-weight: bold;
                font-size: 16px;
                display: inline-block;
                margin: 10px 0;
                box-shadow: 0 2px 8px rgba(220, 53, 69, 0.3);
                animation: shake 0.5s ease-in-out;
            ">
                ⚠️ ERROR: ${message}
            </span>
        `;
        this.errorMessage.style.display = 'block';
        
        // Añadir animación de shake si no existe
        if (!document.getElementById('shake-animation')) {
            const style = document.createElement('style');
            style.id = 'shake-animation';
            style.textContent = `
                @keyframes shake {
                    0%, 100% { transform: translateX(0); }
                    25% { transform: translateX(-5px); }
                    75% { transform: translateX(5px); }
                }
            `;
            document.head.appendChild(style);
        }
        
        setTimeout(() => this.hideError(), 8000);
    }

    showSuccess(message) {
        // Crear elemento de éxito temporal
        const successDiv = document.createElement('div');
        successDiv.className = 'success-message';
        successDiv.style.cssText = `
            background-color: #d4edda;
            color: #155724;
            padding: 15px;
            border-radius: 8px;
            border: 1px solid #c3e6cb;
            margin-top: 20px;
            display: flex;
            align-items: center;
            gap: 10px;
            box-shadow: 0 2px 4px rgba(0,0,0,0.1);
        `;
        successDiv.innerHTML = `<i class="fas fa-check-circle"></i> ${message}`;
        
        this.errorMessage.parentNode.insertBefore(successDiv, this.errorMessage);
        
        setTimeout(() => {
            successDiv.remove();
        }, 3000);
    }

    hideError() {
        this.errorMessage.style.display = 'none';
    }
}

// Variable global para la instancia
let youtubeDownloader;

// Inicializar la aplicación cuando el DOM esté listo
document.addEventListener('DOMContentLoaded', () => {
    youtubeDownloader = new YouTubeDownloader();
});