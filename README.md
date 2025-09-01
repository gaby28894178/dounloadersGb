# YouTube Downloader

Una aplicación web moderna para descargar videos de YouTube en formato MP4 o MP3, con soporte para videos individuales y listas de reproducción completas.

## Características

- ✅ Descarga videos individuales de YouTube
- ✅ Descarga listas de reproducción completas
- ✅ Conversión a MP3 (solo audio) o MP4 (video completo)
- ✅ Interfaz moderna y responsive
- ✅ Vista previa de información del video/playlist
- ✅ Barra de progreso para descargas
- ✅ Manejo de errores

## Instalación

1. Clona o descarga este repositorio
2. Navega al directorio del proyecto:
   ```bash
   cd "Videos youtube dounloaders"
   ```

3. Instala las dependencias:
   ```bash
   npm install
   ```

## Uso

1. Inicia el servidor:
   ```bash
   npm start
   ```

2. Abre tu navegador y ve a: `http://localhost:3000`

3. Pega la URL del video o playlist de YouTube

4. Selecciona el formato (MP4 para video, MP3 para audio)

5. Elige si descargar solo el video actual o la lista completa

6. Haz clic en "Obtener Info" para ver los detalles

7. Haz clic en "Descargar" para iniciar la descarga

## Formatos Soportados

- **MP4**: Video completo con audio
- **MP3**: Solo audio (convertido automáticamente)

## Tipos de URL Soportadas

- Videos individuales: `https://www.youtube.com/watch?v=VIDEO_ID`
- Videos cortos: `https://youtu.be/VIDEO_ID`
- Listas de reproducción: `https://www.youtube.com/playlist?list=PLAYLIST_ID`
- Videos en listas: `https://www.youtube.com/watch?v=VIDEO_ID&list=PLAYLIST_ID`

## Dependencias Principales

- **Express.js**: Servidor web
- **ytdl-core**: Descarga de videos de YouTube
- **fluent-ffmpeg**: Conversión de audio/video
- **ffmpeg-static**: Binario de FFmpeg

## Estructura del Proyecto

```
Videos youtube dounloaders/
├── package.json          # Configuración y dependencias
├── server.js            # Servidor Express principal
├── public/              # Archivos estáticos
│   ├── index.html      # Interfaz de usuario
│   ├── styles.css      # Estilos CSS
│   └── script.js       # Lógica del frontend
├── downloads/          # Carpeta de descargas (se crea automáticamente)
└── README.md           # Este archivo
```

## Notas Importantes

- Las descargas se realizan directamente en el navegador
- La aplicación requiere conexión a internet
- Algunos videos pueden tener restricciones de descarga
- El tiempo de descarga depende del tamaño del video y la velocidad de internet

## Solución de Problemas

### Error: "URL de YouTube inválida"
- Verifica que la URL sea de YouTube
- Asegúrate de que el video sea público

### Error: "Error al descargar el video"
- El video puede tener restricciones de edad o región
- Intenta con otro video

### La descarga es muy lenta
- Depende de tu conexión a internet
- Videos de alta calidad tardan más en descargarse

## Licencia

MIT License - Puedes usar este código libremente.

## Advertencia Legal

Este software es solo para uso educativo y personal. Respeta los derechos de autor y las políticas de YouTube. El usuario es responsable del uso que haga de esta herramienta.# gabyDounloaders
# dounloadersGb
