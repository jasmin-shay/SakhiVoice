import express from "express";
import cors from "cors";
import { contacts } from "./contacts.js";

const app = express();
const PORT = process.env.PORT || 4000;
const AI_KEY = (process.env.AI_API_KEY || "").trim();

app.use(cors());
app.use(express.json());

// Health check
app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", app: "Sakhi Voice" });
});

// Tells the frontend whether the optional AI key is set
app.get("/api/config", (_req, res) => {
  res.json({
    aiEnabled: AI_KEY.length > 0,
    message: AI_KEY ? "AI key set" : "AI key not set. Basic voice mode is on."
  });
});

// Demo contact list
app.get("/api/contacts", (_req, res) => {
  res.json(contacts);
});

app.listen(PORT, () => {
  console.log(`Sakhi Voice backend running on port ${PORT}`);
});
