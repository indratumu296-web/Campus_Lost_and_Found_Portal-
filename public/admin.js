(() => {
  const token = localStorage.getItem("foundry_token");
  const $ = selector => document.querySelector(selector);
  const esc = value => String(value ?? "").replace(/[&<>"']/g, ch => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[ch]);

  const message = text => { $("#message").textContent = text; };

  async function api(path, options = {}) {
    const response = await fetch(`/api${path}`, {
      ...options,
      headers: {
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        Authorization: `Bearer ${token}`,
        ...(options.headers || {})
      }
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || data.message || `Request failed (${response.status})`);
    return data;
  }

  function table(headers, rows) {
    if (!rows.length) return '<div class="admin-empty">No records found.</div>';
    return `<table class="admin-table"><thead><tr>${headers.map(h => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table>`;
  }

  async function loadStats() {
    const s = await api("/admin/stats");
    const cards = [
      ["Registered users", s.users], ["Total reports", s.items],
      ["Lost items", s.lost], ["Found items", s.found],
      ["Open reports", s.open], ["Resolved", s.resolved],
      ["Total claims", s.claims], ["Pending claims", s.pending]
    ];
    $("#stats").innerHTML = cards.map(([label, value]) =>
      `<article class="admin-stat"><span>${label}</span><strong>${value}</strong></article>`
    ).join("");
  }

  async function loadItems() {
    const { items } = await api("/admin/items");
    $("#itemsTable").innerHTML = table(
      ["Item", "Type", "Category", "Reported by", "Status", "Actions"],
      items.map(item => `
        <tr>
          <td><strong>${esc(item.name)}</strong><br><small>${esc(item.location)}</small></td>
          <td><span class="pill">${esc(item.type)}</span></td>
          <td>${esc(item.category)}</td>
          <td>${esc(item.owner?.name || "Unknown")}</td>
          <td>
            <select data-status="${item._id}" aria-label="Item status">
              ${["open", "claimed", "resolved"].map(status =>
                `<option value="${status}" ${status === item.status ? "selected" : ""}>${status}</option>`
              ).join("")}
            </select>
          </td>
          <td>
            <button class="btn primary" data-edit="${item._id}">Edit</button>
            <button class="btn outline" data-save="${item._id}">Update status</button>
            <button class="btn ghost" data-remove="${item._id}">Delete</button>
          </td>
        </tr>`)
    );
  }

  async function loadClaims() {
    const { claims } = await api("/admin/claims");
    $("#claimsTable").innerHTML = table(
      ["Item", "Claimant", "Message", "Status", "Action"],
      claims.map(claim => `
        <tr>
          <td>${esc(claim.item?.name || "Deleted item")}</td>
          <td>${esc(claim.claimant?.name || "Unknown")}<br><small>${esc(claim.claimant?.email || "")}</small></td>
          <td>${esc(claim.message)}</td>
          <td><span class="pill">${esc(claim.status)}</span></td>
          <td>${claim.status === "pending" ? `
            <button class="btn primary" data-claim="${claim._id}" data-decision="approved">Approve</button>
            <button class="btn outline" data-claim="${claim._id}" data-decision="rejected">Reject</button>
          ` : "Reviewed"}</td>
        </tr>`)
    );
  }

  async function loadUsers() {
    const { users } = await api("/admin/users");
    $("#usersTable").innerHTML = table(
      ["Name", "Email", "Role", "Joined"],
      users.map(user => `
        <tr><td><strong>${esc(user.name)}</strong></td><td>${esc(user.email)}</td>
        <td><span class="pill">${esc(user.role)}</span></td>
        <td>${user.createdAt ? new Date(user.createdAt).toLocaleDateString() : "—"}</td></tr>`)
    );
  }

  async function refreshAll() {
    message("Refreshing dashboard...");
    try {
      await Promise.all([loadStats(), loadItems(), loadClaims(), loadUsers()]);
      message("Dashboard data updated.");
    } catch (error) {
      message(error.message);
    }
  }

  function openEditDialog(id) {
    api(`/admin/items`).then(({ items }) => {
      const item = items.find(record => record._id === id);
      if (!item) throw new Error("Item not found. Refresh the dashboard.");
      $("#editItemId").value = item._id;
      $("#editName").value = item.name || "";
      $("#editCategory").value = item.category || "Other";
      $("#editDescription").value = item.description || "";
      $("#editLocation").value = item.location || "";
      $("#editDate").value = item.date ? new Date(item.date).toISOString().slice(0, 10) : "";
      $("#editType").value = item.type || "lost";
      $("#editStatus").value = item.status || "open";
      $("#editItemError").textContent = "";
      $("#editItemDialog").showModal();
    }).catch(error => message(error.message));
  }

  async function saveItemEdit(event) {
    event.preventDefault();
    const id = $("#editItemId").value;
    const payload = {
      name: $("#editName").value.trim(),
      category: $("#editCategory").value,
      description: $("#editDescription").value.trim(),
      location: $("#editLocation").value.trim(),
      date: $("#editDate").value,
      type: $("#editType").value,
      status: $("#editStatus").value
    };

    try {
      // Existing /api/items/:id endpoint allows admins to edit item details.
      await api(`/items/${id}`, {
        method: "PATCH",
        body: JSON.stringify(payload)
      });
      $("#editItemDialog").close();
      message("Item details updated successfully.");
      await Promise.all([loadStats(), loadItems()]);
    } catch (error) {
      $("#editItemError").textContent = error.message;
    }
  }

  async function init() {
    if (!token) {
      location.replace("/");
      return;
    }
    try {
      const { user } = await api("/auth/me");
      if (user.role !== "admin") {
        message("Admin access only. Sign in with an administrator account.");
        setTimeout(() => location.replace("/"), 1500);
        return;
      }
      $("#adminName").textContent = `Hi, ${user.name}`;
      await refreshAll();
    } catch (error) {
      message(error.message);
      if (/login|required|session|token|expired/i.test(error.message)) {
        localStorage.removeItem("foundry_token");
        setTimeout(() => location.replace("/"), 1200);
      }
    }
  }

  document.querySelectorAll("[data-tab]").forEach(button => button.addEventListener("click", () => {
    document.querySelectorAll("[data-tab]").forEach(tab => tab.classList.toggle("active", tab === button));
    ["items", "claims", "users"].forEach(name =>
      $(`#${name}Panel`).classList.toggle("hidden", name !== button.dataset.tab)
    );
  }));

  $("#refreshBtn").addEventListener("click", refreshAll);
  $("#logoutBtn").addEventListener("click", () => {
    localStorage.removeItem("foundry_token");
    location.replace("/");
  });
  $("#closeEditDialog").addEventListener("click", () => $("#editItemDialog").close());
  $("#editItemForm").addEventListener("submit", saveItemEdit);

  $("#itemsTable").addEventListener("click", async event => {
    const edit = event.target.closest("[data-edit]");
    const save = event.target.closest("[data-save]");
    const remove = event.target.closest("[data-remove]");

    if (edit) {
      openEditDialog(edit.dataset.edit);
      return;
    }

    try {
      if (save) {
        const id = save.dataset.save;
        const status = document.querySelector(`[data-status="${id}"]`).value;
        await api(`/admin/items/${id}`, {
          method: "PATCH",
          body: JSON.stringify({ status })
        });
        message("Item status updated.");
        await Promise.all([loadStats(), loadItems()]);
      }
      if (remove) {
        if (!confirm("Delete this item and its related claims?")) return;
        await api(`/admin/items/${remove.dataset.remove}`, { method: "DELETE" });
        message("Item and related claims deleted.");
        await Promise.all([loadStats(), loadItems(), loadClaims()]);
      }
    } catch (error) {
      message(error.message);
    }
  });

  $("#claimsTable").addEventListener("click", async event => {
    const button = event.target.closest("[data-claim]");
    if (!button) return;
    const status = button.dataset.decision;
    if (!confirm(`${status === "approved" ? "Approve" : "Reject"} this claim?`)) return;
    try {
      await api(`/admin/claims/${button.dataset.claim}`, {
        method: "PATCH",
        body: JSON.stringify({ status })
      });
      message(`Claim ${status}.`);
      await Promise.all([loadStats(), loadClaims(), loadItems()]);
    } catch (error) {
      message(error.message);
    }
  });

  init();
})();
