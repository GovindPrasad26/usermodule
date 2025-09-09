const express = require("express");
const cors = require("cors");
const { MongoClient, ObjectId } = require("mongodb");
const bodyParser = require("body-parser");

const app = express();
const PORT = 5000;

// Middleware
app.use(cors());
app.use(bodyParser.json());

// MongoDB Connection
const client = new MongoClient("mongodb://127.0.0.1:27017");
let db;

async function connectDB() {
  await client.connect();
  db = client.db("recentaddress");
  console.log("✅ Connected to MongoDB");
}
connectDB();

// API → Send OTP
app.post("/send-otp", async (req, res) => {
  try {
    const { phone } = req.body;

    if (!phone || phone.length !== 10) {
      return res.status(400).json({ success: false, message: "Invalid phone number" });
    }

    // Generate random 6-digit OTP
    const otp = Math.floor(100000 + Math.random() * 900000);

    // Save or Update OTP in DB
    const collection = db.collection("recentAddress");
    const result = await collection.findOneAndUpdate(
      { phone },
      {
        $set: {
          phone,
          otp,
          createdAt: new Date(),
        },
        $setOnInsert: { userId: new ObjectId() },
      },
      { upsert: true, returnDocument: "after" }
    );

    console.log(`📩 OTP for ${phone}: ${otp}`);

    res.json({ success: true, message: "OTP sent successfully", otp }); // OTP sent for testing purpose
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, message: "Server error" });
  }
});

// ✅ Verify OTP API
app.post("/verify-otp", async (req, res) => {
  try {
    const { phone, otp } = req.body;

    // 🔹 Validation
    if (!phone || !otp) {
      return res.status(400).json({
        success: false,
        message: "Phone number and OTP are required",
      });
    }

    const collection = db.collection("recentAddress");

    // 🔹 Find user by phone
    const user = await collection.findOne({ phone });

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found. Please request OTP again.",
      });
    }

    // 🔹 Check OTP
    if (user.otp != otp) {
      return res.status(401).json({
        success: false,
        message: "Invalid OTP. Please try again.",
      });
    }

    // ✅ OTP Verified → Generate UserID if not exists
    let userId = user.userId;
    if (!userId) {
      userId = "USER_" + Date.now();
      await collection.updateOne({ phone }, { $set: { userId } });
    }

    // 🔹 After verifying OTP, clear OTP from DB (optional but recommended)
    await collection.updateOne({ phone }, { $unset: { otp: "" } });

    // ✅ Success Response
    res.json({
      success: true,
      message: "OTP verified successfully",
      userId,
    });

  } catch (error) {
    console.error("Error verifying OTP:", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
});
app.post("/save-address", async (req, res) => {
  try {
    const {
      userId,
      fullAddress,
      house,
      apartment,
      floor,
      label,
      receiverPhone,
      lat,
      lng,
    } = req.body;

    if (
      !userId ||
      !fullAddress ||
      !house ||
      !apartment ||
      !label ||
      !receiverPhone ||
      !lat ||
      !lng
    ) {
      return res
        .status(400)
        .json({ success: false, message: "Missing required fields" });
    }

    const collection = db.collection("recentAddress");

    // ✅ Check duplicate by userId + key address fields (ignore small lat/lng changes)
    const existing = await collection.findOne({
      userId,
      fullAddress,
      house,
      apartment,
      label,
      receiverPhone,
    });

    if (existing) {
      const totalAddresses = await collection.countDocuments({ userId });
      return res.json({
        success: false,
        duplicate: true,
        message: "Address already exists",
        totalAddresses,
      });
    }

    // ✅ Save new address if not duplicate
    await collection.insertOne({
      userId,
      fullAddress,
      house,
      apartment,
      floor,
      label,
      receiverPhone,
      lat,
      lng,
      createdAt: new Date(),
    });

    const totalAddresses = await collection.countDocuments({ userId });

    res.json({
      success: true,
      message: "Address saved successfully",
      totalAddresses,
    });
  } catch (error) {
    console.error("Error saving address:", error);
    res.status(500).json({ success: false, message: "Server error" });
  }
});



// GET /user-addresses/:userId
app.get("/user-addresses/:userId", async (req, res) => {
  try {
    const { userId } = req.params;

    if (!userId) {
      return res.status(400).json({ success: false, message: "Missing userId" });
    }

    const collection = db.collection("recentAddress"); // your addresses collection

    // Find all addresses for this user
    const addresses = await collection.find({ userId }).toArray();

    // Return the count and list
    res.json({
      success: true,
      count: addresses.length,
      addresses,
    });
  } catch (error) {
    console.error("Error fetching addresses:", error);
    res.status(500).json({ success: false, message: "Server error" });
  }
});
app.delete("/delete-address/:id", async (req, res) => {
  try {
    const { id } = req.params;
    if (!id) return res.status(400).json({ success: false, message: "Missing address id" });

    const collection = db.collection("recentAddress");
    const result = await collection.deleteOne({ _id: new ObjectId(id) });

    if (result.deletedCount === 1) {
      res.json({ success: true, message: "Address deleted successfully" });
    } else {
      res.json({ success: false, message: "Address not found" });
    }
  } catch (error) {
    console.error("Error deleting address:", error);
    res.status(500).json({ success: false, message: "Server error" });
  }
});

app.post("/create-order", async (req, res) => {
  try {
    const { userId, cartItems, totalPrice, deliveryFee = 0, serviceFee = 0, address } = req.body;

    if (!userId || !cartItems || cartItems.length === 0 || !address) {
      return res.status(400).json({ success: false, message: "Missing required fields" });
    }
     const db = client.db("orderAddress");
    // Save order in 'orders' collection
    const collection = db.collection("ordersAddress");

    // Take a snapshot of the address at order time
    const addressSnapshot = {
      _id: address._id || new ObjectId(), // use existing id or generate
      fullAddress: address.fullAddress,
      house: address.house,
      apartment: address.apartment,
      floor: address.floor,
      label: address.label,
      receiverPhone: address.receiverPhone,
      lat: address.lat,
      lng: address.lng,
    };

    const orderDoc = {
      userId,
      cartItems,
      totalPrice,
      deliveryFee,
      serviceFee,
      address: addressSnapshot,
      orderStatus: "placed",       // placed, preparing, out-for-delivery, delivered
      paymentStatus: "pending",    // pending, completed
      createdAt: new Date(),
    };

    const result = await collection.insertOne(orderDoc);

    res.json({ success: true, orderId: result.insertedId });
  } catch (err) {
    console.error("Error creating order:", err);
    res.status(500).json({ success: false, message: "Server error" });
  }
});

app.get("/user-orders/:userId", async (req, res) => {
  try {
    const { userId } = req.params;
    const db = client.db("orderAddress");
    const collection = db.collection("ordersAddress");

    // ✅ Ensure we query by string
    const orders = await collection.find({ userId: String(userId) }).toArray();

    res.status(200).json({
      success: true,
      count: orders.length,
      orders,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: "Server Error", error });
  }
});





app.listen(PORT, () => {
  console.log(`🚀 Server running at http://localhost:${PORT}`);
});
