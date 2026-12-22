
const API = "/api/admin";

const loginScreen = document.getElementById("loginScreen");
const dashboard = document.getElementById("dashboard");
const loginForm = document.getElementById("loginForm");
const loginMessage = document.getElementById("loginMessage");

let adminToken = sessionStorage.getItem("olatubAdminToken") || "";
let products = [];
let orders = [];

const money = amount =>
  "₦" + Number(amount || 0).toLocaleString("en-NG");

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

async function apiRequest(endpoint, options = {}) {
  const response = await fetch(`${API}${endpoint}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${adminToken}`,
      ...(options.headers || {})
    }
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    if (response.status === 401) {
      logout();
    }
    throw new Error(data.message || "Something went wrong.");
  }

  return data;
}

// ------------------------------
// LOGIN
// ------------------------------

loginForm.addEventListener("submit", async event => {
  event.preventDefault();

  const password = document.getElementById("adminPassword").value;
  loginMessage.textContent = "Checking password...";

  try {
    const response = await fetch(`${API}/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password })
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || "Login failed.");
    }

    adminToken = data.token;
    sessionStorage.setItem("olatubAdminToken", adminToken);

    loginScreen.classList.add("hidden");
    dashboard.classList.remove("hidden");

    await loadDashboard();
  } catch (error) {
    loginMessage.textContent = error.message;
  }
});

function logout() {
  adminToken = "";
  sessionStorage.removeItem("olatubAdminToken");
  dashboard.classList.add("hidden");
  loginScreen.classList.remove("hidden");
  loginForm.reset();
}

// ------------------------------
// NAVIGATION
// ------------------------------

const sections = {
  overview: document.getElementById("overviewSection"),
  products: document.getElementById("productsSection"),
  orders: document.getElementById("ordersSection")
};

const titles = {
  overview: "Dashboard Overview",
  products: "Manage Products",
  orders: "Customer Orders"
};

document.querySelectorAll(".nav-button").forEach(button => {
  button.addEventListener("click", async () => {
    const selected = button.dataset.section;

    document.querySelectorAll(".nav-button").forEach(item =>
      item.classList.remove("active")
    );

    button.classList.add("active");

    Object.entries(sections).forEach(([name, section]) => {
      section.classList.toggle("hidden", name !== selected);
    });

    document.getElementById("pageTitle").textContent = titles[selected];

    try {
      if (selected === "overview") await loadDashboard();
      if (selected === "products") await loadProducts();
      if (selected === "orders") await loadOrders();
    } catch (error) {
      showPageMessage(error.message);
    }
  });
});

document.getElementById("logoutButton").addEventListener("click", logout);

function showPageMessage(message) {
  document.getElementById("pageMessage").textContent = message;
}

// ------------------------------
// LOAD DASHBOARD
// ------------------------------

async function loadDashboard() {
  const [productData, orderData] = await Promise.all([
    apiRequest("/products"),
    apiRequest("/orders")
  ]);

  products = productData;
  orders = orderData;

  document.getElementById("totalProducts").textContent = products.length;
  document.getElementById("totalOrders").textContent = orders.length;

  document.getElementById("pendingOrders").textContent =
    orders.filter(order => order.status === "Pending").length;

  const sales = orders
    .filter(order => order.status !== "Cancelled")
    .reduce((sum, order) => sum + Number(order.total || 0), 0);

  document.getElementById("totalSales").textContent = money(sales);

  const recent = orders.slice(0, 5);

  document.getElementById("recentOrders").innerHTML = recent.length
    ? recent.map(order => `
        <tr>
          <td>${escapeHTML(order.orderId)}</td>
          <td>${escapeHTML(order.customer?.name)}</td>
          <td>${money(order.total)}</td>
          <td>${escapeHTML(order.status)}</td>
        </tr>
      `).join("")
    : `<tr><td colspan="4">No orders yet.</td></tr>`;
}

// ------------------------------
// PRODUCTS
// ------------------------------

const productForm = document.getElementById("productForm");
const productMessage = document.getElementById("productMessage");

document.getElementById("showProductForm").addEventListener("click", () => {
  resetProductForm();
  productForm.classList.remove("hidden");
  productForm.scrollIntoView({ behavior: "smooth" });
});

document.getElementById("cancelProductForm").addEventListener("click", () => {
  productForm.classList.add("hidden");
  resetProductForm();
});

function resetProductForm() {
  productForm.reset();
  document.getElementById("productId").value = "";
  document.getElementById("formTitle").textContent = "Add New Product";
  document.getElementById("saveProductButton").textContent = "Save Product";
  productMessage.textContent = "";
}

async function loadProducts() {
  products = await apiRequest("/products");
  renderProducts();
}

function renderProducts() {
  const table = document.getElementById("productsTable");

  if (!products.length) {
    table.innerHTML = `<tr><td colspan="6">No products found.</td></tr>`;
    return;
  }

  table.innerHTML = products.map(product => `
    <tr>
      <td>
        <img src="${escapeHTML(product.image)}"
             alt="${escapeHTML(product.name)}"
             onerror="this.style.display='none'">
      </td>
      <td>${escapeHTML(product.name)}</td>
      <td>${escapeHTML(product.category)}</td>
      <td>${money(product.price)}</td>
      <td>${escapeHTML(product.stock)}</td>
      <td>
        <button class="edit-button" data-edit="${escapeHTML(product.id)}">
          Edit
        </button>
        <button class="delete-button" data-delete="${escapeHTML(product.id)}">
          Delete
        </button>
      </td>
    </tr>
  `).join("");

  table.querySelectorAll("[data-edit]").forEach(button => {
    button.addEventListener("click", () => {
      editProduct(button.dataset.edit);
    });
  });

  table.querySelectorAll("[data-delete]").forEach(button => {
    button.addEventListener("click", () => {
      deleteProduct(button.dataset.delete);
    });
  });
}

function editProduct(id) {
  const product = products.find(item => item.id === id);
  if (!product) return;

  document.getElementById("productId").value = product.id;
  document.getElementById("productName").value = product.name;
  document.getElementById("productCategory").value = product.category;
  document.getElementById("productPrice").value = product.price;
  document.getElementById("productOldPrice").value = product.oldPrice ?? "";
  document.getElementById("productColor").value = product.color;
  document.getElementById("productSizes").value = product.sizes.join(", ");
  document.getElementById("productImage").value = product.image;
  document.getElementById("productStock").value = product.stock;
  document.getElementById("productDescription").value = product.description || "";
  document.getElementById("productFeatured").checked = Boolean(product.featured);

  document.getElementById("formTitle").textContent = "Edit Product";
  document.getElementById("saveProductButton").textContent = "Update Product";

  productForm.classList.remove("hidden");
  productForm.scrollIntoView({ behavior: "smooth" });
}

productForm.addEventListener("submit", async event => {
  event.preventDefault();

  const id = document.getElementById("productId").value;

  const product = {
    name: document.getElementById("productName").value.trim(),
    category: document.getElementById("productCategory").value.trim(),
    price: Number(document.getElementById("productPrice").value),
    oldPrice: Number(document.getElementById("productOldPrice").value || 0),
    color: document.getElementById("productColor").value.trim(),
    sizes: document.getElementById("productSizes").value
      .split(",")
      .map(size => size.trim())
      .filter(Boolean),
    image: document.getElementById("productImage").value.trim(),
    stock: Number(document.getElementById("productStock").value),
    description: document.getElementById("productDescription").value.trim(),
    featured: document.getElementById("productFeatured").checked
  };

  try {
    productMessage.textContent = "Saving product...";

    if (id) {
      await apiRequest(`/products/${encodeURIComponent(id)}`, {
        method: "PUT",
        body: JSON.stringify(product)
      });
    } else {
      await apiRequest("/products", {
        method: "POST",
        body: JSON.stringify(product)
      });
    }

    productMessage.textContent = "Product saved successfully.";
    await loadProducts();
    await loadDashboard();

    productForm.reset();
    productForm.classList.add("hidden");
    resetProductForm();
  } catch (error) {
    productMessage.textContent = error.message;
  }
});

async function deleteProduct(id) {
  const confirmed = confirm("Are you sure you want to delete this product?");

  if (!confirmed) return;

  try {
    await apiRequest(`/products/${encodeURIComponent(id)}`, {
      method: "DELETE"
    });

    await loadProducts();
    await loadDashboard();
    showPageMessage("Product deleted successfully.");
  } catch (error) {
    showPageMessage(error.message);
  }
}

// ------------------------------
// ORDERS
// ------------------------------

async function loadOrders() {
  orders = await apiRequest("/orders");
  renderOrders();
}

function renderOrders() {
  const table = document.getElementById("ordersTable");

  if (!orders.length) {
    table.innerHTML = `<tr><td colspan="8">No orders received yet.</td></tr>`;
    return;
  }

  const statuses = [
    "Pending",
    "Processing",
    "Shipped",
    "Delivered",
    "Cancelled"
  ];

  table.innerHTML = orders.map(order => {
    const itemSummary = (order.items || [])
      .map(item => `${escapeHTML(item.name)} (${escapeHTML(item.size)}) × ${escapeHTML(item.quantity)}`)
      .join("<br>");

    return `
      <tr>
        <td>${escapeHTML(order.orderId)}</td>
        <td>${escapeHTML(order.customer?.name)}</td>
        <td>${escapeHTML(order.customer?.phone)}</td>
        <td>${itemSummary}</td>
        <td>${money(order.total)}</td>
        <td>${escapeHTML(order.paymentMethod)}</td>
        <td>
          <select class="status-select" data-status="${escapeHTML(order.orderId)}">
            ${statuses.map(status => `
              <option value="${status}" ${order.status === status ? "selected" : ""}>
                ${status}
              </option>
            `).join("")}
          </select>
        </td>
        <td>
          <button class="primary-button" data-update="${escapeHTML(order.orderId)}">
            Update
          </button>
        </td>
      </tr>
    `;
  }).join("");

  table.querySelectorAll("[data-update]").forEach(button => {
    button.addEventListener("click", async () => {
      const id = button.dataset.update;
      const select = table.querySelector(`[data-status="${CSS.escape(id)}"]`);

      try {
        await apiRequest(`/orders/${encodeURIComponent(id)}/status`, {
          method: "PATCH",
          body: JSON.stringify({ status: select.value })
        });

        await loadOrders();
        await loadDashboard();
        showPageMessage("Order status updated successfully.");
      } catch (error) {
        showPageMessage(error.message);
      }
    });
  });
}

// ------------------------------
// STARTUP
// ------------------------------

async function startAdmin() {
  if (!adminToken) return;

  try {
    // Check whether the saved token is still valid.
    await apiRequest("/products");

    loginScreen.classList.add("hidden");
    dashboard.classList.remove("hidden");

    await loadDashboard();
  } catch {
    logout();
  }
}

startAdmin();
