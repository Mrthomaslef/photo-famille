// Chiffre l'album pour la publication sur GitHub Pages (AES-256-GCM, clé familiale PBKDF2-SHA256 600 000 it.,
// même mot de passe et même sel qu'Agenda Famille / Voyages-Voyages — Trousseau t3-vault « voyages-coffre »).
// Entrées (locales, jamais publiées) : data/catalog.json, thumbs/*.jpg
// Sorties (publiées) : data/album.enc.json + enc/<nom opaque>.bin (iv 12 o || chiffré || tag 16 o)
// Usage : VAULT_PASS="$(~/.t3/bin/t3-vault get voyages-coffre --field password)" node encrypt_album.mjs
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.dirname(new URL(import.meta.url).pathname);
const SALT_B64 = "aZ8Oiv0y/9WGeM9dk+PDkA==";
const ITER = 600000;
const pass = (process.env.VAULT_PASS || "").trim();
if (!pass) { console.error("VAULT_PASS manquant"); process.exit(1); }
const key = crypto.pbkdf2Sync(pass, Buffer.from(SALT_B64, "base64"), ITER, 32, "sha256");

const enc = (buf) => {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", key, iv);
  return Buffer.concat([iv, c.update(buf), c.final(), c.getAuthTag()]);
};
// nom de fichier opaque (ne révèle ni date ni identifiant)
const opaque = (name) => crypto.createHmac("sha256", key).update(name).digest("hex").slice(0, 24) + ".bin";

const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "data/catalog.json"), "utf8"));
delete catalog.group_jid; // contient un numéro de téléphone

const outDir = path.join(ROOT, "enc");
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir);
let n = 0;
for (const p of catalog.photos) {
  const src = p.thumb && path.join(ROOT, p.thumb);
  if (!src || !fs.existsSync(src)) { p.thumb = ""; continue; }
  const name = opaque(p.thumb);
  fs.writeFileSync(path.join(outDir, name), enc(fs.readFileSync(src)));
  p.thumb = "enc/" + name;
  n++;
}

const iv = crypto.randomBytes(12);
const c = crypto.createCipheriv("aes-256-gcm", key, iv);
const ct = Buffer.concat([c.update(JSON.stringify(catalog), "utf8"), c.final(), c.getAuthTag()]);
fs.writeFileSync(path.join(ROOT, "data/album.enc.json"), JSON.stringify({
  v: 2, alg: "AES-256-GCM", kdf: "PBKDF2-SHA256", iter: ITER, salt: SALT_B64,
  iv: iv.toString("base64"), ct: ct.toString("base64"), updated_at: catalog.updated_at,
}));
console.log(`Album chiffré : ${n} vignettes, catalogue ${(ct.length / 1e6).toFixed(1)} Mo`);
