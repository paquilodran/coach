# CV Coach — Diagnóstico ATS con IA

> ¿Tu CV pasaría el filtro de un sistema ATS? Pega tu CV y una oferta laboral, y obtén en segundos un análisis de compatibilidad con score, palabras clave faltantes y sugerencias accionables para mejorar.

![Status](https://img.shields.io/badge/status-funcional-2DD4BF)
![AWS](https://img.shields.io/badge/AWS-Lambda%20%7C%20S3%20%7C%20DynamoDB-F5A623)
![Built with Kiro](https://img.shields.io/badge/built%20with-Kiro-8B5CF6)

**Demo en vivo:** [http://cv-coach-pq-2026-889068651074-us-east-1-an.s3-website-us-east-1.amazonaws.com](http://cv-coach-pq-2026-889068651074-us-east-1-an.s3-website-us-east-1.amazonaws.com)

**Video de presentación:** _(agregar enlace aquí una vez grabado)_

---

## El problema

Cada año, miles de postulantes son filtrados automáticamente por sistemas ATS (Applicant Tracking Systems) antes de que un humano siquiera vea su CV — muchas veces por no incluir las palabras clave exactas que la oferta pide, aunque sí tengan la experiencia relevante. La mayoría de las herramientas que resuelven esto (Jobscan, Teal, Rezi) son de pago, en inglés, y no están calibradas al mercado chileno/latinoamericano.

**CV Coach** resuelve esto de forma gratuita, instantánea y con feedback conversacional, específico y accionable — no solo un conteo de palabras.

## Cómo funciona

1. **Pegas o subes tu CV** (texto plano o PDF — la extracción ocurre en tu propio navegador, tu CV nunca se guarda como archivo en ningún servidor).
2. **Pegas el texto de la oferta laboral** a la que quieres postular.
3. **Un modelo de lenguaje (LLM)** analiza ambos textos y devuelve:
   - Un **score de compatibilidad** (0-100)
   - **Keywords presentes** vs. **keywords faltantes**
   - **Fortalezas** detectadas en tu perfil
   - **Sugerencias concretas y accionables** (no genéricas)
4. Puedes **copiar el reporte**, **descargarlo en PDF**, o **volver a analizar** después de editar tu CV para ver tu progreso en tiempo real.

## Capturas de pantalla

> _Agregar aquí 2-3 capturas reales: (1) pantalla inicial con el formulario, (2) resultado con score y keywords, (3) vista mobile responsive._

```
[ Captura 1: pantalla inicial ]
[ Captura 2: resultado del análisis ]
[ Captura 3: vista mobile ]
```

## Arquitectura

```
┌──────────────┐       ┌──────────────────┐       ┌──────────────────┐
│   Usuario    │──────▶│ Frontend / S3     │──────▶│  AWS Lambda      │
│  (navegador) │       │ (Static Site)     │       │  (Function URL)  │
└──────────────┘       └──────────────────┘       └────────┬─────────┘
                                                            │
                              ┌─────────────────────────────┼─────────────────────┐
                              ▼                             ▼
                    ┌──────────────────┐         ┌──────────────────────┐
                    │    Groq API      │         │   Amazon DynamoDB    │
                    │  (LLM - análisis)│         │ (historial persist.) │
                    └──────────────────┘         └──────────────────────┘
```

**Flujo de datos:**
1. El navegador extrae el texto del PDF localmente (`pdf.js`) — nada se sube como archivo.
2. El frontend (alojado en **Amazon S3** como sitio estático) envía el texto del CV + oferta a una **AWS Lambda** vía Function URL.
3. La Lambda arma un prompt estructurado y consulta un LLM (Groq/Llama 3.3) pidiendo una respuesta JSON estricta.
4. El resultado se guarda de forma asíncrona en **Amazon DynamoDB**, asociado a un `sesion_id` persistente en el navegador del usuario, permitiendo ver el progreso entre visitas.
5. El frontend renderiza el resultado con una barra de compatibilidad animada, tags de keywords y sugerencias.

## Stack técnico

| Capa | Tecnología |
|---|---|
| Frontend | React 18 + Vite, diseño custom (sin librerías de UI) |
| Extracción de PDF | `pdf.js` (100% en el navegador, sin subir archivos) |
| Exportación | `jsPDF` (reporte descargable en PDF) |
| Hosting | Amazon S3 (sitio estático) |
| Backend | AWS Lambda (Node.js) con Function URL |
| Base de datos | Amazon DynamoDB (historial de análisis) |
| IA / LLM | Groq API (modelo Llama 3.3 70B) |
| Desarrollo asistido | Kiro |

## Uso de AWS

- **Amazon S3**: hosting del frontend como sitio web estático, con acceso público de solo lectura vía bucket policy.
- **AWS Lambda**: backend serverless que orquesta la llamada al LLM y a DynamoDB, expuesto vía Function URL (sin necesidad de API Gateway).
- **Amazon DynamoDB**: almacena el historial de análisis por sesión (`sesion_id` como partition key, `timestamp` como sort key), permitiendo mostrar comparaciones de progreso ("subiste de 40 a 72 puntos").

## Uso de Kiro

_(Completar con el detalle específico de qué partes del proyecto se desarrollaron o iteraron usando Kiro — specs, hooks, MCP, steering — junto con capturas de pantalla del proceso.)_

## Cómo correrlo localmente

```bash
git clone https://github.com/paquilodran/coach.git
cd coach
npm install
npm run dev
```

Abre `http://localhost:5173` en tu navegador.

> **Nota:** necesitas tu propia Lambda desplegada y su Function URL configurada en `src/CVCoach.jsx` (constante `LAMBDA_URL`) para que el análisis funcione, ya que el backend no está incluido en este repositorio por seguridad (no se expone la API key de Groq).

## Despliegue en AWS

### 1. Backend (Lambda)
1. Crear función Lambda (Node.js 18.x, rol con permisos de DynamoDB).
2. Pegar el código de `lambda/index.mjs`.
3. Configurar variables de entorno: `GROQ_API_KEY`, `TABLA_HISTORIAL`.
4. Habilitar Function URL (Auth: NONE, CORS abierto).

### 2. Base de datos (DynamoDB)
1. Crear tabla `cv-coach-historial`.
2. Partition key: `sesion_id` (String). Sort key: `timestamp` (Number).

### 3. Frontend (S3)
```bash
npm run build
```
Sube el contenido de `dist/` a un bucket S3 con **Static website hosting** habilitado y una bucket policy de lectura pública.

## Mejoras futuras

Las siguientes mejoras están identificadas pero no implementadas debido a las restricciones de AWS Academy (sin soporte para Cognito ni creación de usuarios IAM, y credenciales que expiran por sesión):

- **Comparación simultánea contra múltiples ofertas**: analizar el mismo CV contra varias ofertas en paralelo y rankearlas por compatibilidad.
- **Historial visual de progreso**: gráfico de evolución del score ATS entre análisis de la misma sesión, para que el usuario vea el impacto de cada iteración del CV.
- **Exportación del historial**: descargar todos los análisis de una sesión como CSV o PDF consolidado.
- **Soporte multiidioma**: el sistema actual funciona en español e inglés, pero el prompt podría extenderse para detectar el idioma automáticamente y devolver el análisis en el mismo idioma del CV.
- **Análisis de LinkedIn**: además del CV, permitir pegar el texto del perfil de LinkedIn y compararlo con la oferta.

## Autor

**Patricio Quilodrán** — Estudiante de Ingeniería en Informática, Duoc UC.  
[GitHub](https://github.com/paquilodran) · [LinkedIn](#)

---

_Proyecto desarrollado para el Reto 2: Aplicaciones Web del hackathon — combinando AWS, Kiro y APIs del navegador para resolver un problema real de empleabilidad._
