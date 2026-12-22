
// ======================================
// OLATUB ONLINE STORE
// VANILLA JAVASCRIPT
// ======================================

let products = [];

let cart = JSON.parse(
    localStorage.getItem("olatub-cart") || "[]"
);

let currentCategory = "All";

const productContainer =
    document.getElementById("product-container");

const cartCount =
    document.getElementById("cart-count");

const cartModal =
    document.getElementById("cart-modal");

// ======================================
// FORMAT NAIRA
// ======================================

function formatPrice(amount) {
    return new Intl.NumberFormat("en-NG", {
        style: "currency",
        currency: "NGN",
        maximumFractionDigits: 0
    }).format(amount);
}

// ======================================
// LOAD PRODUCTS FROM NODE SERVER
// ======================================

async function loadProducts() {
    try {
        const response = await fetch("/api/products");

        if (!response.ok) {
            throw new Error("Unable to load products.");
        }

        products = await response.json();

        displayProducts(products);

    } catch (error) {
        productContainer.textContent =
            "Unable to load products. Please refresh.";

        console.error(error);
    }
}

// ======================================
// DISPLAY PRODUCTS
// ======================================

function displayProducts(items) {
    productContainer.innerHTML = "";

    if (items.length === 0) {
        productContainer.textContent = "No joggers found.";
        return;
    }

    items.forEach(product => {
        const card = document.createElement("article");
        card.className = "product-card";

        const image = document.createElement("img");
        image.src = product.image;
        image.alt = product.name;
        image.loading = "lazy";

        const info = document.createElement("div");
        info.className = "product-info";

        const name = document.createElement("h3");
        name.textContent = product.name;

        const price = document.createElement("div");
        price.className = "product-price";
        price.textContent = formatPrice(product.price);

        if (product.oldPrice > product.price) {
            const oldPrice = document.createElement("span");
            oldPrice.className = "old-price";
            oldPrice.textContent = formatPrice(product.oldPrice);
            price.appendChild(oldPrice);
        }

        const description = document.createElement("p");
        description.textContent = product.description;

        const sizeSelect = document.createElement("select");
        sizeSelect.setAttribute("aria-label", "Choose size");

        product.sizes.forEach(size => {
            const option = document.createElement("option");
            option.value = size;
            option.textContent = "Size: " + size;
            sizeSelect.appendChild(option);
        });

        const addButton = document.createElement("button");
        addButton.className = "primary-button";
        addButton.textContent = "Add to Cart";

        addButton.addEventListener("click", () => {
            addToCart(product.id, sizeSelect.value);
        });

        info.append(
            name,
            price,
            description,
            sizeSelect,
            addButton
        );

        card.append(image, info);
        productContainer.appendChild(card);
    });
}

// ======================================
// SEARCH PRODUCTS
// ======================================

document.getElementById("search-input")
    .addEventListener("input", function() {
        const search = this.value.toLowerCase();

        const filtered = products.filter(product =>
            product.name.toLowerCase().includes(search)
        );

        displayProducts(filtered);
    });

// ======================================
// FILTER PRODUCTS
// ======================================

function filterProducts(category, button) {
    currentCategory = category;

    document.querySelectorAll(".filter-btn")
        .forEach(btn => btn.classList.remove("active"));

    button.classList.add("active");

    const filtered = category === "All"
        ? products
        : products.filter(product =>
            product.category === category
        );

    displayProducts(filtered);
}

// ======================================
// SAVE CART
// ======================================

function saveCart() {
    localStorage.setItem(
        "olatub-cart",
        JSON.stringify(cart)
    );

    updateCartCount();
}

// ======================================
// ADD TO CART
// ======================================

function addToCart(productId, size) {
    const product = products.find(
        item => item.id === productId
    );

    if (!product) return;

    const existing = cart.find(
        item => item.id === productId &&
                item.size === size
    );

    const quantityInCart = existing
        ? existing.quantity
        : 0;

    if (quantityInCart >= product.stock) {
        alert("Sorry, you have reached the available stock.");
        return;
    }

    if (existing) {
        existing.quantity++;
    } else {
        cart.push({
            id: productId,
            size: size,
            quantity: 1
        });
    }

    saveCart();

    alert(product.name + " added to your cart!");
}

// ======================================
// UPDATE CART NUMBER
// ======================================

function updateCartCount() {
    const total = cart.reduce(
        (sum, item) => sum + item.quantity,
        0
    );

    cartCount.textContent = total;
}

// ======================================
// OPEN CART
// ======================================

function openCart() {
    displayCart();
    cartModal.style.display = "flex";
}

// ======================================
// CLOSE CART
// ======================================

function closeCart() {
    cartModal.style.display = "none";
}

// ======================================
// DISPLAY CART ITEMS
// ======================================

function displayCart() {
    const cartItems =
        document.getElementById("cart-items");

    const totalElement =
        document.getElementById("cart-total");

    cartItems.innerHTML = "";

    let total = 0;

    if (cart.length === 0) {
        cartItems.textContent = "Your cart is empty.";
        totalElement.textContent = formatPrice(0);
        return;
    }

    cart.forEach(item => {
        const product = products.find(
            p => p.id === item.id
        );

        if (!product) return;

        const itemTotal = product.price * item.quantity;
        total += itemTotal;

        const row = document.createElement("div");
        row.className = "cart-item";

        const details = document.createElement("div");

        const name = document.createElement("strong");
        name.textContent = product.name;

        const size = document.createElement("p");
        size.textContent = "Size: " + item.size;

        const price = document.createElement("p");
        price.textContent = formatPrice(itemTotal);

        details.append(name, size, price);

        const quantity = document.createElement("select");

        for (let i = 1; i <= product.stock; i++) {
            const option = document.createElement("option");
            option.value = i;
            option.textContent = i;

            if (i === item.quantity) {
                option.selected = true;
            }

            quantity.appendChild(option);
        }

        quantity.addEventListener("change", () => {
            item.quantity = Number(quantity.value);
            saveCart();
            displayCart();
        });

        const remove = document.createElement("button");
        remove.textContent = "Remove";
        remove.className = "remove-button";

        remove.addEventListener("click", () => {
            cart = cart.filter(cartItem =>
                !(cartItem.id === item.id &&
                  cartItem.size === item.size)
            );

            saveCart();
            displayCart();
        });

        row.append(details, quantity, remove);
        cartItems.appendChild(row);
    });

    totalElement.textContent = formatPrice(total);
}

// ======================================
// CHECKOUT
// ======================================

function goToCheckout() {
    if (cart.length === 0) {
        alert("Your shopping cart is empty.");
        return;
    }

    closeCart();

    document.getElementById("checkout")
        .style.display = "block";

    document.getElementById("checkout")
        .scrollIntoView({ behavior: "smooth" });
}

// ======================================
// PLACE ORDER
// ======================================

// ======================================
// PLACE ORDER AND PAYSTACK
// ======================================

document.getElementById("checkout-form")
    .addEventListener("submit", async function(event) {

        event.preventDefault();

        if (cart.length === 0) {
            alert("Your cart is empty.");
            return;
        }

        const submitButton =
            this.querySelector("button[type='submit']");

        const originalText = submitButton.textContent;

        const customer = {
            name: document.getElementById("customer-name").value.trim(),
            email: document.getElementById("customer-email").value.trim(),
            phone: document.getElementById("customer-phone").value.trim(),
            address: document.getElementById("customer-address").value.trim()
        };

        const paymentMethod =
            document.getElementById("payment-method").value;

        if (!paymentMethod) {
            alert("Please select a payment method.");
            return;
        }

        submitButton.disabled = true;
        submitButton.textContent = "Processing...";

        try {

            // PAYSTACK PAYMENT
            if (paymentMethod === "Paystack") {

                const response = await fetch(
                    "/api/payments/initialize",
                    {
                        method: "POST",

                        headers: {
                            "Content-Type": "application/json"
                        },

                        body: JSON.stringify({
                            customer,
                            items: cart
                        })
                    }
                );

                const result = await response.json();

                if (!response.ok) {
                    throw new Error(
                        result.message || "Could not start Paystack payment."
                    );
                }

                if (!result.authorizationUrl) {
                    throw new Error("Paystack checkout link is missing.");
                }

                // Redirect customer to Paystack.
                window.location.href = result.authorizationUrl;

                return;
            }

            // PAY ON DELIVERY OR BANK TRANSFER
            const response = await fetch("/api/orders", {
                method: "POST",

                headers: {
                    "Content-Type": "application/json"
                },

                body: JSON.stringify({
                    customer,
                    items: cart,
                    paymentMethod
                })
            });

            const result = await response.json();

            if (!response.ok) {
                throw new Error(
                    result.message || "Order failed."
                );
            }

            cart = [];
            saveCart();

            document.getElementById("checkout")
                .style.display = "none";

            document.getElementById("order-reference")
                .textContent =
                "Your order number is: " + result.orderId;

            document.getElementById("order-success")
                .style.display = "block";

            document.getElementById("order-success")
                .scrollIntoView({ behavior: "smooth" });

            this.reset();

        } catch (error) {

            console.error("Checkout error:", error);
            alert(error.message);

        } finally {

            submitButton.disabled = false;
            submitButton.textContent = originalText;

        }
    });

// ======================================
// HANDLE PAYSTACK RETURN
// ======================================

async function handlePaymentReturn() {

    const params = new URLSearchParams(window.location.search);

    const payment = params.get("payment");
    const orderId = params.get("orderId");

    if (payment === "success") {

        cart = [];
        saveCart();

        document.getElementById("checkout")
            .style.display = "none";

        document.getElementById("order-reference")
            .textContent = "Your order number is: " + orderId;

        document.getElementById("order-success")
            .style.display = "block";

        document.getElementById("order-success")
            .scrollIntoView({ behavior: "smooth" });

        window.history.replaceState(
            {},
            document.title,
            window.location.pathname
        );

    } else if (payment === "failed") {

        alert(
            "Payment was not completed or could not be verified. Please contact Olatub if money was deducted."
        );

        window.history.replaceState(
            {},
            document.title,
            window.location.pathname
        );
    }
}

// ======================================
// CONTINUE SHOPPING
// ======================================

function continueShopping() {
    document.getElementById("order-success")
        .style.display = "none";

    document.getElementById("shop")
        .scrollIntoView({ behavior: "smooth" });
}

// ======================================
// MOBILE MENU
// ======================================

function toggleMenu() {
    document.getElementById("nav-menu")
        .classList.toggle("show");
}

// ======================================
// NEWSLETTER DEMO
// ======================================

document.getElementById("newsletter-form")
    .addEventListener("submit", function(event) {
        event.preventDefault();

        document.getElementById("newsletter-message")
            .textContent =
            "Thank you for your interest in Olatub!";

        this.reset();
    });

// ======================================
// INITIALIZE WEBSITE
// ======================================

loadProducts();
updateCartCount();
