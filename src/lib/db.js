// src/lib/db.js

export const API = import.meta.env.VITE_API_URL || "http://localhost:5000";

// ---------- AUTH ----------

export const loginUser = async (username, password) => {
  const res = await fetch(`${API}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  if (!res.ok) { const t = await res.json(); throw new Error(t.error || "Login failed"); }
  return res.json();
};

// ---------- OPERATOR USERS ----------

export const getUsers = async () => { const r = await fetch(`${API}/users`); return r.json(); };

export const addUser = async (data) => {
  const r = await fetch(`${API}/users`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
  if (!r.ok) { const t = await r.json(); throw new Error(t.error || "Failed"); }
  return r.json();
};

export const updateUserApi = async (id, data) => {
  const r = await fetch(`${API}/users/${id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
  if (!r.ok) { const t = await r.json(); throw new Error(t.error || "Failed"); }
  return r.json();
};

export const deleteUserApi = async (id) => { await fetch(`${API}/users/${id}`, { method: "DELETE" }); };

// ---------- CLIENTS ----------

export const getClients = async () => {
  const res = await fetch(`${API}/clients`);
  return res.json();
};

export const addClient = async (data) => {
  const res = await fetch(`${API}/clients`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data)
  });
  return res.json();
};

export const updateClient = async (id, data) => {
  const res = await fetch(`${API}/clients/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error(`Server error ${res.status}`);
  return res.json();
};

export const deleteClient = async (id) => {
  await fetch(`${API}/clients/${id}`, {
    method: "DELETE"
  });
};

// ---------- GROUPS ----------

export const getGroups = async () => {
  const res = await fetch(`${API}/groups`);
  return res.json();
};

export const addGroup = async (group) => {
  const res = await fetch(`${API}/groups`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(group)
  });
  return res.json();
};

export const updateGroup = async (id, data) => {
  const res = await fetch(`${API}/groups/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  return res.json();
};

export const deleteGroup = async (id) => {
  await fetch(`${API}/groups/${id}`, {
    method: "DELETE"
  });
};

// members: [{ _id?, clientId, ticketNo }] — the group's full ticket list, in order
export const updateGroupMembers = async (id, members) => {
  const res = await fetch(`${API}/groups/${id}/members`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      members: members.map(({ _id, clientId, ticketNo }) => ({
        _id: String(_id || "").startsWith("legacy-") ? undefined : _id, // unsaved entries get a new id
        clientId,
        ticketNo,
      })),
      memberIds: members.map((m) => m.clientId), // understood by servers older than tickets
    })
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error || `Server error ${res.status}`);
  return body;
};

export const updateMemberTicket = async (groupId, memberId, ticketNo) => {
  const res = await fetch(`${API}/groups/${groupId}/members/${memberId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ticketNo })
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error || `Server error ${res.status}`);
  return body;
};

export const uploadGroupClientDocs = async (groupId, member, formData) => {
  formData.append("clientId", member.clientId);
  formData.append("memberId", member._id);
  const res = await fetch(`${API}/groups/${groupId}/client-documents`, { method: "POST", body: formData });
  if (!res.ok) { const t = await res.text(); let m; try { m = JSON.parse(t).error; } catch { /* not JSON */ } throw new Error(m || `Server ${res.status}: ${t}`); }
  return res.json();
};

// Document deletes must carry the super admin's username and password,
// which the server checks: auth = { username, password }.
const deleteDocument = async (url, auth) => {
  const res = await fetch(url, {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ adminUsername: auth?.username, adminPassword: auth?.password }),
  });
  const text = await res.text();
  let body = null;
  try { body = JSON.parse(text); } catch { /* not JSON */ }
  if (!res.ok) throw new Error(body?.error || `Server ${res.status}: ${text}`);
  return body;
};

export const deleteGroupClientDoc = (groupId, docId, auth) =>
  deleteDocument(`${API}/groups/${groupId}/client-documents/${docId}`, auth);

export const uploadGroupDocs = async (groupId, formData) => {
  const res = await fetch(`${API}/groups/${groupId}/documents`, { method: "POST", body: formData });
  if (!res.ok) { const t = await res.text(); let m; try { m = JSON.parse(t).error; } catch { /* not JSON */ } throw new Error(m || `Server ${res.status}: ${t}`); }
  return res.json();
};

export const deleteGroupDoc = (groupId, docId, auth) =>
  deleteDocument(`${API}/groups/${groupId}/documents/${docId}`, auth);

export const getPayments = async () => {
  const res = await fetch(`${API}/payments`);
  return res.json();
};

export const addPayment = async (data) => {
  const res = await fetch(`${API}/payments`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data)
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Server ${res.status}: ${text}`);
  }
  return res.json();
};

// Public receipt check used by the QR page. Returns the receipt details, or
// null when no receipt has this code. Waits up to 90 s for a sleeping server.
export const verifyReceipt = async (code) => {
  const res = await fetch(`${API}/verify/${encodeURIComponent(code)}`, {
    signal: AbortSignal.timeout(90000),
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Server ${res.status}`);
  return res.json();
};

export const updatePayment = async (id, data) => {
  const res = await fetch(`${API}/payments/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Server ${res.status}: ${text}`);
  }
  return res.json();
};

export const deletePayment = async (id) => {
  await fetch(`${API}/payments/${id}`, {
    method: "DELETE"
  });
};

// ---------- INSTALLMENTS ----------

export const getInstallments = async () => {
  const res = await fetch(`${API}/installments`);
  return res.json();
};

export const saveInstallment = async (data) => {
  const res = await fetch(`${API}/installments`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  return res.json();
};

export const deleteInstallment = async (id) => {
  await fetch(`${API}/installments/${id}`, { method: "DELETE" });
};

export const uploadInstallmentDocs = async (id, formData) => {
  const res = await fetch(`${API}/installments/${id}/documents`, {
    method: "POST",
    body: formData,
  });
  if (!res.ok) { const t = await res.text(); let m; try { m = JSON.parse(t).error; } catch { /* not JSON */ } throw new Error(m || `Server ${res.status}: ${t}`); }
  return res.json();
};

export const deleteInstallmentDoc = (id, docId, auth) =>
  deleteDocument(`${API}/installments/${id}/documents/${docId}`, auth);
