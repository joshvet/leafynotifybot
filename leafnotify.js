
// FreshPie Lab Bots

// For communicating with Firebase
const { initializeApp, cert } = require("firebase-admin/app");

// This gives us access to Firebase's messaging service
const { getMessaging } = require("firebase-admin/messaging");

// NEW: Built-in Node.js modules for creating an HTTP server
const http = require("http");
const path = require("path");

// Fetching environment variables from .env
require("dotenv").config({
  path: path.join(__dirname, ".env")
});

// Checking whether important environment variables exist
console.log("Private key exists:", !!process.env.PRIVATE_KEY);
console.log("Client email exists:", !!process.env.CLIENT_EMAIL);
console.log("FCM token exists:", !!process.env.FCM_TOKEN);

// NEW: Check that required environment variables exist
if (
  !process.env.PRIVATE_KEY ||
  !process.env.CLIENT_EMAIL ||
  !process.env.FCM_TOKEN ||
  !process.env.BOT_API_KEY
) {
  throw new Error("Missing required environment variables.");
}

// Initialize Firebase
initializeApp({
  credential: cert({
    projectId: "josh-multiprojects",
    clientEmail: process.env.CLIENT_EMAIL,
    privateKey: process.env.PRIVATE_KEY.replace(/\\n/g, "\n")
  })
});

// NEW: Function for sending notifications
// Allows us to send different messages instead of using fixed text
const sendNotification = async (title, body) => {
  const message = {
    notification: {
      title: title,
      body: body
    },
    token: process.env.FCM_TOKEN
  };

  return await getMessaging().send(message);
};

// NEW: Create an HTTP server
const server = http.createServer(async (req, res) => {

  // NEW: Allow requests to check whether the server is running
  if (req.method === "GET" && req.url === "/") {
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({
      status: "online",
      message: "FreshPie Lab Bots is running"
    }));
  }

  // NEW: Only accept POST requests to /notify
  if (req.method !== "POST" || req.url !== "/notify") {
    res.writeHead(404, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ error: "Route not found" }));
  }

  // NEW: Protect the notification endpoint with an API key
  if (req.headers.authorization !== `Bearer ${process.env.BOT_API_KEY}`) {
    res.writeHead(401, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ error: "Unauthorized" }));
  }

  try {
    // NEW: Receive the data sent by another bot
    let requestBody = "";

    req.on("data", chunk => {
      requestBody += chunk;

      // NEW: Limit request size to 10 KB
      if (requestBody.length > 10 * 1024) {
        req.destroy();
      }
    });

    req.on("end", async () => {
      try {
        const data = JSON.parse(requestBody);

        // NEW: Use the title and body supplied by the requesting bot
        if (
          typeof data.title !== "string" ||
          typeof data.body !== "string" ||
          !data.title.trim() ||
          !data.body.trim()
        ) {
          res.writeHead(400, { "Content-Type": "application/json" });
          return res.end(JSON.stringify({
            error: "A title and body are required"
          }));
        }

        // NEW: Send the notification through Firebase
        const response = await sendNotification(data.title, data.body);

        console.log("Successfully sent notification:", response);

        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({
          success: true,
          messageId: response
        }));

      } catch (error) {
        console.log("Notification error:", error.message);

        if (!res.headersSent) {
          res.writeHead(400, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "Invalid request or sending failed" }));
        }
      }
    });

  } catch (error) {
    console.log("Server error:", error.message);
  }
});

// NEW: Render provides the PORT environment variable
// The server must listen on this port and bind to 0.0.0.0
const PORT = process.env.PORT || 3000;

server.listen(PORT, "0.0.0.0", () => {
  console.log(`FreshPie Lab Bots server running on port ${PORT}`);
});
