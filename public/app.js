const el = (id) => document.getElementById(id);

const authView = el('auth-view');
const notesView = el('notes-view');
const message = el('message');
const noteList = el('note-list');
const noteDetail = el('note-detail');
const detailSection = el('detail-section');
const editForm = el('edit-form');

// Access token živi samo u memoriji stranice: nije u localStorage-u, a pretraživač ga nikad ne prilaže sam uz zahteve
let accessToken = null;
let currentNoteId = null;

function showMessage(text, isError = true) {
  message.textContent = text;
  message.className = isError ? 'error' : 'ok';
  message.hidden = text === '';
}

async function errorText(res) {
  const data = await res.json().catch(() => ({}));
  if (Array.isArray(data.errors)) {
    return data.errors.map((e) => `${e.field}: ${e.message}`).join(' | ');
  }
  if (typeof data.error === 'string') {
    return data.error;
  }
  return `Greška (${res.status})`;
}

async function refreshSession() {
  const res = await fetch('/api/auth/refresh', { method: 'POST', credentials: 'same-origin' });
  if (!res.ok) {
    accessToken = null;
    return false;
  }
  accessToken = (await res.json()).accessToken;
  return true;
}

// Izmena i brisanje idu isključivo preko Authorization zaglavlja; kolačić se ovde ne šalje
// (Path=/api/auth), pa pretraživač ne može da ih pokrene sam iz tuđe stranice i CSRF token nije potreban
async function api(path, { method = 'GET', body } = {}) {
  const send = () => {
    const headers = {};
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    if (accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    }
    return fetch(path, {
      method,
      headers,
      credentials: 'same-origin',
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  };

  let res = await send();
  if (res.status === 401 && accessToken) {
    if (await refreshSession()) {
      res = await send();
    } else {
      showAuth();
      showMessage('Sesija je istekla, prijavite se ponovo.');
    }
  }
  return res;
}

function showAuth() {
  accessToken = null;
  currentNoteId = null;
  notesView.hidden = true;
  authView.hidden = false;
}

async function showNotes() {
  authView.hidden = true;
  notesView.hidden = false;
  detailSection.hidden = true;
  editForm.hidden = true;

  const me = await api('/api/auth/me');
  if (!me.ok) {
    return;
  }
  el('user-email').textContent = (await me.json()).email;
  await loadList();
}

async function loadList() {
  const res = await api('/api/notes/html');
  if (!res.ok) {
    showMessage(await errorText(res));
    return;
  }
  // Server šalje HTML u kome je svaki naslov već enkodiran (escapeHtml), zato je innerHTML ovde bezbedan
  noteList.innerHTML = await res.text();
}

async function openNote(id) {
  const res = await api(`/api/notes/${encodeURIComponent(id)}/html`);
  if (!res.ok) {
    showMessage(await errorText(res));
    return;
  }
  currentNoteId = id;
  // Isto kao iznad: HTML je enkodiran na serveru
  noteDetail.innerHTML = await res.text();
  editForm.hidden = true;
  detailSection.hidden = false;
}

async function startEdit(id) {
  const res = await api(`/api/notes/${encodeURIComponent(id)}`);
  if (!res.ok) {
    showMessage(await errorText(res));
    return;
  }
  const note = await res.json();
  // Vrednosti polja se postavljaju preko .value (ne kao HTML), pa tu nema mogućnosti za XSS
  editForm.elements.title.value = note.title;
  editForm.elements.body.value = note.body;
  editForm.hidden = false;
}

async function removeNote(id) {
  if (!window.confirm('Da li sigurno želite da obrišete belešku?')) {
    return;
  }
  const res = await api(`/api/notes/${encodeURIComponent(id)}`, { method: 'DELETE' });
  if (!res.ok) {
    showMessage(await errorText(res));
    return;
  }
  detailSection.hidden = true;
  noteDetail.innerHTML = '';
  currentNoteId = null;
  showMessage('Beleška je obrisana.', false);
  await loadList();
}

el('login-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const res = await api('/api/auth/login', {
    method: 'POST',
    body: Object.fromEntries(new FormData(form)),
  });
  form.elements.password.value = '';
  if (!res.ok) {
    showMessage(await errorText(res));
    return;
  }
  accessToken = (await res.json()).accessToken;
  form.reset();
  showMessage('', false);
  await showNotes();
});

el('register-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const res = await api('/api/auth/register', {
    method: 'POST',
    body: Object.fromEntries(new FormData(form)),
  });
  if (!res.ok) {
    showMessage(await errorText(res));
    return;
  }
  form.reset();
  showMessage('Nalog je napravljen. Sada se prijavite.', false);
});

el('logout-button').addEventListener('click', async () => {
  await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' });
  showAuth();
  showMessage('Odjavljeni ste.', false);
});

el('note-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const res = await api('/api/notes', {
    method: 'POST',
    body: Object.fromEntries(new FormData(form)),
  });
  if (!res.ok) {
    showMessage(await errorText(res));
    return;
  }
  form.reset();
  showMessage('Beleška je sačuvana.', false);
  await loadList();
});

editForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const res = await api(`/api/notes/${encodeURIComponent(currentNoteId)}`, {
    method: 'PUT',
    body: Object.fromEntries(new FormData(editForm)),
  });
  if (!res.ok) {
    showMessage(await errorText(res));
    return;
  }
  showMessage('Beleška je izmenjena.', false);
  await Promise.all([loadList(), openNote(currentNoteId)]);
});

el('cancel-edit').addEventListener('click', () => {
  editForm.hidden = true;
});

noteList.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-id]');
  if (button) {
    openNote(button.dataset.id);
  }
});

noteDetail.addEventListener('click', async (event) => {
  const button = event.target.closest('button[data-action]');
  if (!button) {
    return;
  }
  if (button.dataset.action === 'edit') {
    await startEdit(button.dataset.id);
  } else if (button.dataset.action === 'delete') {
    await removeNote(button.dataset.id);
  }
});

if (await refreshSession()) {
  await showNotes();
} else {
  showAuth();
}