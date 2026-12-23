
// FreshPie Lab Bots

// For communicating with Firebase
const { initializeApp, cert } = require("firebase-admin/app");

// Access Firebase messaging service
const { getMessaging } = require("firebase-admin/messaging");

// Built-in Node.js modules
const http = require("http");
const path = require("path");

// Fetch environment variables from .env
require("dotenv").config({
  path: path.join(__dirname, ".env")
});

// Check required environment variables
if (
  !process.env.PRIVATE_KEY ||
  !process.env.CLIENT_EMAIL ||
  !process.env.FCM_TOKEN ||
  !process.env.BOT_API_KEY
) {
  throw new Error("Missing required environment variables.");
}

// NEW: Define dashboard origins allowed to connect
// Separate multiple origins with commas in Render Environment Variables
const allowedOrigins = (process.env.DASHBOARD_ORIGINS || "")
  .split(",")
  .map(origin => origin.trim())
  .filter(Boolean);

// NEW: Store connected dashboard browsers
const dashboardClients = [];

// Initialize Firebase
initializeApp({
  credential: cert({
    projectId: "josh-multiprojects",
    clientEmail: process.env.CLIENT_EMAIL,
    privateKey: process.env.PRIVATE_KEY.replace(/\\n/g, "\n")
  })
});

// Function for sending notifications through Firebase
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

// NEW: Broadcast an event to all connected dashboards
const broadcastNotification = (data) => {

  const notification = {
    title: data.title,
    body: data.body,
    bot: data.bot || "Unknown bot",
    timestamp: new Date().toISOString()
  };

  dashboardClients.forEach(client => {
    client.write(`data: ${JSON.stringify(notification)}\n\n`);
  });

  console.log(
    `Dashboard notification broadcast to ${dashboardClients.length} browser(s).`
  );
};

// NEW: Create an HTTP server
const server = http.createServer(async (req, res) => {

  const origin = req.headers.origin;

  // NEW: Check whether a browser origin is allowed
  const originAllowed = !origin || allowedOrigins.includes(origin);

  // NEW: Set CORS headers for permitted browser origins
  if (origin && originAllowed) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
  }

  // NEW: Handle browser preflight requests
  if (req.method === "OPTIONS") {
    if (!originAllowed) {
      res.writeHead(403);
      return res.end();
    }

    res.writeHead(204, {
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization"
    });

    return res.end();
  }

  // Check whether the server is online
  if (req.method === "GET" && req.url === "/") {
    res.writeHead(200, {
      "Content-Type": "application/json"
    });

    return res.end(JSON.stringify({
      status: "online",
      message: "FreshPie Lab Bots is running"
    }));
  }

  // NEW: Dashboard SSE connection
  if (req.method === "GET" && req.url === "/events") {

    // Only allow configured dashboard origins
    if (!origin || !originAllowed) {
      res.writeHead(403, {
        "Content-Type": "application/json"
      });

      return res.end(JSON.stringify({
        error: "Dashboard origin not allowed"
      }));
    }

    // Tell the browser this is an SSE connection
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      "Connection": "keep-alive",
      "X-Accel-Buffering": "no"
    });

    // Send an initial connection message
    res.write("event: connected\n");
    res.write('data: {"status":"connected"}\n\n');

    // Add this browser to our connected clients
    dashboardClients.push(res);

    console.log(
      `Dashboard connected. Total clients: ${dashboardClients.length}`
    );

    // Remove the browser when it disconnects
    req.on("close", () => {

      const index = dashboardClients.indexOf(res);

      if (index !== -1) {
        dashboardClients.splice(index, 1);
      }

      console.log(
        `Dashboard disconnected. Total clients: ${dashboardClients.length}`
      );
    });

    return;
  }

  // Only accept POST requests to /notify
  if (req.method !== "POST" || req.url !== "/notify") {
    res.writeHead(404, {
      "Content-Type": "application/json"
    });

    return res.end(JSON.stringify({
      error: "Route not found"
    }));
  }

  // Reject requests from unapproved browser origins
  if (!originAllowed) {
    res.writeHead(403, {
      "Content-Type": "application/json"
    });

    return res.end(JSON.stringify({
      error: "Origin not allowed"
    }));
  }

  // Protect the notification endpoint with an API key
  if (
    req.headers.authorization !==
    `Bearer ${process.env.BOT_API_KEY}`
  ) {
    res.writeHead(401, {
      "Content-Type": "application/json"
    });

    return res.end(JSON.stringify({
      error: "Unauthorized"
    }));
  }

  // Receive data sent by another bot
  let requestBody = "";
  let tooLarge = false;

  req.on("data", chunk => {

    requestBody += chunk;

    // Limit request size to 10 KB
    if (requestBody.length > 10 * 1024) {
      tooLarge = true;
      res.writeHead(413, {
        "Content-Type": "application/json"
      });

      res.end(JSON.stringify({
        error: "Request body too large"
      }));

      req.destroy();
    }
  });

  req.on("end", async () => {

    if (tooLarge || res.writableEnded) return;

    try {

      const data = JSON.parse(requestBody);

      // Validate notification data
      if (
        typeof data.title !== "string" ||
        typeof data.body !== "string" ||
        !data.title.trim() ||
        !data.body.trim()
      ) {
        res.writeHead(400, {
          "Content-Type": "application/json"
        });

        return res.end(JSON.stringify({
          error: "A title and body are required"
        }));
      }

      // Send notification through Firebase
      const response = await sendNotification(
        data.title,
        data.body
      );

      console.log("Successfully sent FCM notification:", response);

      // NEW: Also broadcast the notification to connected dashboards
      broadcastNotification(data);

      res.writeHead(200, {
        "Content-Type": "application/json"
      });

      res.end(JSON.stringify({
        success: true,
        messageId: response,
        dashboardClients: dashboardClients.length
      }));

    } catch (error) {

      console.log("Notification error:", error.message);

      if (!res.headersSent) {
        res.writeHead(400, {
          "Content-Type": "application/json"
        });

        res.end(JSON.stringify({
          error: "Invalid request or notification sending failed"
        }));
      }
    }
  });
});

// NEW: Send periodic heartbeats to connected dashboards
// This helps keep connections active and detect broken connections
setInterval(() => {

  dashboardClients.forEach(client => {
    client.write(": heartbeat\n\n");
  });

}, 25000);

// Render provides the PORT environment variable
const PORT = process.env.PORT || 3000;

// Start the server
server.listen(PORT, "0.0.0.0", () => {
  console.log(`FreshPie Lab Bots server running on port ${PORT}`);
});
