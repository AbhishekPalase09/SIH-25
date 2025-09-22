// server.js
// Full-stack backend for Digital Yantra Generator
// Node.js + Express + better-sqlite3
// Install: npm install express cors better-sqlite3

const express = require("express");
const cors = require("cors");
const path = require("path");
const fs = require("fs");
const Database = require("better-sqlite3");

const app = express();
app.use(cors());
app.use(express.json({ limit: "5mb" }));

// Serve static index.html and assets
app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});
app.use(express.static(__dirname));

// ---------- Simple DB (SQLite) ----------
const DB_FILE = path.join(__dirname, "yantra_data.db");
const db = new Database(DB_FILE);

// Initialize table for saved designs
db.prepare(
  `CREATE TABLE IF NOT EXISTS designs (
    id INTEGER PRIMARY KEY,
    name TEXT,
    yantra_type TEXT,
    latitude REAL,
    longitude REAL,
    params TEXT,
    created_at TEXT
  )`
).run();

// ---------- Yantra metadata (served to front-end) ----------
const YANTRAS = [
  {
    id: "samrat",
    name: "Samrat Yantra (Giant Sundial)",
    short: "Gnomon tilt = latitude; hour lines on horizontal dial.",
    uses: [
      "Precise solar time (sundial)",
      "Solar observations, equinox/solstice marks",
      "Educational & historical demonstration"
    ],
    inputs: ["latitude", "longitude", "dialRadiusMeters", "scalePxPerMeter"],
    info: "Large vertical triangular gnomon aligned with Earth's axis; hour lines are computed using standard sundial projection formulas."
  },
  {
    id: "rama",
    name: "Rama / Ram Yantra (Vertical Circle Instruments)",
    short: "Two vertical circular walls allow altitude/azimuth readings.",
    uses: [
      "Altitude & azimuth measurement",
      "Latitude checks and angular observations",
      "Educational display"
    ],
    inputs: ["latitude", "longitude", "ringRadiusMeters", "scalePxPerMeter"],
    info: "Composed of two circular walls (N-S and E-W oriented). Sight slots and ring radii are computed for a chosen observation altitude."
  },
  {
    id: "digamsa",
    name: "Digamsa Yantra (Horizontal Circular Indicator)",
    short: "Circular dial with azimuth markings for star/sun positions.",
    uses: [
      "Azimuth readings",
      "Mapping star directions to ground coordinates",
      "Teaching spherical-projection geometry"
    ],
    inputs: ["latitude", "longitude", "dialRadiusMeters", "scalePxPerMeter"],
    info: "Circular horizontal dial; azimuth and elevation lines are projected and converted into marking coordinates."
  }
];

// Endpoint: list available yantras
app.get("/api/yantras", (req, res) => {
  res.json(YANTRAS);
});

// --- Utility math helpers ---
const toRad = (d) => (d * Math.PI) / 180.0;
const toDeg = (r) => (r * 180.0) / Math.PI;

// Compute hour-line angle theta (radians) for horizontal sundial
// formula: theta = atan( sin H / (tan phi * cos H) )
function hourLineAngleRad(phiRad, HRad) {
  const num = Math.sin(HRad);
  const denom = Math.tan(phiRad) * Math.cos(HRad);
  return Math.atan2(num, denom);
}

// Samrat generator
function generateSamrat({ latitude, longitude, dialRadiusMeters = 5, scalePxPerMeter = 60 }) {
  const phiRad = toRad(latitude);
  const centerPx = 400; // svg center px
  const Rpx = dialRadiusMeters * scalePxPerMeter;
  const hours = [-6,-5,-4,-3,-2,-1,0,1,2,3,4,5,6];
  const lines = [];
  for (let h of hours) {
    const Hdeg = 15 * h;
    const HRad = toRad(Hdeg);
    const thetaRad = hourLineAngleRad(phiRad, HRad);
    const thetaDeg = toDeg(thetaRad);
    const x = centerPx + Rpx * Math.sin(thetaRad);
    const y = centerPx - Rpx * Math.cos(thetaRad);
    lines.push({
      hour: 12 + h,
      Hdeg,
      thetaDeg,
      end: { x: Number(x.toFixed(2)), y: Number(y.toFixed(2)) }
    });
  }
  return {
    type: "samrat",
    name: "Samrat Yantra",
    location: { latitude, longitude },
    tiltDeg: Number(latitude.toFixed(6)),
    dialRadiusMeters,
    scalePxPerMeter,
    svgCenterPx: centerPx,
    lines
  };
}

// Rama generator (simplified model)
// We create two orthogonal circular rings (N-S and E-W) and compute sight slots for a chosen altitude set.
// For MVP we compute ring radii in px and markers at 15-degree azimuth steps.
function generateRama({ latitude, longitude, ringRadiusMeters = 4, scalePxPerMeter = 60 }) {
  const centerPx = 400;
  const Rpx = ringRadiusMeters * scalePxPerMeter;
  // compute sight markers around ring (azimuth markers)
  const markers = [];
  for (let az = 0; az < 360; az += 15) {
    const rad = toRad(az);
    const x = centerPx + Rpx * Math.cos(rad);
    const y = centerPx + Rpx * Math.sin(rad);
    markers.push({ azimuthDeg: az, x: Number(x.toFixed(2)), y: Number(y.toFixed(2)) });
  }
  return {
    type: "rama",
    name: "Rama Yantra",
    location: { latitude, longitude },
    ringRadiusMeters,
    scalePxPerMeter,
    svgCenterPx: centerPx,
    markers
  };
}

// Digamsa generator (simplified)
// Horizontal circular dial with azimuth markings and elevation rings (for common altitudes)
function generateDigamsa({ latitude, longitude, dialRadiusMeters = 3.5, scalePxPerMeter = 70 }) {
  const centerPx = 400;
  const Rpx = dialRadiusMeters * scalePxPerMeter;
  const azimuths = [];
  for (let az = 0; az < 360; az += 15) {
    const rad = toRad(az);
    azimuths.push({
      az: az,
      x: Number((centerPx + Rpx * Math.cos(rad)).toFixed(2)),
      y: Number((centerPx + Rpx * Math.sin(rad)).toFixed(2))
    });
  }
  const elevationRings = [15,30,45,60]; // degrees
  const rings = elevationRings.map(el => {
    // map elevation to ring radius: simple proportional mapping (for visualization)
    const r = Rpx * (1 - el / 90);
    return { elevationDeg: el, rPx: Number(r.toFixed(2)) };
  });
  return {
    type: "digamsa",
    name: "Digamsa Yantra",
    location: { latitude, longitude },
    dialRadiusMeters,
    scalePxPerMeter,
    svgCenterPx: centerPx,
    azimuths,
    rings
  };
}

// Endpoint: generate yantra geometry
// POST /api/generate { type, latitude, longitude, params... }
app.post("/api/generate", (req, res) => {
  const body = req.body || {};
  const type = (body.type || "samrat").toLowerCase();
  const latitude = parseFloat(body.latitude);
  const longitude = parseFloat(body.longitude);
  if (isNaN(latitude)) return res.status(400).json({ error: "latitude required" });

  const base = {
    latitude,
    longitude,
  };

  try {
    if (type === "samrat") {
      const dialRadiusMeters = parseFloat(body.dialRadiusMeters) || 5;
      const scalePxPerMeter = parseFloat(body.scalePxPerMeter) || 60;
      const out = generateSamrat({ ...base, dialRadiusMeters, scalePxPerMeter });
      return res.json(out);
    } else if (type === "rama") {
      const ringRadiusMeters = parseFloat(body.ringRadiusMeters) || 4;
      const scalePxPerMeter = parseFloat(body.scalePxPerMeter) || 60;
      const out = generateRama({ ...base, ringRadiusMeters, scalePxPerMeter });
      return res.json(out);
    } else if (type === "digamsa") {
      const dialRadiusMeters = parseFloat(body.dialRadiusMeters) || 3.5;
      const scalePxPerMeter = parseFloat(body.scalePxPerMeter) || 70;
      const out = generateDigamsa({ ...base, dialRadiusMeters, scalePxPerMeter });
      return res.json(out);
    } else {
      return res.status(400).json({ error: "unknown yantra type" });
    }
  } catch (err) {
    console.error("generate error:", err);
    return res.status(500).json({ error: "server error" });
  }
});

// Endpoint: save design to DB
app.post("/api/saveDesign", (req, res) => {
  const { name, yantra_type, latitude, longitude, params } = req.body;
  if (!name || !yantra_type || typeof latitude === "undefined") {
    return res.status(400).json({ error: "missing params" });
  }
  const created_at = new Date().toISOString();
  const stmt = db.prepare("INSERT INTO designs (name, yantra_type, latitude, longitude, params, created_at) VALUES (?,?,?,?,?,?)");
  const info = stmt.run(name, yantra_type, latitude, longitude, JSON.stringify(params||{}), created_at);
  return res.json({ ok: true, id: info.lastInsertRowid });
});

// Endpoint: list saved designs
app.get("/api/listDesigns", (req, res) => {
  const rows = db.prepare("SELECT id, name, yantra_type, latitude, longitude, params, created_at FROM designs ORDER BY id DESC LIMIT 200").all();
  return res.json(rows.map(r => ({ ...r, params: r.params ? JSON.parse(r.params) : {} })));
});

// Quick health endpoint
app.get("/api/ping", (req, res) => res.json({ ok: true, ts: new Date().toISOString() }));

// Start server
const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`Digital Yantra server running on port ${PORT}`);
});
