// API Client wrapper for DocEntry Flask backend endpoints

async function handleResponse(res) {
  const data = await res.json().catch(() => ({ success: false, message: 'Server communication error' }));
  if (!res.ok && data.success !== false) {
    data.success = false;
    data.message = data.message || `HTTP Error ${res.status}`;
  }
  return data;
}

export const api = {
  // Admin Auth
  adminLogin: async (username, password) => {
    const res = await fetch('/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
    return handleResponse(res);
  },

  // Patient Auth
  patientLogin: async (patient_id, password) => {
    const res = await fetch('/patient/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ patient_id, password })
    });
    return handleResponse(res);
  },

  patientSignup: async (patient_id, phone, password) => {
    const res = await fetch('/patient/signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ patient_id, phone, password })
    });
    return handleResponse(res);
  },

  logout: async () => {
    window.location.href = '/logout';
  },

  // Admin Dashboard Services
  getDashboardStats: async () => {
    const res = await fetch('/dashboard_stats');
    return handleResponse(res);
  },

  getAppointments: async () => {
    const res = await fetch('/get_appointments');
    return handleResponse(res);
  },

  deleteAppointment: async (id) => {
    const res = await fetch(`/delete_appointment/${id}`, { method: 'DELETE' });
    return handleResponse(res);
  },

  bookAppointment: async (payload) => {
    const res = await fetch('/book_appointment', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    return handleResponse(res);
  },

  searchPatient: async (query) => {
    const res = await fetch(`/search_patient?query=${encodeURIComponent(query)}`);
    return handleResponse(res);
  },

  addPatient: async (payload) => {
    const res = await fetch('/add_patient', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    return handleResponse(res);
  },

  deletePatient: async (pid) => {
    const res = await fetch(`/delete_patient/${pid}`, { method: 'DELETE' });
    return handleResponse(res);
  },

  getAllPatients: async () => {
    const res = await fetch('/get_all_patients');
    return handleResponse(res);
  },

  getVisits: async (pid) => {
    const res = await fetch(`/get_visits/${pid}`);
    return handleResponse(res);
  },

  addVisit: async (payload) => {
    const res = await fetch('/add_visit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    return handleResponse(res);
  },

  getChatThreads: async () => {
    const res = await fetch('/admin/get_chat_threads');
    return handleResponse(res);
  },

  getAdminMessages: async (pid) => {
    const res = await fetch(`/admin/get_messages/${pid}`);
    return handleResponse(res);
  },

  sendAdminMessage: async (patient_id, content) => {
    const res = await fetch('/admin/send_message', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ patient_id, content })
    });
    return handleResponse(res);
  },

  // Patient Dashboard Services
  getPatientData: async () => {
    const res = await fetch('/patient/get_data');
    return handleResponse(res);
  },

  patientBookAppointment: async (payload) => {
    const res = await fetch('/patient/book_appointment', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    return handleResponse(res);
  },

  patientSendMessage: async (content) => {
    const res = await fetch('/patient/send_message', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content })
    });
    return handleResponse(res);
  }
};
