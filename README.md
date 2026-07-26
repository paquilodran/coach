# CV Coach

Aplicación web que analiza la compatibilidad entre un currículum y una oferta laboral. Permite cargar un CV en PDF o pegar texto, obtiene un análisis asistido por IA y genera un reporte descargable.

> **Demo pública:** añade aquí la URL de tu sitio alojado en Amazon S3 antes de entregar el proyecto.

## Características

- Extracción de texto de CVs PDF directamente en el navegador con `pdfjs-dist`.
- Análisis de compatibilidad ATS mediante una AWS Lambda Function URL que integra Groq.
- Puntaje animado, palabras clave presentes y faltantes, fortalezas y sugerencias.
- Descarga del reporte en PDF y copia del resultado al portapapeles.
- Historial de análisis por sesión cuando la Lambda está configurada con DynamoDB.
- Diseño responsive para escritorio y dispositivos móviles.

## Tecnologías

| Área | Tecnología |
| --- | --- |
| Frontend | React 18, Vite |
| Procesamiento de PDF | pdfjs-dist |
| Reportes | jsPDF |
| Iconos | Lucide React |
| Hosting | Amazon S3 |
| Backend | AWS Lambda Function URL |
| IA | Groq API |
| Historial opcional | Amazon DynamoDB |

## Arquitectura

```text
Usuario
  │
  ▼
React + Vite (Amazon S3)
  ├── Extrae texto desde PDF en el navegador
  └── POST / GET a AWS Lambda Function URL
                         │
                 ┌───────┴────────┐
                 ▼                ▼
              Groq API       DynamoDB (opcional)
```

## Ejecutar localmente

### Requisitos

- Node.js 18 o superior
- npm
- Una AWS Lambda Function URL configurada para el análisis

### Instalación

```bash
npm install
npm run dev
```

Abre la URL que muestre Vite, normalmente `http://localhost:5173`.

## Configuración del backend

La URL de la Lambda está definida actualmente en `src/CVCoach.jsx` como `LAMBDA_URL`. Configúrala con la Function URL de tu propia Lambda antes de desplegar o, preferiblemente, muévela a una variable de entorno de Vite para manejar distintos ambientes.

La Lambda debe aceptar:

- `POST` con `cv_texto`, `oferta_texto` y `sesion_id`.
- `GET` con `?sesion_id=<id>` para devolver el historial, si se habilita DynamoDB.

**Nunca incluyas claves de Groq, credenciales AWS ni archivos `.env` en el repositorio.** Las claves pertenecen a las variables de entorno de Lambda.

## Build y despliegue en S3

```bash
npm run build
```

El comando genera `dist/`. Para desplegar, sube el **contenido** de `dist/` a un bucket S3 configurado para hosting estático. Esa carpeta se ignora en Git porque es un artefacto generado reproducible.

## Estructura

```text
cv-coach/
├── src/
│   ├── CVCoach.jsx     # Interfaz, extracción PDF y comunicación con Lambda
│   └── main.jsx        # Punto de entrada React
├── index.html
├── vite.config.js
├── package.json
└── package-lock.json
```

Si conservas el código del backend, añádelo al repositorio en una ruta como `lambda/index.mjs`, sin credenciales.

## Licencia

Uso académico / demostración de proyecto.
