import { useState } from "react";

// Family list: the people Sakhi is allowed to pay, message and call.
// A son or daughter sets it up once. Saved only on this phone.

const KEY = "sakhi-family";

export function loadFamily() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function saveFamily(list) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* storage not available */
  }
}

// "98765 43210" -> "919876543210"
function cleanPhone(p) {
  const d = String(p || "").replace(/\D/g, "");
  return d.length === 10 ? "91" + d : d;
}

const EMPTY = { name: "", aliases: "", upi: "", phone: "" };

export default function Family({ family, demo, onChange, onClose }) {
  const [form, setForm] = useState(EMPTY);
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState("");
  const canPick = typeof navigator !== "undefined" && "contacts" in navigator && "select" in navigator.contacts;

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const save = (e) => {
    e.preventDefault();
    const name = form.name.trim();
    const upi = form.upi.trim();
    if (!name) return setError("Please enter a name.");
    if (upi && !/^[\w.\-]+@[\w.\-]+$/.test(upi)) return setError("UPI ID looks wrong. Example: name@okhdfcbank");
    const person = {
      id: editing ?? Date.now(),
      name,
      aliases: form.aliases
        .split(",")
        .map((a) => a.trim())
        .filter(Boolean),
      upi,
      phone: cleanPhone(form.phone)
    };
    const list = editing ? family.map((p) => (p.id === editing ? person : p)) : [...family, person];
    saveFamily(list);
    onChange(list);
    setForm(EMPTY);
    setEditing(null);
    setError("");
  };

  const edit = (p) => {
    setEditing(p.id);
    setForm({ name: p.name, aliases: (p.aliases || []).join(", "), upi: p.upi || "", phone: p.phone || "" });
  };

  const remove = (id) => {
    const list = family.filter((p) => p.id !== id);
    saveFamily(list);
    onChange(list);
  };

  // Android Chrome: pick a person from the phone's contacts
  const pick = async () => {
    try {
      const [c] = await navigator.contacts.select(["name", "tel"], { multiple: false });
      if (c) setForm({ ...form, name: c.name?.[0] || form.name, phone: c.tel?.[0] || form.phone });
    } catch {
      /* cancelled */
    }
  };

  return (
    <div className="family">
      <div className="family-head">
        <h2>Family list</h2>
        <button className="plain" onClick={onClose}>
          Close
        </button>
      </div>
      <p className="family-note">
        Sakhi only pays, messages and calls people on this list. Saved only on this phone.
        {!family.length && " Demo names are used until you add your family."}
      </p>

      <ul className="family-list">
        {(family.length ? family : demo).map((p) => (
          <li key={p.id}>
            <div>
              <b>{p.name}</b>
              {p.aliases?.length > 0 && <span> ({p.aliases.filter((a) => /^[\w\s]+$/.test(a)).slice(0, 3).join(", ")})</span>}
              <div className="family-sub">
                {p.upi || "no UPI ID"} · {p.phone || "no number"}
              </div>
            </div>
            {family.length > 0 && (
              <span className="family-btns">
                <button onClick={() => edit(p)}>Edit</button>
                <button onClick={() => remove(p.id)}>Remove</button>
              </span>
            )}
          </li>
        ))}
      </ul>

      <form className="family-form" onSubmit={save}>
        <h3>{editing ? "Edit person" : "Add person"}</h3>
        {canPick && (
          <button type="button" onClick={pick}>
            Pick from phone contacts
          </button>
        )}
        <input placeholder="Name (e.g. Jasna)" value={form.name} onChange={set("name")} />
        <input placeholder="Other names they are called (e.g. Chechi, Molu)" value={form.aliases} onChange={set("aliases")} />
        <input placeholder="UPI ID (e.g. jasna@okaxis)" value={form.upi} onChange={set("upi")} autoCapitalize="off" />
        <input placeholder="WhatsApp number (10 digits)" value={form.phone} onChange={set("phone")} inputMode="tel" />
        {error && <p className="family-error">{error}</p>}
        <button type="submit" className="family-save">
          {editing ? "Save changes" : "Add to family"}
        </button>
      </form>
    </div>
  );
}
