import { useEffect, useState } from "react";
import { usePayment } from "../hooks/usePayment";
import { useNavigate } from "react-router-dom";
import { getPaymentMode } from "../utils/api";

const restaurants = [
  {
    id: 1,
    name: "Paradise Biryani",
    menu: [
      { id: 101, name: "Chicken Biryani", price: 250 },
      { id: 102, name: "Mutton Biryani", price: 350 }
    ]
  },
  {
    id: 2,
    name: "Dominos",
    menu: [
      { id: 201, name: "Margherita Pizza", price: 199 },
      { id: 202, name: "Farmhouse Pizza", price: 299 }
    ]
  },
  {
    id: 3,
    name: "KFC",
    menu: [
      { id: 301, name: "Chicken Burger", price: 149 },
      { id: 302, name: "Zinger Burger", price: 199 }
    ]
  }
];

export default function FoodDonation() {
  const [selectedRestaurant, setSelectedRestaurant] = useState(null);
  const [cart, setCart] = useState([]);
  const [donorName, setDonorName] = useState("");
  const [donorEmail, setDonorEmail] = useState("");
  const { initiatePayment, loading } = usePayment();
  const navigate = useNavigate();
  const [paymentMode, setPaymentMode] = useState("unknown");

  useEffect(() => {
    let active = true;
    getPaymentMode()
      .then((result) => { if (active) setPaymentMode(result.mode || "unknown"); })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  const addToCart = (item) => {
    setCart([...cart, item]);
  };

  const removeItem = (index) => {
    setCart(cart.filter((_, i) => i !== index));
  };

  const total = cart.reduce((sum, item) => sum + item.price, 0);

  const handlePayment = async () => {
    if (!donorName.trim() || !donorEmail.trim()) {
      alert("Please enter your name and email before continuing.");
      return;
    }
    await initiatePayment({
      amount: total,
      donationType: "Food Donation",
      donorName: donorName.trim(),
      donorEmail: donorEmail.trim(),
      items: cart.map((item) => ({ itemId: item.id, quantity: 1 })),
      onSuccess: (data) => {
        setCart([]);
        navigate("/payment-success", { state: { ...data, type: "Food Donation", name: donorName.trim() } });
      }
    });
  };

  return (
    <div style={{ padding: "20px", color: "white" }}>
      <h2>Food Donation 🍽</h2>

      {/* Restaurants */}
      <h3>Select Restaurant</h3>
      {restaurants.map(r => (
        <button key={r.id} onClick={() => setSelectedRestaurant(r)}>
          {r.name}
        </button>
      ))}

      {/* Menu */}
      {selectedRestaurant && (
        <>
          <h3>{selectedRestaurant.name} Menu</h3>
          {selectedRestaurant.menu.map(item => (
            <div key={item.id}>
              {item.name} - ₹{item.price}
              <button onClick={() => addToCart(item)}>Add</button>
            </div>
          ))}
        </>
      )}

      {/* Cart */}
      <h3>Cart 🛒</h3>
      {cart.map((item, i) => (
        <div key={i}>
          {item.name} - ₹{item.price}
          <button onClick={() => removeItem(i)}>Remove</button>
        </div>
      ))}

      <h3>Total: ₹{total}</h3>

      <label>Donor name</label>
      <input value={donorName} onChange={(event) => setDonorName(event.target.value)} placeholder="Your name" />
      <label>Email</label>
      <input type="email" value={donorEmail} onChange={(event) => setDonorEmail(event.target.value)} placeholder="you@example.com" />

      {paymentMode === "test" && total > 0 && (
        <div style={{ padding: "12px", background: "#fff7ed", color: "#92400e", margin: "12px 0", borderRadius: "8px" }}>
          Razorpay test mode: no real money is charged. If UPI ID entry is available, try success@razorpay
          (success) or failure@razorpay (failure). If UPI ID entry is rejected, use a test card
          or mock netbanking. Do not use a real UPI app or scan the test QR.
        </div>
      )}
      {total > 0 && (
        <button onClick={handlePayment} disabled={loading}>
          {loading ? "Starting checkout..." : `Pay ₹${total}`}
        </button>
      )}
    </div>
  );
}