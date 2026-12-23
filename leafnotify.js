//    FreshPie Lab Bots

//For communicating with firebase
const { initializeApp, cert } = require("firebase-admin/app");

// This tells Node.js to load the JSON credentials from the same notification folder
// const serviceAccount = require("./josh-multiprojects-firebase-adminsdk-fbsvc-82d71d3a2e.json");
// ./ means the current folder

// This gives us access to Firebase's messaging service
const { getMessaging } = require("firebase-admin/messaging");

//Fetching a token from .env file
const path = require("path");

require("dotenv").config({
  path: path.join(__dirname, ".env")
});

console.log("Private key exists:", !!process.env.PRIVATE_KEY);
console.log("Client email exists:", !!process.env.CLIENT_EMAIL);
console.log("Client email exists:", !!process.env.CLIENT_CERT_URL);

// initializeApp() starts a connection to your Firebase project
// This authenticates your Node.js application with Firebase
initializeApp({
  credential: cert({
    projectId: "josh-multiprojects",
    clientEmail: process.env.CLIENT_EMAIL,
    privateKey: process.env.PRIVATE_KEY.replace(/\\n/g, "\n")
  })
});

//Notification message
const message = {
  notification: {
    title: "Friend BOT",
    body: "NENDA KANISANI "
  },
  token: process.env.FCM_TOKEN
};

const sendNotification = () => {
  getMessaging().send(message)
    .then((response) => {
      console.log("Successfully sent message:", response);
    })
    .catch((error) => {
      console.log("Error sending message:", error);
    });
};

sendNotification(); 
// setInterval(() => {
//   sendNotification();
// }, 200000);


// getMessaging().send(message)
//   Firebase starts sending the notification. However, sending takes time, so JavaScript doesn't wait there doing nothing. Instead, Firebase returns a Promise.
// We can handle that Promise in two ways.
// Approach A: .then() and .catch()