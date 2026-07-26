/**
 * index.mjs
 *
 * Lambda para CV/LinkedIn Coach.
 * Recibe { cv_texto, oferta_texto } vía POST (Function URL) y devuelve
 * el análisis JSON generado por Groq. Además guarda cada análisis en
 * DynamoDB para historial persistente (GET con ?historial=true lo consulta).
 *
 * CONFIGURACIÓN EN LA CONSOLA AWS:
 * 1. Crear tabla DynamoDB:
 *    - Nombre: cv-coach-historial
 *    - Partition key: sesion_id (String)
 *    - Sort key: timestamp (Number)
 *
 * 2. Crear función Lambda:
 *    - Runtime: Node.js 20.x
 *    - Rol de ejecución: usar el rol existente "LabRole"
 *
 * 3. Variables de entorno:
 *    - GROQ_API_KEY = tu_api_key_de_groq
 *    - TABLA_HISTORIAL = cv-coach-historial
 *
 * 4. Function URL con Auth type NONE y CORS abierto (igual que antes).
 *
 * 5. Instalar el SDK de DynamoDB como capa o incluirlo en el deployment package,
 *    ya que el runtime de Node.js 20.x de Lambda NO trae @aws-sdk/client-dynamodb
 *    preinstalado (a diferencia de Node 18.x que sí lo incluía). Si tu Academy
 *    solo permite pegar código inline sin subir un .zip con node_modules,
 *    usa Node.js 18.x como runtime en su lugar, donde el SDK v3 viene incluido.
 */

import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, PutCommand, QueryCommand } from "@aws-sdk/lib-dynamodb";

const GROQ_API_KEY = process.env.GROQ_API_KEY;
const GROQ_MODEL = "llama-3.3-70b-versatile";
const TABLA_HISTORIAL = process.env.TABLA_HISTORIAL || "cv-coach-historial";

const ddbClient = new DynamoDBClient({});
const ddb = DynamoDBDocumentClient.from(ddbClient);

const SYSTEM_PROMPT = `Eres un experto reclutador técnico y especialista en optimización de CVs para sistemas ATS (Applicant Tracking Systems).

Tu tarea es comparar un CV contra una oferta laboral específica y devolver EXCLUSIVAMENTE un objeto JSON válido, sin texto adicional, sin markdown, sin backticks, con la siguiente estructura exacta:

{
  "score_ats": <número entero 0-100, qué tan bien calza el CV con la oferta>,
  "resumen": "<1 frase breve resumiendo el match general>",
  "keywords_presentes": ["<palabra clave 1>", "<palabra clave 2>", ...],
  "keywords_faltantes": ["<palabra clave 1>", "<palabra clave 2>", ...],
  "fortalezas": ["<fortaleza concreta 1>", "<fortaleza concreta 2>"],
  "sugerencias": ["<sugerencia accionable 1>", "<sugerencia accionable 2>", "<sugerencia accionable 3>"]
}

Reglas:
- "keywords_presentes" y "keywords_faltantes" deben ser términos técnicos o de habilidades extraídos literalmente de la oferta laboral.
- Las sugerencias deben ser accionables y específicas, no genéricas.
- El score_ats debe reflejar de forma realista el porcentaje de keywords/requisitos cubiertos, ponderando también la relevancia de la experiencia.
- Responde SOLO con el JSON. No agregues explicaciones antes o después.`;

const SYSTEM_PROMPT_GENERAR_REESCRITO = `Eres un experto en redacción de CVs profesionales. Tu tarea es tomar el CV de un candidato y reescribirlo completo, mejorando la claridad, el impacto y la estructura, PERO sin inventar experiencia, títulos, empresas ni fechas que no estén en el original.

Reglas:
- OBLIGATORIO: la primera línea del CV reescrito debe ser el nombre completo del candidato, y la segunda línea sus datos de contacto (email, teléfono, LinkedIn, GitHub, etc.) tal como aparecen en el CV original. Nunca omitas esta información.
- Usa verbos de acción fuertes al inicio de cada logro/responsabilidad (ej: "Lideré", "Implementé", "Reduje").
- Cuantifica logros cuando el CV original dé pistas de números, sin inventar cifras que no existan.
- Organiza en secciones claras: Perfil profesional, Experiencia, Educación, Habilidades, Certificaciones (usa solo las secciones que apliquen según el contenido real).
- Mantén el mismo idioma del CV original.
- Devuelve SOLO el texto del CV reescrito, en texto plano con saltos de línea, sin explicaciones antes o después, sin markdown ni backticks.`;

const SYSTEM_PROMPT_GENERAR_ATS = `Eres un experto en optimización de CVs para sistemas ATS (Applicant Tracking Systems). Tu tarea es tomar el CV de un candidato y la oferta laboral, y reescribir el CV para maximizar su compatibilidad ATS con esa oferta específica.

Reglas:
- OBLIGATORIO: la primera línea del CV debe ser el nombre completo del candidato, y la segunda línea sus datos de contacto (email, teléfono, LinkedIn, GitHub, etc.) tal como aparecen en el CV original. Nunca omitas esta información.
- Incorpora de forma natural las palabras clave de la oferta laboral que el candidato SÍ pueda respaldar con su experiencia real (no inventes experiencia que no existe).
- No repitas la misma keyword de forma forzada en múltiples bullets distintos si en el CV original solo aparece una vez — mejor priorizar naturalidad sobre repetición artificial.
- Usa formato simple: sin tablas, columnas, íconos ni elementos gráficos — solo texto lineal con títulos de sección en mayúsculas.
- Prioriza términos técnicos exactos tal como aparecen en la oferta (ej: si la oferta dice "CI/CD", usa esa sigla, no solo "integración continua").
- Mantén el mismo idioma del CV original.
- No inventes títulos, empresas, fechas ni certificaciones que no estén en el CV original.
- Devuelve SOLO el texto del CV optimizado, en texto plano con saltos de línea, sin explicaciones antes o después, sin markdown ni backticks.`;

// Headers CORS reutilizables en todas las respuestas
const CORS_HEADERS = {
  "Content-Type": "application/json",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

export const handler = async (event) => {
  const metodo = event.requestContext?.http?.method;

  // Manejo de preflight CORS (el navegador manda OPTIONS antes del POST real)
  if (metodo === "OPTIONS") {
    return { statusCode: 200, headers: CORS_HEADERS, body: "" };
  }

  // GET ?sesion_id=xxx → devuelve el historial de esa sesión desde DynamoDB
  if (metodo === "GET") {
    try {
      const sesionId = event.queryStringParameters?.sesion_id;
      if (!sesionId) {
        return {
          statusCode: 400,
          headers: CORS_HEADERS,
          body: JSON.stringify({ error: "Falta el parámetro 'sesion_id'." }),
        };
      }

      const resultadoQuery = await ddb.send(
        new QueryCommand({
          TableName: TABLA_HISTORIAL,
          KeyConditionExpression: "sesion_id = :sid",
          ExpressionAttributeValues: { ":sid": sesionId },
          ScanIndexForward: true, // orden cronológico ascendente
        })
      );

      return {
        statusCode: 200,
        headers: CORS_HEADERS,
        body: JSON.stringify({ historial: resultadoQuery.Items || [] }),
      };
    } catch (error) {
      console.error("Error al consultar historial:", error);
      return {
        statusCode: 500,
        headers: CORS_HEADERS,
        body: JSON.stringify({ error: "No se pudo obtener el historial.", detalle: error.message }),
      };
    }
  }

  try {
    if (!GROQ_API_KEY) {
      return {
        statusCode: 500,
        headers: CORS_HEADERS,
        body: JSON.stringify({ error: "GROQ_API_KEY no configurada en la Lambda." }),
      };
    }

    // Log defensivo para depurar qué está llegando realmente (revisar en CloudWatch si vuelve a fallar)
    console.log("event.body recibido:", event.body);
    console.log("event.isBase64Encoded:", event.isBase64Encoded);

    let rawBody = event.body;
    if (event.isBase64Encoded) {
      rawBody = Buffer.from(event.body, "base64").toString("utf-8");
    }

    const body = typeof rawBody === "string" ? JSON.parse(rawBody) : rawBody;
    const { cv_texto, oferta_texto, sesion_id, accion, modo } = body || {};

    if (!cv_texto || !oferta_texto) {
      return {
        statusCode: 400,
        headers: CORS_HEADERS,
        body: JSON.stringify({ error: "Faltan campos 'cv_texto' y/o 'oferta_texto'." }),
      };
    }

    // Límite defensivo de tamaño (evita gastar tokens de más o abusos)
    const MAX_CHARS = 8000;
    const cvRecortado = cv_texto.slice(0, MAX_CHARS);
    const ofertaRecortada = oferta_texto.slice(0, MAX_CHARS);

    // ── Modo "generar_cv": produce el CV reescrito o el optimizado para ATS ──
    if (accion === "generar_cv") {
      const systemPrompt = modo === "ats" ? SYSTEM_PROMPT_GENERAR_ATS : SYSTEM_PROMPT_GENERAR_REESCRITO;
      const userPromptGeneracion = `CV DEL CANDIDATO:
${cvRecortado}

OFERTA LABORAL:
${ofertaRecortada}

Genera el CV según las instrucciones indicadas.`;

      const groqGenResponse = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${GROQ_API_KEY}`,
        },
        body: JSON.stringify({
          model: GROQ_MODEL,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPromptGeneracion },
          ],
          temperature: 0.4,
        }),
      });

      if (!groqGenResponse.ok) {
        const errorText = await groqGenResponse.text();
        console.error("Error de Groq (generación):", errorText);
        return {
          statusCode: 502,
          headers: CORS_HEADERS,
          body: JSON.stringify({ error: "Error al generar el CV.", detalle: errorText }),
        };
      }

      const dataGen = await groqGenResponse.json();
      const cvGenerado = dataGen.choices[0].message.content.trim();

      return {
        statusCode: 200,
        headers: CORS_HEADERS,
        body: JSON.stringify({ cv_generado: cvGenerado }),
      };
    }

    // ── Modo por defecto: análisis de compatibilidad ATS ──
    const userPrompt = `CV DEL CANDIDATO:
${cvRecortado}

OFERTA LABORAL:
${ofertaRecortada}

Analiza el CV contra la oferta y devuelve el JSON según el formato indicado.`;

    const groqResponse = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${GROQ_API_KEY}`,
      },
      body: JSON.stringify({
        model: GROQ_MODEL,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: userPrompt },
        ],
        temperature: 0.3,
        response_format: { type: "json_object" },
      }),
    });

    if (!groqResponse.ok) {
      const errorText = await groqResponse.text();
      console.error("Error de Groq:", errorText);
      return {
        statusCode: 502,
        headers: CORS_HEADERS,
        body: JSON.stringify({ error: "Error al consultar Groq API.", detalle: errorText }),
      };
    }

    const data = await groqResponse.json();
    const rawContent = data.choices[0].message.content;
    const cleanContent = rawContent.replace(/```json|```/g, "").trim();
    const resultado = JSON.parse(cleanContent);

    // Guardar en DynamoDB si viene un sesion_id (best-effort: si falla, no bloquea la respuesta al usuario)
    if (sesion_id) {
      try {
        await ddb.send(
          new PutCommand({
            TableName: TABLA_HISTORIAL,
            Item: {
              sesion_id,
              timestamp: Date.now(),
              score_ats: resultado.score_ats,
              resumen: resultado.resumen,
            },
          })
        );
      } catch (dbError) {
        console.error("No se pudo guardar en DynamoDB (no bloqueante):", dbError);
      }
    }

    return {
      statusCode: 200,
      headers: CORS_HEADERS,
      body: JSON.stringify(resultado),
    };

  } catch (error) {
    console.error("Error en Lambda:", error);
    return {
      statusCode: 500,
      headers: CORS_HEADERS,
      body: JSON.stringify({ error: "Error interno.", detalle: error.message }),
    };
  }
};
