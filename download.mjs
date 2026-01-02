#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { parse } from "csv-parse";
import sanitize from "sanitize-filename";
import pLimit from "p-limit";
import cliProgress from "cli-progress";
import dotenv from "dotenv";

dotenv.config();

const CSV_PATH = process.argv.slice(2).join(" "); // aceita caminho com espaços
const DOWNLOAD_DIR_RAW = process.env.DOWNLOAD_DIR;
const CONCURRENCY = 3;

// Nomes das colunas do seu CSV
const COL_A = "aula";
const COL_B = "descricao";
const COL_C = "video";
const COL_D = "titulo_video";
const COL_URL = "url_720p";

if (!CSV_PATH) {
    console.error("Uso: node download.mjs <arquivo.csv>");
    process.exit(1);
}
if (!DOWNLOAD_DIR_RAW) {
    console.error("Erro: defina DOWNLOAD_DIR no arquivo .env");
    process.exit(1);
}

// Normaliza caminho do destino
const DOWNLOAD_DIR = path.resolve(DOWNLOAD_DIR_RAW);

if (!fs.existsSync(CSV_PATH)) {
    console.error("Erro: CSV não encontrado:", CSV_PATH);
    process.exit(1);
}
if (!fs.statSync(CSV_PATH).isFile()) {
    console.error("Erro: o caminho informado não é um arquivo:", CSV_PATH);
    process.exit(1);
}

function ensureDir(dir) {
    return fs.promises.mkdir(dir, { recursive: true });
}

function extFromUrl(url) {
    try {
        const u = new URL(url);
        const ext = path.extname(u.pathname);
        return ext && ext.length <= 6 ? ext : ".mp4";
    } catch {
        return ".mp4";
    }
}

function formatMB(bytes) {
    return (bytes / 1024 / 1024).toFixed(1);
}

function slugPart(value) {
    const s = String(value ?? "").trim();
    const noAccents = s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const withHyphen = noAccents.replace(/\s+/g, "-");
    const cleaned = withHyphen.replace(/[^a-zA-Z0-9._-]/g, "");
    const collapsed = cleaned.replace(/-+/g, "-").replace(/^-|-$/g, "");
    return sanitize(collapsed);
}

function twoDigitFromVideo(value) {
    const s = String(value ?? "");
    const m = s.match(/(\d+)/);
    const n = m ? Number(m[1]) : 0;
    return String(n).padStart(2, "0");
}

function buildFileName(row, ext) {
    const a = slugPart(row[COL_A]);
    const b = slugPart(row[COL_B]);
    const c = twoDigitFromVideo(row[COL_C]); // só número com 2 dígitos
    const d = slugPart(row[COL_D]);

    const base = [a, b, c, d].filter(Boolean).join("-");
    return `${base}${ext}`;
}

function looksLikeUrl(value) {
    const s = String(value ?? "").trim();
    return /^https?:\/\//i.test(s);
}

async function readCsvObjects(file) {
    const rows = [];
    await new Promise((resolve, reject) => {
        fs.createReadStream(file)
            .pipe(
                parse({
                    columns: true,        // ✅ usa cabeçalho
                    delimiter: ";",       // ✅ seu CSV é ;
                    skip_empty_lines: true,
                    trim: true,
                    bom: true,
                })
            )
            .on("data", (row) => rows.push(row))
            .on("end", resolve)
            .on("error", reject);
    });
    return rows;
}

async function downloadFile({ url, dest, bar }) {
    const res = await fetch(url, {
        redirect: "follow",
        headers: {
            "User-Agent":
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
            "Accept": "*/*",
            "Accept-Encoding": "identity",
            // Referer ajuda quando o CDN protege hotlinking
            "Referer": "https://www.estrategiaconcursos.com.br/",
            // Range ajuda quando o servidor espera download “streaming”
            "Range": "bytes=0-"
        },
    });
    if (!res.ok || !res.body) {
        const txt = await res.text().catch(() => "");
        throw new Error(`HTTP ${res.status} ${res.statusText} | ${txt.slice(0, 200)}`);
    }

    const total = Number(res.headers.get("content-length") || 0);
    bar.setTotal(total || 1);

    let downloaded = 0;
    const reader = res.body.getReader();
    const file = fs.createWriteStream(dest);

    while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        downloaded += value.byteLength;
        bar.update(downloaded, {
            mbDone: formatMB(downloaded),
            mbTotal: total ? formatMB(total) : "?",
        });

        file.write(Buffer.from(value));
    }

    file.end();
}

(async () => {
    await ensureDir(DOWNLOAD_DIR);

    const rows = await readCsvObjects(CSV_PATH);
    console.log("Linhas lidas:", rows.length);


    const multibar = new cliProgress.MultiBar(
        {
            clearOnComplete: false,
            hideCursor: true,
            format: "{filename} |{bar}| {percentage}% | {mbDone}MB / {mbTotal}MB",
        },
        cliProgress.Presets.shades_classic
    );

    const limit = pLimit(Math.min(CONCURRENCY, 3));

    const tasks = rows.map((row) =>
        limit(async () => {
            const url = row[COL_URL];
            if (!looksLikeUrl(url)) return;

            const ext = extFromUrl(url);
            const filename = buildFileName(row, ext);
            const dest = path.join(DOWNLOAD_DIR, filename);

            if (fs.existsSync(dest)) {
                console.log(`⏭️  Já existe: ${filename}`);
                return;
            }

            const bar = multibar.create(1, 0, {
                filename: filename.slice(0, 44).padEnd(44, " "),
                mbDone: "0.0",
                mbTotal: "?",
            });

            try {
                await downloadFile({ url, dest, bar });
            } catch (e) {
                const cause = e?.cause;
                const extra = cause
                    ? ` | cause: ${cause.code || ""} ${cause.message || cause}`
                    : "";
                console.error(`❌ Falha: ${filename} (${e?.message || e}${extra})`);
                if (fs.existsSync(dest)) {
                    try { fs.unlinkSync(dest); } catch { }
                }
            } finally {
                bar.stop();
            }
        })
    );

    await Promise.all(tasks);
    multibar.stop();
    console.log("\n✅ Downloads finalizados!");
})().catch((err) => {
    console.error("Erro fatal:", err);
    process.exit(1);
});
