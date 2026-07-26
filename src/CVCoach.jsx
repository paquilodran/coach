import { useState, useEffect, useRef } from "react";
import {
  Upload,
  FileText,
  Loader2,
  AlertCircle,
  CheckCircle2,
  XCircle,
  Copy,
  Trash2,
  Download,
  Check,
} from "lucide-react";
import * as pdfjsLib from "pdfjs-dist";
import pdfjsWorker from "pdfjs-dist/build/pdf.worker.min.js?url";
import jsPDF from "jspdf";

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

// URL de tu Lambda Function URL (reemplaza con la tuya)
const LAMBDA_URL = "https://k5ordue355obsqqhw4ahobhnva0xuqdl.lambda-url.us-east-1.on.aws/";

const CV_EJEMPLO = `Patricio Quilodrán
Estudiante de Ingeniería en Informática, Duoc UC.
Experiencia en desarrollo fullstack (React, Node.js, Django), infraestructura cloud AWS
(EC2, S3, Lambda, VPC), y ciberseguridad (Security Groups, análisis de vulnerabilidades,
pruebas con Metasploit). Certificaciones: AWS Academy Cloud Foundations, AWS Serverless
Demonstrated, CSFPC y CAPC (CertiProf). Experiencia previa en atención al cliente en retail,
logística y salud.`;

const OFERTA_EJEMPLO = `Buscamos Practicante de Desarrollo Cloud Junior.
Requisitos: conocimientos de AWS (Lambda, S3, DynamoDB), experiencia con Docker y
contenedores, nociones de CI/CD (GitHub Actions), conocimientos básicos de Python o Node.js,
buena comunicación y trabajo en equipo. Deseable: experiencia con Kubernetes y Terraform.`;

const MAX_CHARS = 8000;

function useCountUp(valorFinal) {
  const [valor, setValor] = useState(0);
  useEffect(() => {
    if (valorFinal == null) {
      setValor(0);
      return;
    }
    let inicio = null;
    const duracion = 900;
    function paso(timestamp) {
      if (!inicio) inicio = timestamp;
      const progreso = Math.min((timestamp - inicio) / duracion, 1);
      setValor(Math.round(progreso * valorFinal));
      if (progreso < 1) requestAnimationFrame(paso);
    }
    requestAnimationFrame(paso);
  }, [valorFinal]);
  return valor;
}

function rangoScore(score) {
  if (score >= 75) return "Excelente match — tu CV está bien alineado con esta oferta.";
  if (score >= 50) return "Buen match, pero hay espacio claro para mejorar.";
  return "Necesita trabajo — revisa las sugerencias antes de postular.";
}

export default function CVCoach() {
  const [cvTexto, setCvTexto] = useState("");
  const [ofertaTexto, setOfertaTexto] = useState("");
  const [resultado, setResultado] = useState(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState(null);
  const [nombreArchivo, setNombreArchivo] = useState(null);
  const [extrayendo, setExtrayendo] = useState(false);
  const [historial, setHistorial] = useState([]); // { score, fecha } — comparación dentro de la sesión
  const [copiado, setCopiado] = useState(false);
  const scoreAnimado = useCountUp(resultado?.score_ats);

  // sesion_id persistente en este navegador — permite historial entre visitas (guardado en DynamoDB)
  const sesionIdRef = useRef(null);
  if (!sesionIdRef.current) {
    let id = localStorage.getItem("cvcoach_sesion_id");
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem("cvcoach_sesion_id", id);
    }
    sesionIdRef.current = id;
  }

  // Cargar historial previo desde DynamoDB (vía la Lambda) al abrir la app
  useEffect(() => {
    fetch(`${LAMBDA_URL}?sesion_id=${sesionIdRef.current}`)
      .then((r) => (r.ok ? r.json() : { historial: [] }))
      .then((data) => {
        const items = (data.historial || []).map((h) => ({
          score: h.score_ats,
          fecha: new Date(h.timestamp).toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" }),
        }));
        if (items.length) setHistorial(items);
      })
      .catch(() => {
        // Si falla (ej. tabla no configurada aún), simplemente no mostramos historial previo
      });
  }, []);

  const limpiarTodo = () => {
    setCvTexto("");
    setOfertaTexto("");
    setResultado(null);
    setError(null);
    setNombreArchivo(null);
    // El historial NO se borra: vive en DynamoDB asociado a tu sesion_id persistente
  };

  const copiarReporte = () => {
    if (!resultado) return;
    const texto = `CV COACH — REPORTE DE COMPATIBILIDAD
Score: ${resultado.score_ats}/100
${resultado.resumen}

PRESENTES: ${resultado.keywords_presentes?.join(", ") || "-"}
FALTANTES: ${resultado.keywords_faltantes?.join(", ") || "-"}

FORTALEZAS:
${resultado.fortalezas?.map((f) => `- ${f}`).join("\n") || "-"}

SUGERENCIAS:
${resultado.sugerencias?.map((s) => `- ${s}`).join("\n") || "-"}`;
    navigator.clipboard.writeText(texto);
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2000);
  };

  const descargarPDF = () => {
    if (!resultado) return;
    const doc = new jsPDF();
    const margen = 15;
    let y = 20;

    doc.setFont("helvetica", "bold");
    doc.setFontSize(18);
    doc.text("CV Coach — Reporte de compatibilidad", margen, y);
    y += 12;

    doc.setFontSize(14);
    doc.text(`Score: ${resultado.score_ats}/100`, margen, y);
    y += 8;

    doc.setFont("helvetica", "normal");
    doc.setFontSize(11);
    const resumenLineas = doc.splitTextToSize(resultado.resumen || "", 180);
    doc.text(resumenLineas, margen, y);
    y += resumenLineas.length * 6 + 6;

    const seccion = (titulo, items) => {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(12);
      doc.text(titulo, margen, y);
      y += 7;
      doc.setFont("helvetica", "normal");
      doc.setFontSize(10);
      (items || []).forEach((item) => {
        const lineas = doc.splitTextToSize(`- ${item}`, 180);
        doc.text(lineas, margen, y);
        y += lineas.length * 5.5;
      });
      y += 6;
    };

    seccion("Keywords presentes", resultado.keywords_presentes);
    seccion("Keywords faltantes", resultado.keywords_faltantes);
    seccion("Fortalezas detectadas", resultado.fortalezas);
    seccion("Cómo mejorar", resultado.sugerencias);

    doc.save("cv-coach-reporte.pdf");
  };

  const cargarEjemplo = () => {
    setCvTexto(CV_EJEMPLO);
    setOfertaTexto(OFERTA_EJEMPLO);
    setNombreArchivo(null);
    setError(null);
  };

  const manejarArchivo = async (e) => {
    const archivo = e.target.files[0];
    if (!archivo) return;
    setNombreArchivo(archivo.name);
    setError(null);

    try {
      if (archivo.type === "application/pdf") {
        setExtrayendo(true);
        const buffer = await archivo.arrayBuffer();
        const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;
        let textoCompleto = "";

        for (let i = 1; i <= pdf.numPages; i++) {
          const pagina = await pdf.getPage(i);
          const contenido = await pagina.getTextContent();
          const textoPagina = contenido.items.map((item) => item.str).join(" ");
          textoCompleto += textoPagina + "\n";
        }

        if (!textoCompleto.trim()) {
          setError(
            "No se pudo extraer texto de este PDF (puede ser un escaneo/imagen). Por favor pega el texto de tu CV manualmente abajo."
          );
        } else {
          setCvTexto(textoCompleto.trim());
        }
      } else {
        const texto = await archivo.text();
        setCvTexto(texto);
      }
    } catch (err) {
      setError("No se pudo leer el archivo. Intenta pegar el texto de tu CV directamente.");
    } finally {
      setExtrayendo(false);
    }
  };

  const analizar = async () => {
    if (extrayendo) {
      setError("Espera a que termine de leerse el archivo antes de analizar.");
      return;
    }
    if (!cvTexto.trim() || !ofertaTexto.trim()) {
      setError("Completa tanto el CV como la oferta laboral antes de analizar.");
      return;
    }
    setError(null);
    setCargando(true);
    setResultado(null);

    try {
      const res = await fetch(LAMBDA_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cv_texto: cvTexto, oferta_texto: ofertaTexto, sesion_id: sesionIdRef.current }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `Error del servidor (${res.status})`);
      }

      const data = await res.json();
      setResultado(data);
      setHistorial((prev) => [
        ...prev,
        { score: data.score_ats, fecha: new Date().toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" }) },
      ]);
    } catch (err) {
      setError(err.message || "No se pudo completar el análisis. Intenta de nuevo.");
    } finally {
      setCargando(false);
    }
  };

  const colorScore = (score) => {
    if (score >= 75) return "#2DD4BF";
    if (score >= 50) return "#F5A623";
    return "#F87171";
  };

  return (
    <div
      style={{
        minHeight: "100vh",
        background: "#12151A",
        color: "#E8EAED",
        fontFamily: "'Inter', sans-serif",
        padding: "48px 24px",
      }}
    >
      <style>{`
        @media (max-width: 640px) {
          .cvcoach-pasos { grid-template-columns: 1fr !important; }
          .cvcoach-keywords { grid-template-columns: 1fr !important; }
          .cvcoach-container { padding: 32px 16px !important; }
        }
      `}</style>
      <div style={{ maxWidth: "760px", margin: "0 auto" }}>
        {/* Encabezado */}
        <div
          style={{
            marginBottom: "40px",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            gap: "16px",
            flexWrap: "wrap",
          }}
        >
          <div>
            <div
              style={{
                fontFamily: "'JetBrains Mono', monospace",
                fontSize: "12px",
                letterSpacing: "0.15em",
                color: "#6B7280",
                textTransform: "uppercase",
                marginBottom: "8px",
              }}
            >
              cv-coach · diagnóstico ats
            </div>
            <h1
              style={{
                fontFamily: "'JetBrains Mono', monospace",
                fontSize: "28px",
                fontWeight: 700,
                margin: 0,
                lineHeight: 1.3,
              }}
            >
              ¿Tu CV pasaría el filtro?
            </h1>
            <p style={{ color: "#9CA3AF", fontSize: "15px", marginTop: "8px" }}>
              Pega tu CV y la oferta laboral. Te decimos exactamente qué falta.
            </p>
          </div>
          {(cvTexto || ofertaTexto || resultado) && (
            <button
              onClick={limpiarTodo}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "6px",
                background: "none",
                border: "1px solid #2A2F3A",
                borderRadius: "6px",
                padding: "8px 12px",
                color: "#9CA3AF",
                fontSize: "12px",
                cursor: "pointer",
                fontFamily: "'JetBrains Mono', monospace",
                whiteSpace: "nowrap",
              }}
            >
              <Trash2 size={13} /> limpiar todo
            </button>
          )}
        </div>

        {/* ¿Cómo funciona? — ocupa el espacio antes del primer análisis */}
        {!resultado && (
          <div
            className="cvcoach-pasos"
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(3, 1fr)",
              gap: "12px",
              marginBottom: "24px",
            }}
          >
            {[
              { paso: "01", texto: "Pega o sube tu CV (PDF o texto)" },
              { paso: "02", texto: "Pega el texto de la oferta laboral" },
              { paso: "03", texto: "Recibe score, keywords y sugerencias concretas" },
            ].map((item) => (
              <div
                key={item.paso}
                style={{
                  background: "#1C2028",
                  border: "1px solid #2A2F3A",
                  borderRadius: "8px",
                  padding: "16px",
                }}
              >
                <div
                  style={{
                    fontFamily: "'JetBrains Mono', monospace",
                    fontSize: "11px",
                    color: "#2DD4BF",
                    marginBottom: "6px",
                  }}
                >
                  {item.paso}
                </div>
                <div style={{ fontSize: "13px", color: "#9CA3AF", lineHeight: 1.4 }}>{item.texto}</div>
              </div>
            ))}
          </div>
        )}

        {/* Panel de entrada */}
        <div
          style={{
            background: "#1C2028",
            border: "1px solid #2A2F3A",
            borderRadius: "10px",
            padding: "24px",
            marginBottom: "24px",
          }}
        >
          <div style={{ marginBottom: "20px" }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: "8px",
              }}
            >
              <label
                style={{
                  fontFamily: "'JetBrains Mono', monospace",
                  fontSize: "12px",
                  color: "#9CA3AF",
                  textTransform: "uppercase",
                  letterSpacing: "0.05em",
                }}
              >
                01 · tu cv
              </label>
              <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
                <button
                  onClick={cargarEjemplo}
                  style={{
                    background: "none",
                    border: "none",
                    padding: 0,
                    fontSize: "13px",
                    color: "#8B93A1",
                    cursor: "pointer",
                    textDecoration: "underline",
                    textUnderlineOffset: "3px",
                  }}
                >
                  usar ejemplo
                </button>
                <label
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "6px",
                    fontSize: "13px",
                    color: "#2DD4BF",
                    cursor: "pointer",
                  }}
                >
                  <Upload size={14} />
                  {extrayendo ? "Leyendo PDF..." : nombreArchivo ? nombreArchivo : "Subir CV (.pdf o .txt)"}
                  <input
                    type="file"
                    accept=".txt,.pdf,application/pdf,text/plain"
                    onChange={manejarArchivo}
                    disabled={extrayendo}
                    style={{ display: "none" }}
                  />
                </label>
              </div>
            </div>
            <textarea
              value={cvTexto}
              onChange={(e) => setCvTexto(e.target.value)}
              placeholder="Pega el texto completo de tu CV aquí..."
              style={{
                width: "100%",
                minHeight: "120px",
                background: "#0F1115",
                border: "1px solid #2A2F3A",
                borderRadius: "6px",
                padding: "12px",
                color: "#E8EAED",
                fontSize: "14px",
                fontFamily: "'Inter', sans-serif",
                resize: "vertical",
                boxSizing: "border-box",
              }}
            />
            <div
              style={{
                fontSize: "11px",
                color: cvTexto.length > MAX_CHARS ? "#F87171" : "#4B5563",
                textAlign: "right",
                marginTop: "4px",
                fontFamily: "'JetBrains Mono', monospace",
              }}
            >
              {cvTexto.length} / {MAX_CHARS}
            </div>
          </div>

          <div>
            <label
              style={{
                fontFamily: "'JetBrains Mono', monospace",
                fontSize: "12px",
                color: "#9CA3AF",
                textTransform: "uppercase",
                letterSpacing: "0.05em",
                display: "block",
                marginBottom: "8px",
              }}
            >
              02 · oferta laboral
            </label>
            <textarea
              value={ofertaTexto}
              onChange={(e) => setOfertaTexto(e.target.value)}
              placeholder="Pega el texto de la oferta de trabajo aquí..."
              style={{
                width: "100%",
                minHeight: "120px",
                background: "#0F1115",
                border: "1px solid #2A2F3A",
                borderRadius: "6px",
                padding: "12px",
                color: "#E8EAED",
                fontSize: "14px",
                fontFamily: "'Inter', sans-serif",
                resize: "vertical",
                boxSizing: "border-box",
              }}
            />
          </div>

          {error && (
            <div
              style={{
                display: "flex",
                alignItems: "flex-start",
                gap: "8px",
                marginTop: "16px",
                padding: "12px",
                background: "rgba(245, 166, 35, 0.1)",
                border: "1px solid rgba(245, 166, 35, 0.3)",
                borderRadius: "6px",
                fontSize: "13px",
                color: "#F5A623",
              }}
            >
              <AlertCircle size={16} style={{ flexShrink: 0, marginTop: "1px" }} />
              <span>{error}</span>
            </div>
          )}

          <button
            onClick={analizar}
            disabled={cargando}
            style={{
              marginTop: "20px",
              width: "100%",
              padding: "14px",
              background: cargando ? "#2A2F3A" : "#2DD4BF",
              color: cargando ? "#9CA3AF" : "#0F1115",
              border: "none",
              borderRadius: "6px",
              fontSize: "14px",
              fontWeight: 700,
              fontFamily: "'JetBrains Mono', monospace",
              letterSpacing: "0.05em",
              textTransform: "uppercase",
              cursor: cargando ? "not-allowed" : "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: "8px",
            }}
          >
            {cargando ? (
              <>
                <Loader2 size={16} className="animate-spin" />
                analizando...
              </>
            ) : (
              "ejecutar diagnóstico"
            )}
          </button>
        </div>

        {/* Historial de intentos en esta sesión — comparación antes/después */}
        {historial.length > 1 && (
          <div
            style={{
              background: "#1C2028",
              border: "1px solid #2A2F3A",
              borderRadius: "10px",
              padding: "16px 24px",
              marginBottom: "24px",
              display: "flex",
              alignItems: "center",
              gap: "16px",
            }}
          >
            <span
              style={{
                fontFamily: "'JetBrains Mono', monospace",
                fontSize: "11px",
                color: "#9CA3AF",
                textTransform: "uppercase",
                letterSpacing: "0.05em",
              }}
            >
              progreso
            </span>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
              {historial.map((h, i) => (
                <span key={i} style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <span
                    style={{
                      fontFamily: "'JetBrains Mono', monospace",
                      fontSize: "14px",
                      fontWeight: 700,
                      color: colorScore(h.score),
                    }}
                  >
                    {h.score}
                  </span>
                  {i < historial.length - 1 && <span style={{ color: "#4B5563" }}>→</span>}
                </span>
              ))}
              {historial[historial.length - 1].score > historial[0].score && (
                <span style={{ fontSize: "12px", color: "#2DD4BF", marginLeft: "4px" }}>
                  +{historial[historial.length - 1].score - historial[0].score} pts desde tu primer intento
                </span>
              )}
            </div>
          </div>
        )}

        {/* Resultado */}
        {resultado && (
          <div
            style={{
              background: "#1C2028",
              border: "1px solid #2A2F3A",
              borderRadius: "10px",
              padding: "24px",
            }}
          >
            {/* Barra de compatibilidad estilo pipeline */}
            <div style={{ marginBottom: "24px" }}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: "10px",
                  flexWrap: "wrap",
                  gap: "10px",
                }}
              >
                <span
                  style={{
                    fontFamily: "'JetBrains Mono', monospace",
                    fontSize: "12px",
                    color: "#9CA3AF",
                    textTransform: "uppercase",
                    letterSpacing: "0.05em",
                  }}
                >
                  compatibilidad
                </span>
                <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                  <button
                    onClick={copiarReporte}
                    title="Copiar reporte como texto"
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "5px",
                      background: "none",
                      border: "1px solid #2A2F3A",
                      borderRadius: "6px",
                      padding: "6px 10px",
                      color: copiado ? "#2DD4BF" : "#9CA3AF",
                      fontSize: "12px",
                      cursor: "pointer",
                    }}
                  >
                    {copiado ? <Check size={13} /> : <Copy size={13} />}
                    {copiado ? "copiado" : "copiar"}
                  </button>
                  <button
                    onClick={descargarPDF}
                    title="Descargar reporte en PDF"
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "5px",
                      background: "none",
                      border: "1px solid #2A2F3A",
                      borderRadius: "6px",
                      padding: "6px 10px",
                      color: "#9CA3AF",
                      fontSize: "12px",
                      cursor: "pointer",
                    }}
                  >
                    <Download size={13} /> pdf
                  </button>
                  <span
                    style={{
                      fontFamily: "'JetBrains Mono', monospace",
                      fontSize: "32px",
                      fontWeight: 700,
                      color: colorScore(resultado.score_ats),
                    }}
                  >
                    {scoreAnimado}
                    <span style={{ fontSize: "16px", color: "#6B7280" }}>/100</span>
                  </span>
                </div>
              </div>
              <div
                style={{
                  height: "8px",
                  background: "#0F1115",
                  borderRadius: "4px",
                  overflow: "hidden",
                  border: "1px solid #2A2F3A",
                }}
              >
                <div
                  style={{
                    height: "100%",
                    width: `${scoreAnimado}%`,
                    background: colorScore(resultado.score_ats),
                    transition: "width 0.1s linear",
                  }}
                />
              </div>
              <p style={{ fontSize: "13px", color: colorScore(resultado.score_ats), marginTop: "10px", fontWeight: 600 }}>
                {rangoScore(resultado.score_ats)}
              </p>
              <p style={{ fontSize: "14px", color: "#9CA3AF", marginTop: "6px", lineHeight: 1.5 }}>
                {resultado.resumen}
              </p>
            </div>

            {/* Keywords */}
            <div className="cvcoach-keywords" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "16px", marginBottom: "24px" }}>
              <div>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "6px",
                    fontFamily: "'JetBrains Mono', monospace",
                    fontSize: "11px",
                    color: "#2DD4BF",
                    textTransform: "uppercase",
                    letterSpacing: "0.05em",
                    marginBottom: "10px",
                  }}
                >
                  <CheckCircle2 size={14} /> presentes
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                  {resultado.keywords_presentes?.map((kw, i) => (
                    <span
                      key={i}
                      style={{
                        fontSize: "12px",
                        padding: "4px 10px",
                        borderRadius: "4px",
                        background: "rgba(45, 212, 191, 0.1)",
                        border: "1px solid rgba(45, 212, 191, 0.3)",
                        color: "#2DD4BF",
                      }}
                    >
                      {kw}
                    </span>
                  ))}
                </div>
              </div>
              <div>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "6px",
                    fontFamily: "'JetBrains Mono', monospace",
                    fontSize: "11px",
                    color: "#F5A623",
                    textTransform: "uppercase",
                    letterSpacing: "0.05em",
                    marginBottom: "10px",
                  }}
                >
                  <XCircle size={14} /> faltantes
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                  {resultado.keywords_faltantes?.map((kw, i) => (
                    <span
                      key={i}
                      style={{
                        fontSize: "12px",
                        padding: "4px 10px",
                        borderRadius: "4px",
                        background: "rgba(245, 166, 35, 0.1)",
                        border: "1px solid rgba(245, 166, 35, 0.3)",
                        color: "#F5A623",
                      }}
                    >
                      {kw}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            {/* Fortalezas */}
            <div style={{ marginBottom: "24px" }}>
              <div
                style={{
                  fontFamily: "'JetBrains Mono', monospace",
                  fontSize: "12px",
                  color: "#9CA3AF",
                  textTransform: "uppercase",
                  letterSpacing: "0.05em",
                  marginBottom: "10px",
                }}
              >
                fortalezas detectadas
              </div>
              <ul style={{ margin: 0, paddingLeft: "18px", color: "#D1D5DB", fontSize: "14px", lineHeight: 1.7 }}>
                {resultado.fortalezas?.map((f, i) => (
                  <li key={i}>{f}</li>
                ))}
              </ul>
            </div>

            {/* Sugerencias */}
            <div>
              <div
                style={{
                  fontFamily: "'JetBrains Mono', monospace",
                  fontSize: "12px",
                  color: "#9CA3AF",
                  textTransform: "uppercase",
                  letterSpacing: "0.05em",
                  marginBottom: "10px",
                }}
              >
                cómo mejorar
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                {resultado.sugerencias?.map((s, i) => (
                  <div
                    key={i}
                    style={{
                      display: "flex",
                      gap: "10px",
                      padding: "12px",
                      background: "#0F1115",
                      border: "1px solid #2A2F3A",
                      borderRadius: "6px",
                      fontSize: "14px",
                      color: "#D1D5DB",
                      lineHeight: 1.5,
                    }}
                  >
                    <FileText size={16} style={{ flexShrink: 0, color: "#6B7280", marginTop: "2px" }} />
                    <span>{s}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
