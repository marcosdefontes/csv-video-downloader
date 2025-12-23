#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { parse } from "csv-parse";
import sanitize from "sanitize-filename";
import pLimit from "p-limit";
import cliProgress from "cli-progress";
import dotenv from "dotenv";

dotenv.config();

const CSV_PATH = process.argv[2]; // CSV vem como argumento
const DOWNLOAD_DIR = process.env.DOWNLOAD_DIR;
const CONCURRENCY = 3;

if (!CSV_PATH) {
    console.error("Uso: node download.mjs <arquivo.csv>");
    process.exit(1);
}

if (!DOWNLOAD_DIR) {
    console.error("Erro: defina DOWNLOAD_DIR no arquivo .env");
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

// Remove acentos + troca espaços por hífen + limpa caracteres ruins
function slugPart(value) {
    const s = String(value ?? "").trim();

    // remove acentos
    const noAccents = s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");

    // espaços -> hífen
    const withHyphen = noAccents.replace(/\s+/g, "-");

    // remove caracteres que podem quebrar nome de arquivo/URL
    const cleaned = withHyphen.replace(/[^a-zA-Z0-9._-]/g, "");

    // colapsa hífens repetidos
    const collapsed = cleaned.replace(/-+/g, "-").replace(/^-|-$/g, "");

    // sanitize garante compatibilidade com Windows também
    return sanitize(collapsed);
}

// Coluna C: pega número e formata com 2 dígitos
function twoDigitFromColumnC(value) {
    const s = String(value ?? "");
    const m = s.match(/(\d+)/);
    const n = m ? Number(m[1]) : 0;
    return String(n).padStart(2, "0");
}

// Nome: [A]-[B]-[Cnum]-[D]
function buildFileNameFromRow(row, ext) {
    const colA = row[0];
    const colB = row[1];
    const colC = row[2];
    const colD = row[3];

    const a = slugPart(colA);
    const b = slugPart(colB);
    const c = twoDigitFromColumnC(colC);
    const d = slugPart(colD);

    const base = [a, b, c, d].filter(Boolean).join("-");
    return `${base}${ext}`;
}

function looksLikeUrl(value) {
    const s = String(value ?? "").trim();
    return /^https?:\/\//i.test(s);
}

async function readCsvAsRows(file) {
    const rows = [];
    await new Promise((resolve, reject) => {
        fs.createReadStream(file)
            .pipe(
                parse({
                    columns: false, // importante: vamos trabalhar por POSIÇÃO (A,B,C,D,E)
                    skip_empty_lines: true,
                    trim: true,
                    delimiters: [";"],
                })
            )
            .on("data", (row) => rows.push(row))
            .on("end", resolve)
            .on("error", reject);
    });
    return rows;
}

async function downloadFile({ url, dest, bar }) {
    const res = await fetch(url);
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);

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

    let rows = await readCsvAsRows(CSV_PATH);
    console.log(`ℹ️  ${rows.length} linhas lidas do CSV.`);
    console.log("Exemplo primeira linha:", rows[0]);
    console.log("URL (col E) da primeira linha:", rows[0]?.[4]);

    // Se a primeira linha não parece ter URL na coluna E, assume que é cabeçalho e remove
    if (rows.length && !looksLikeUrl(rows[0]?.[4])) {
        rows = rows.slice(1);
    }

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
            const url = row?.[4]; // coluna E
            if (!looksLikeUrl(url)) return;

            const ext = extFromUrl(url);
            const filename = buildFileNameFromRow(row, ext);
            const dest = path.join(DOWNLOAD_DIR, filename);

            if (fs.existsSync(dest)) {
                console.log(`⏭️  Já existe: ${filename}`);
                return;
            }

            const bar = multibar.create(1, 0, {
                filename: filename.slice(0, 40).padEnd(40, " "),
                mbDone: "0.0",
                mbTotal: "?",
            });

            try {
                await downloadFile({ url, dest, bar });
            } catch (e) {
                console.error(`❌ Falha: ${filename} (${String(e.message || e)})`);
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
