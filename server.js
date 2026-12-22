import express from "express";
import dotenv from "dotenv";
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PUBLIC_DIR = path.join(__dirname, "public");
const DATA_DIR = path.join(__dirname, "data");
const PRODUCTS_FILE = path.join(DATA_DIR, "products.json");
const ORDERS_FILE = path.join(DATA_DIR, "orders.json");

app.use(express.json({ limit: "20kb" }));
app.use(express.static(PUBLIC_DIR));

const PAYSTACK_SECRET_KEY = process.env.PAYSTACK_SECRET_KEY;
const APP_URL = (process.env.APP_URL || `http://localhost:${PORT}`)
    .replace(/\/$/, "");

async function readJSON(file) {
    try {
        return JSON.parse(await fs.readFile(file, "utf8"));
    } catch (error) {
        if (error.code === "ENOENT") return [];
        throw error;
    }
}

async function writeJSON(file, data) {
    await fs.mkdir(DATA_DIR, { recursive: true });

    const temporaryFile = `${file}.tmp`;

    await fs.writeFile(
        temporaryFile,
        JSON.stringify(data, null, 2)
    );

    await fs.rename(temporaryFile, file);
}

function requireAdmin(req, res, next) {
    const adminToken = process.env.ADMIN_TOKEN;

    if (!adminToken) {
        return res.status(500).json({
            message: "Admin token is not configured."
        });
    }

    const suppliedToken = req.headers.authorization
        ?.replace(/^Bearer\s+/i, "");

    if (suppliedToken !== adminToken) {
        return res.status(401).json({
            message: "Unauthorized. Please log in."
        });
    }

    next();
}

// ======================================
// PRODUCT CLEANING
// ======================================

function cleanProduct(body, existing = {}) {
    const name = String(body.name ?? existing.name ?? "").trim();
    const category = String(body.category ?? existing.category ?? "").trim();
    const color = String(body.color ?? existing.color ?? "").trim();
    const image = String(body.image ?? existing.image ?? "").trim();
    const description = String(body.description ?? existing.description ?? "").trim();

    const price = Number(body.price ?? existing.price);
    const oldPrice = Number(body.oldPrice ?? existing.oldPrice ?? price);
    const stock = Number(body.stock ?? existing.stock ?? 0);

    const sizes = Array.isArray(body.sizes)
        ? body.sizes
        : String(body.sizes ?? existing.sizes?.join(",") ?? "")
            .split(",")
            .map(size => size.trim())
            .filter(Boolean);

    if (!name || !category || !color || !image) {
        throw new Error("Name, category, color and image are required.");
    }

    if (!Number.isFinite(price) || price < 0) {
        throw new Error("Enter a valid product price.");
    }

    if (!Number.isFinite(oldPrice) || oldPrice < 0) {
        throw new Error("Enter a valid old price.");
    }

    if (!Number.isInteger(stock) || stock < 0) {
        throw new Error("Stock must be a whole number.");
    }

    if (!sizes.length) {
        throw new Error("Enter at least one size.");
    }

    return {
        ...existing,
        name,
        category,
        price,
        oldPrice,
        color,
        sizes,
        image,
        description,
        stock,
        featured: body.featured === undefined
            ? Boolean(existing.featured)
            : body.featured === true || body.featured === "true"
    };
}

// ======================================
// BUILD ORDER FROM DATABASE PRICES
// ======================================

async function buildOrder(customer, items) {
    if (
        !customer?.name ||
        !customer?.email ||
        !customer?.phone ||
        !customer?.address
    ) {
        throw new Error("Please complete your customer details.");
    }

    if (!Array.isArray(items) || items.length === 0) {
        throw new Error("Your cart is empty.");
    }

    const products = await readJSON(PRODUCTS_FILE);

    let total = 0;
    const orderItems = [];

    for (const item of items) {
        const product = products.find(p => p.id === item.id);
        const quantity = Number(item.quantity);

        if (!product) {
            throw new Error("A product in your cart was not found.");
        }

        if (!Number.isInteger(quantity) || quantity < 1) {
            throw new Error("Invalid product quantity.");
        }

        if (!product.sizes?.includes(item.size)) {
            throw new Error(`Invalid size for ${product.name}.`);
        }

        if (product.stock < quantity) {
            throw new Error(`${product.name} does not have enough stock.`);
        }

        total += product.price * quantity;

        orderItems.push({
            id: product.id,
            name: product.name,
            price: product.price,
            size: item.size,
            quantity
        });
    }

    return {
        products,
        orderItems,
        total
    };
}

// ======================================
// REDUCE STOCK AFTER CONFIRMED PAYMENT
// ======================================

async function reduceStock(order) {
    const products = await readJSON(PRODUCTS_FILE);

    // Check every item before changing any stock.
    for (const item of order.items) {
        const product = products.find(p => p.id === item.id);

        if (!product || product.stock < item.quantity) {
            throw new Error("Insufficient stock to complete this order.");
        }
    }

    for (const item of order.items) {
        const product = products.find(p => p.id === item.id);
        product.stock -= item.quantity;
    }

    await writeJSON(PRODUCTS_FILE, products);
}

// ======================================
// PAYSTACK API REQUEST
// ======================================

async function paystackRequest(endpoint, options = {}) {
    if (!PAYSTACK_SECRET_KEY) {
        throw new Error("Paystack secret key is not configured.");
    }

    const response = await fetch(
        `https://api.paystack.co${endpoint}`,
        {
            ...options,
            headers: {
                Authorization: `Bearer ${PAYSTACK_SECRET_KEY}`,
                "Content-Type": "application/json",
                ...options.headers
            }
        }
    );

    const result = await response.json();

    if (!response.ok || !result.status) {
        throw new Error(
            result.message || "Paystack request failed."
        );
    }

    return result;
}

// ======================================
// CUSTOMER PRODUCTS
// ======================================

app.get("/api/products", async (req, res) => {
    try {
        res.json(await readJSON(PRODUCTS_FILE));
    } catch {
        res.status(500).json({
            message: "Could not load products."
        });
    }
});

app.get("/api/products/:id", async (req, res) => {
    try {
        const products = await readJSON(PRODUCTS_FILE);
        const product = products.find(p => p.id === req.params.id);

        if (!product) {
            return res.status(404).json({
                message: "Product not found."
            });
        }

        res.json(product);
    } catch {
        res.status(500).json({
            message: "Could not load product."
        });
    }
});

// ======================================
// NORMAL ORDER: DELIVERY OR BANK TRANSFER
// ======================================

app.post("/api/orders", async (req, res) => {
    try {
        const { customer, items, paymentMethod } = req.body;

        if (!["Pay on Delivery", "Bank Transfer"].includes(paymentMethod)) {
            return res.status(400).json({
                message: "Invalid payment method."
            });
        }

        const { products, orderItems, total } =
            await buildOrder(customer, items);

        const orders = await readJSON(ORDERS_FILE);

        const order = {
            orderId: `OLATUB-${crypto.randomBytes(4).toString("hex").toUpperCase()}`,
            customer: {
                name: String(customer.name).trim(),
                email: String(customer.email).trim(),
                phone: String(customer.phone).trim(),
                address: String(customer.address).trim()
            },
            items: orderItems,
            total,
            paymentMethod,
            paymentStatus: "Unpaid",
            status: "Pending",
            createdAt: new Date().toISOString()
        };

        // Reserve stock for non-Paystack orders.
        for (const item of orderItems) {
            const product = products.find(p => p.id === item.id);
            product.stock -= item.quantity;
        }

        orders.unshift(order);

        await writeJSON(PRODUCTS_FILE, products);
        await writeJSON(ORDERS_FILE, orders);

        res.status(201).json({
            message: "Order placed successfully.",
            orderId: order.orderId,
            total
        });

    } catch (error) {
        res.status(400).json({
            message: error.message
        });
    }
});

// ======================================
// INITIALIZE PAYSTACK PAYMENT
// ======================================

app.post("/api/payments/initialize", async (req, res) => {
    try {
        const { customer, items } = req.body;

        const { orderItems, total } =
            await buildOrder(customer, items);

        const reference =
            `OLATUB-${crypto.randomBytes(12).toString("hex")}`;

        const orders = await readJSON(ORDERS_FILE);

        const order = {
            orderId: `OLATUB-${crypto.randomBytes(4).toString("hex").toUpperCase()}`,
            customer: {
                name: String(customer.name).trim(),
                email: String(customer.email).trim(),
                phone: String(customer.phone).trim(),
                address: String(customer.address).trim()
            },
            items: orderItems,
            total,
            paymentMethod: "Paystack",
            paymentReference: reference,
            paymentStatus: "Awaiting Payment",
            status: "Pending",
            createdAt: new Date().toISOString()
        };

        orders.unshift(order);
        await writeJSON(ORDERS_FILE, orders);

        const payment = await paystackRequest(
            "/transaction/initialize",
            {
                method: "POST",
                body: JSON.stringify({
                    email: order.customer.email,
                    amount: Math.round(total * 100),
                    currency: "NGN",
                    reference,
                    callback_url: `${APP_URL}/api/payments/callback`
                })
            }
        );

        res.json({
            message: "Payment initialized.",
            authorizationUrl: payment.data.authorization_url,
            reference,
            orderId: order.orderId
        });

    } catch (error) {
        console.error("Paystack initialization:", error);

        res.status(400).json({
            message: error.message || "Could not initialize payment."
        });
    }
});

// ======================================
// VERIFY PAYSTACK PAYMENT
// ======================================

app.get("/api/payments/verify/:reference", async (req, res) => {
    try {
        const reference = req.params.reference;

        const orders = await readJSON(ORDERS_FILE);

        const order = orders.find(
            item => item.paymentReference === reference
        );

        if (!order) {
            return res.status(404).json({
                message: "Order not found."
            });
        }

        if (order.paymentStatus === "Paid") {
            return res.json({
                message: "Payment already verified.",
                orderId: order.orderId,
                status: "success"
            });
        }

        const verification = await paystackRequest(
            `/transaction/verify/${encodeURIComponent(reference)}`
        );

        const transaction = verification.data;

        if (
            transaction.status !== "success" ||
            transaction.reference !== reference ||
            transaction.currency !== "NGN" ||
            Number(transaction.amount) !== Math.round(order.total * 100)
        ) {
            return res.status(400).json({
                message: "Payment could not be verified."
            });
        }

        // Deduct stock only after successful verification.
        await reduceStock(order);

        order.paymentStatus = "Paid";
        order.status = "Processing";
        order.paidAt = new Date().toISOString();

        await writeJSON(ORDERS_FILE, orders);

        res.json({
            message: "Payment successful.",
            orderId: order.orderId,
            status: "success"
        });

    } catch (error) {
        console.error("Payment verification:", error);

        res.status(500).json({
            message: error.message || "Payment verification failed."
        });
    }
});

// ======================================
// PAYSTACK CALLBACK
// ======================================

app.get("/api/payments/callback", async (req, res) => {
    const reference = req.query.reference;

    if (!reference) {
        return res.redirect("/?payment=failed");
    }

    try {
        const orders = await readJSON(ORDERS_FILE);

        const order = orders.find(
            item => item.paymentReference === reference
        );

        if (!order) {
            return res.redirect("/?payment=failed");
        }

        const verification = await paystackRequest(
            `/transaction/verify/${encodeURIComponent(reference)}`
        );

        const transaction = verification.data;

        if (
            transaction.status !== "success" ||
            transaction.reference !== reference ||
            transaction.currency !== "NGN" ||
            Number(transaction.amount) !== Math.round(order.total * 100)
        ) {
            return res.redirect("/?payment=failed");
        }

        if (order.paymentStatus !== "Paid") {
            await reduceStock(order);

            order.paymentStatus = "Paid";
            order.status = "Processing";
            order.paidAt = new Date().toISOString();

            await writeJSON(ORDERS_FILE, orders);
        }

        res.redirect(
            `/?payment=success&orderId=${encodeURIComponent(order.orderId)}`
        );

    } catch (error) {
        console.error("Paystack callback:", error);
        res.redirect("/?payment=failed");
    }
});

// ======================================
// ADMIN LOGIN
// ======================================

app.post("/api/admin/login", (req, res) => {
    const { password } = req.body;
    const adminToken = process.env.ADMIN_TOKEN;

    if (!adminToken) {
        return res.status(500).json({
            message: "Set ADMIN_TOKEN in your .env file."
        });
    }

    if (password !== adminToken) {
        return res.status(401).json({
            message: "Incorrect admin password."
        });
    }

    res.json({
        message: "Login successful.",
        token: adminToken
    });
});

// ======================================
// ADMIN DATA
// ======================================

app.get("/api/admin/orders", requireAdmin, async (req, res) => {
    try {
        res.json(await readJSON(ORDERS_FILE));
    } catch {
        res.status(500).json({
            message: "Could not load orders."
        });
    }
});

app.get("/api/admin/products", requireAdmin, async (req, res) => {
    try {
        res.json(await readJSON(PRODUCTS_FILE));
    } catch {
        res.status(500).json({
            message: "Could not load products."
        });
    }
});

// ======================================
// ADD PRODUCT
// ======================================

app.post("/api/admin/products", requireAdmin, async (req, res) => {
    try {
        const products = await readJSON(PRODUCTS_FILE);
        const product = cleanProduct(req.body);

        product.id = `olatub-${crypto.randomUUID().slice(0, 8)}`;

        products.unshift(product);
        await writeJSON(PRODUCTS_FILE, products);

        res.status(201).json({
            message: "Product added successfully.",
            product
        });
    } catch (error) {
        res.status(400).json({
            message: error.message
        });
    }
});

// ======================================
// EDIT PRODUCT
// ======================================

app.put("/api/admin/products/:id", requireAdmin, async (req, res) => {
    try {
        const products = await readJSON(PRODUCTS_FILE);

        const index = products.findIndex(
            item => item.id === req.params.id
        );

        if (index === -1) {
            return res.status(404).json({
                message: "Product not found."
            });
        }

        const updated = cleanProduct(req.body, products[index]);
        updated.id = products[index].id;

        products[index] = updated;

        await writeJSON(PRODUCTS_FILE, products);

        res.json({
            message: "Product updated successfully.",
            product: updated
        });
    } catch (error) {
        res.status(400).json({
            message: error.message
        });
    }
});

// ======================================
// DELETE PRODUCT
// ======================================

app.delete("/api/admin/products/:id", requireAdmin, async (req, res) => {
    try {
        const products = await readJSON(PRODUCTS_FILE);

        const updated = products.filter(
            item => item.id !== req.params.id
        );

        if (updated.length === products.length) {
            return res.status(404).json({
                message: "Product not found."
            });
        }

        await writeJSON(PRODUCTS_FILE, updated);

        res.json({
            message: "Product deleted successfully."
        });
    } catch {
        res.status(500).json({
            message: "Could not delete product."
        });
    }
});

// ======================================
// UPDATE ORDER STATUS
// ======================================

app.patch("/api/admin/orders/:id/status", requireAdmin, async (req, res) => {
    try {
        const allowedStatuses = [
            "Pending",
            "Processing",
            "Shipped",
            "Delivered",
            "Cancelled"
        ];

        const { status } = req.body;

        if (!allowedStatuses.includes(status)) {
            return res.status(400).json({
                message: "Invalid order status."
            });
        }

        const orders = await readJSON(ORDERS_FILE);

        const order = orders.find(
            item => item.orderId === req.params.id
        );

        if (!order) {
            return res.status(404).json({
                message: "Order not found."
            });
        }

        order.status = status;

        await writeJSON(ORDERS_FILE, orders);

        res.json({
            message: "Order status updated.",
            order
        });

    } catch {
        res.status(500).json({
            message: "Could not update order status."
        });
    }
});

// ======================================
// 404
// ======================================


app.get("/", (req, res) => {
    res.sendFile(path.join(PUBLIC_DIR, "index.html"));
});

app.use((req, res) => {
    res.status(404).json({
        message: "Route not found."
    });
});

// ======================================
// START SERVER
// ======================================

app.listen(PORT, "0.0.0.0", () => {
    console.log("--------------------------------");
    console.log("OLATUB ONLINE STORE");
    console.log(`Server running on port ${PORT}`);
    console.log("--------------------------------");
});