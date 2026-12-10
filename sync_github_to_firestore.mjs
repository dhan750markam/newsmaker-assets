/**
 * Syncs ALL images/assets from GitHub repo `dhan750markam/newsmaker-assets` into Cloud Firestore:
 * - `posters/` and `posters/backgrounds/` -> `poster_templates` (Crafto-ready with Photo + Profile slots)
 * - `posters/thumbnails/` -> automatically paired as `thumbnailUrl` when filename matches, or fallback to background
 * - `stickers/`, `fonts/`, `music/`, `videos/` -> `studio_assets`
 *
 * Sorted by latest commit/upload time (`updatedAt` descending = newest first).
 *
 * Usage:
 *   node sync_github_to_firestore.mjs .\service-account.local.json
 *   (Or in GitHub Actions with FIREBASE_SERVICE_ACCOUNT_JSON env var)
 */
import fs from "node:fs";
import crypto from "node:crypto";

const GITHUB_OWNER = "dhan750markam";
const GITHUB_REPO = "newsmaker-assets";
const GITHUB_BRANCH = "main";

const serviceAccount = process.env.FIREBASE_SERVICE_ACCOUNT_JSON
  ? JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON)
  : (() => {
      const keyPath = process.argv[2];
      if (!keyPath || !fs.existsSync(keyPath)) {
        console.error("Usage: node sync_github_to_firestore.mjs <path-to-service-account.json>");
        process.exit(1);
      }
      return JSON.parse(fs.readFileSync(keyPath, "utf8"));
    })();

function base64Url(input) {
  return Buffer.from(input).toString("base64").replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

async function getAccessToken() {
  const now = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = base64Url(
    JSON.stringify({
      iss: serviceAccount.client_email,
      scope: "https://www.googleapis.com/auth/datastore",
      aud: "https://oauth2.googleapis.com/token",
      exp: now + 3600,
      iat: now,
    })
  );
  const unsigned = `${header}.${claim}`;
  const signature = crypto
    .createSign("RSA-SHA256")
    .update(unsigned)
    .sign(serviceAccount.private_key, "base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${unsigned}.${signature}`,
    }),
  });
  const data = await res.json();
  if (!data.access_token) throw new Error(`Token error: ${JSON.stringify(data)}`);
  return data.access_token;
}

async function fetchRepoTree() {
  const res = await fetch(
    `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/git/trees/${GITHUB_BRANCH}?recursive=1`,
    { headers: { "User-Agent": "NewsMaker-Sync" } }
  );
  if (!res.ok) throw new Error(`GitHub tree error: ${res.status}`);
  const data = await res.json();
  return (data.tree || []).filter((entry) => entry.type === "blob" && !entry.path.endsWith(".gitkeep"));
}

async function fetchLatestCommitTimeMs(filePath) {
  const res = await fetch(
    `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/commits?path=${encodeURIComponent(filePath)}&per_page=1`,
    { headers: { "User-Agent": "NewsMaker-Sync" } }
  );
  if (!res.ok) return Date.now();
  const commits = await res.json();
  const iso = commits?.[0]?.commit?.committer?.date;
  return iso ? new Date(iso).getTime() : Date.now();
}

function cdnUrl(filePath) {
  return `https://cdn.jsdelivr.net/gh/${GITHUB_OWNER}/${GITHUB_REPO}@${GITHUB_BRANCH}/${filePath}`;
}

function cleanTitle(fileName) {
  return fileName
    .replace(/\.[^.]+$/, "")
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}

function detectCategory(pathLower) {
  if (pathLower.includes("election")) return "ELECTION";
  if (pathLower.includes("politic")) return "POLITICAL";
  if (pathLower.includes("crime")) return "CRIME";
  if (pathLower.includes("accident")) return "ACCIDENT";
  if (pathLower.includes("job") || pathLower.includes("bharti")) return "GOVT_JOB";
  if (pathLower.includes("edu") || pathLower.includes("exam")) return "EDUCATION";
  if (pathLower.includes("sport") || pathLower.includes("cricket")) return "SPORTS";
  if (pathLower.includes("weather") || pathLower.includes("rain")) return "WEATHER";
  if (pathLower.includes("local")) return "LOCAL";
  return "BREAKING";
}

function buildCraftoPosterProject(id, title, category, bgImageUrl) {
  return {
    id,
    title,
    category,
    width: 1080,
    height: 1080,
    background: {
      primaryHex: -16180944,
      secondaryHex: -15717810,
      isGradient: true,
      imageUrl: bgImageUrl,
    },
    elements: [
      {
        id: `${id}_photo`,
        name: "User News Photo",
        slotRole: "NEWS_PHOTO",
        type: "image",
        uriString: "",
        widthRatio: 0.84,
        heightRatio: 0.44,
        isLogo: false,
        isPlaceholder: true,
        xRatio: 0.5,
        yRatio: 0.4,
        scale: 1.0,
        rotationDeg: 0.0,
        opacity: 1.0,
        isLocked: false,
        isVisible: true,
      },
      {
        id: `${id}_headline`,
        name: "Headline Text",
        slotRole: "HEADLINE",
        type: "text",
        text: "YOUR HEADLINE TEXT HERE",
        fontSizeSp: 24.0,
        colorHex: -1,
        backgroundHex: -2936273,
        isBold: true,
        isItalic: false,
        hasShadow: true,
        fontStyle: "SANS",
        align: "CENTER",
        maxWidthRatio: 0.84,
        xRatio: 0.5,
        yRatio: 0.72,
        scale: 1.0,
        rotationDeg: 0.0,
        opacity: 1.0,
        isLocked: false,
        isVisible: true,
      },
      {
        id: `${id}_logo`,
        name: "Channel Logo",
        slotRole: "CHANNEL_LOGO",
        type: "image",
        uriString: "",
        widthRatio: 0.11,
        heightRatio: 0.11,
        isLogo: true,
        isPlaceholder: true,
        xRatio: 0.11,
        yRatio: 0.92,
        scale: 1.0,
        rotationDeg: 0.0,
        opacity: 1.0,
        isLocked: false,
        isVisible: true,
      },
      {
        id: `${id}_channel`,
        name: "Channel Details",
        slotRole: "FOOTER_TICKER",
        type: "text",
        text: "{{channel_name}}  |  {{username}}  |  {{reporter_name}}",
        bindingKey: "{{channel_name}}  |  {{username}}  |  {{reporter_name}}",
        fontSizeSp: 13.0,
        colorHex: -1,
        backgroundHex: -8446691,
        isBold: true,
        isItalic: false,
        hasShadow: false,
        fontStyle: "SANS",
        align: "CENTER",
        maxWidthRatio: 0.74,
        xRatio: 0.56,
        yRatio: 0.92,
        scale: 1.0,
        rotationDeg: 0.0,
        opacity: 1.0,
        isLocked: false,
        isVisible: true,
      },
    ],
  };
}

async function upsertFirestoreDoc(token, projectId, collection, docId, fields) {
  const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/${collection}/${encodeURIComponent(
    docId
  )}`;
  const res = await fetch(url, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ fields }),
  });
  if (!res.ok) {
    throw new Error(`Firestore upsert failed (${collection}/${docId}): ${res.status} ${await res.text()}`);
  }
}

async function main() {
  const token = await getAccessToken();
  const projectId = serviceAccount.project_id;
  const blobs = await fetchRepoTree();

  const thumbMap = new Map();
  for (const b of blobs) {
    if (b.path.startsWith("posters/thumbnails/")) {
      const base = b.path.split("/").pop().replace(/\.[^.]+$/, "").toLowerCase();
      thumbMap.set(base, cdnUrl(b.path));
    }
  }

  let priority = 1;
  for (const b of blobs) {
    const lower = b.path.toLowerCase();
    const isImage = /\.(png|jpg|jpeg|webp)$/.test(lower);
    const updatedAt = await fetchLatestCommitTimeMs(b.path);
    const fileName = b.path.split("/").pop();
    const baseName = fileName.replace(/\.[^.]+$/, "").toLowerCase();
    const docId = `gh_${b.path.replace(/[^a-zA-Z0-9]/g, "_").toLowerCase()}`;

    if ((lower.startsWith("posters/") && !lower.startsWith("posters/thumbnails/")) && isImage) {
      const bgUrl = cdnUrl(b.path);
      const thumbUrl = thumbMap.get(baseName) || bgUrl;
      const title = cleanTitle(fileName);
      const category = detectCategory(lower);
      const project = buildCraftoPosterProject(docId, title, category, bgUrl);

      await upsertFirestoreDoc(token, projectId, "poster_templates", docId, {
        id: { stringValue: docId },
        title: { stringValue: title },
        category: { stringValue: category },
        aspectRatio: { stringValue: "SQUARE_1_1" },
        thumbnailUrl: { stringValue: thumbUrl },
        priority: { integerValue: String(priority++) },
        updatedAt: { integerValue: String(updatedAt) },
        priceInr: { integerValue: "0" },
        isActive: { booleanValue: true },
        projectJson: { stringValue: JSON.stringify(project) },
      });
      console.log(`Synced poster template: ${b.path}`);
    } else if (
      lower.startsWith("stickers/") ||
      lower.startsWith("fonts/") ||
      lower.startsWith("music/") ||
      lower.startsWith("videos/")
    ) {
      const type = lower.startsWith("stickers/")
        ? "STICKERS"
        : lower.startsWith("fonts/")
        ? "FONTS"
        : lower.startsWith("music/")
        ? "MUSIC"
        : "VIDEO_OVERLAYS";

      await upsertFirestoreDoc(token, projectId, "studio_assets", docId, {
        id: { stringValue: docId },
        title: { stringValue: cleanTitle(fileName) },
        type: { stringValue: type },
        url: { stringValue: cdnUrl(b.path) },
        subtitle: { stringValue: `GitHub Asset • ${fileName}` },
        priority: { integerValue: String(priority++) },
        updatedAt: { integerValue: String(updatedAt) },
        priceInr: { integerValue: "0" },
        isActive: { booleanValue: true },
      });
      console.log(`Synced studio asset: ${b.path}`);
    }
  }
  console.log("GitHub -> Firestore sync complete!");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
